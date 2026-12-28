import crypto from "node:crypto";
import { connectDB } from "@/lib/mongoose";
import User from "@/models/User";

export interface LicensePaymentInfo {
  companyName: string;
  supportPhone: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  paymentQrDataUrl: string | null;
}

export interface LicenseState {
  configured: boolean;
  valid: boolean;
  status: string;
  maintenanceStatus: "ACTIVE" | "DUE" | "OVERDUE" | "NOT_ENROLLED" | null;
  expiresAt: string | null;
  paymentInfo: LicensePaymentInfo;
}

interface CacheEntry {
  state: LicenseState;
  cachedAt: number;
}

const VALID_TTL_MS = 60_000;
const INVALID_TTL_MS = 30_000;

declare global {
  // eslint-disable-next-line no-var
  var _pfLicenseCache: Map<string, CacheEntry> | undefined;
  // eslint-disable-next-line no-var
  var _pfLicenseInFlight: Map<string, Promise<LicenseState>> | undefined;
}

const cache = (global._pfLicenseCache ??= new Map<string, CacheEntry>());
const inFlight = (global._pfLicenseInFlight ??= new Map<string, Promise<LicenseState>>());

export function fallbackPaymentInfo(): LicensePaymentInfo {
  return {
    companyName: process.env.PENTAFORGE_SUPPORT_NAME || "PentaForge",
    supportPhone: process.env.PENTAFORGE_SUPPORT_PHONE || "9106744325",
    upiId: process.env.PENTAFORGE_UPI_ID || "shekhasifofficial2024-1@oksbi",
    upiPayeeName: process.env.PENTAFORGE_UPI_PAYEE_NAME || "Shekh Asif",
    paymentQrDataUrl: null,
  };
}

export function clearLicenseCache(licenseKey?: string) {
  if (licenseKey) {
    cache.delete(licenseKey);
    inFlight.delete(licenseKey);
  } else {
    cache.clear();
    inFlight.clear();
  }
}

function normalizeOrigin(raw?: string): string | null {
  if (!raw?.trim()) return null;
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return null;
  }
}

function parseUserList(raw?: string): Set<string> {
  if (!raw?.trim() || raw.trim().toLowerCase() === "none") return new Set();
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

export async function validateUserLicense(
  userId: string,
  opts?: { force?: boolean },
): Promise<LicenseState> {
  const origin = normalizeOrigin(process.env.PENTAFORGE_API_URL);
  const rawActive = process.env.ACTIVE_USERS ?? "";
  const rawSuspended =
    process.env.SUSPENDED_USERS !== undefined
      ? process.env.SUSPENDED_USERS
      : origin
        ? ""
        : "alimurshid.minhaj@gmail.com,murshid";
  const activeSet = parseUserList(rawActive);
  const suspendedSet = parseUserList(rawSuspended);
  const warningSet = parseUserList(process.env.WARNING_USERS);

  if (activeSet.size === 0 && suspendedSet.size === 0 && warningSet.size === 0 && !origin) {
    return {
      configured: false,
      valid: true,
      status: "UNCONFIGURED",
      maintenanceStatus: null,
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  await connectDB();
  const user = await User.findById(userId)
    .select("email username pentaforgeLicenseKey pentaforgeInstallationId")
    .lean();

  const email = (user?.email || "").trim().toLowerCase();
  const username = (user?.username || "").trim().toLowerCase();
  const matches = (set: Set<string>) =>
    set.has("*") || (!!email && set.has(email)) || (!!username && set.has(username));

  if (activeSet.size > 0 && matches(activeSet)) {
    return {
      configured: true,
      valid: true,
      status: "ACTIVE",
      maintenanceStatus: null,
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  if (suspendedSet.size > 0 && matches(suspendedSet)) {
    return {
      configured: true,
      valid: false,
      status: "SUSPENDED",
      maintenanceStatus: "OVERDUE",
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  if (warningSet.size > 0 && matches(warningSet)) {
    return {
      configured: true,
      valid: true,
      status: "ACTIVE",
      maintenanceStatus: "OVERDUE",
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  if (!origin) {
    return {
      configured: false,
      valid: true,
      status: "UNCONFIGURED",
      maintenanceStatus: null,
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  const licenseKey = user?.pentaforgeLicenseKey?.trim();
  if (!user || !licenseKey) {
    return {
      configured: false,
      valid: true,
      status: "UNASSIGNED",
      maintenanceStatus: null,
      expiresAt: null,
      paymentInfo: fallbackPaymentInfo(),
    };
  }

  if (!opts?.force) {
    const entry = cache.get(licenseKey);
    if (entry) {
      const ttl = entry.state.valid ? VALID_TTL_MS : INVALID_TTL_MS;
      if (Date.now() - entry.cachedAt < ttl) {
        return entry.state;
      }
    }
    const existingPromise = inFlight.get(licenseKey);
    if (existingPromise) return existingPromise;
  }

  let installationId = user.pentaforgeInstallationId?.trim();
  if (!installationId) {
    installationId = crypto.randomUUID();
    await User.updateOne(
      { _id: userId, $or: [{ pentaforgeInstallationId: { $exists: false } }, { pentaforgeInstallationId: "" }] },
      { $set: { pentaforgeInstallationId: installationId } },
    );
  }

  const run = async (): Promise<LicenseState> => {
    try {
      const res = await fetch(`${origin}/api/v1/licenses/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey,
          installationId,
          appVersion: process.env.PENTAFORGE_APP_VERSION || "1.0.0",
          platform: "WEB",
          deviceName: `Gold Billing - ${user.username}`.slice(0, 100),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) {
        // Fail open on 429 / 5xx / transient errors so paying clients are never locked out
        const prev = cache.get(licenseKey);
        if (prev) return prev.state;
        return {
          configured: true,
          valid: true,
          status: "OFFLINE_FALLBACK",
          maintenanceStatus: null,
          expiresAt: null,
          paymentInfo: fallbackPaymentInfo(),
        };
      }

      const data = await res.json();
      const fallback = fallbackPaymentInfo();
      const serverPay = data.paymentInfo && typeof data.paymentInfo === "object" ? data.paymentInfo : null;

      const state: LicenseState = {
        configured: true,
        valid: Boolean(data.valid),
        status: typeof data.status === "string" ? data.status : data.valid ? "ACTIVE" : "SUSPENDED",
        maintenanceStatus: data.maintenanceStatus ?? null,
        expiresAt: data.expiresAt ?? null,
        paymentInfo: {
          companyName: serverPay?.companyName || fallback.companyName,
          supportPhone: serverPay?.supportPhone || fallback.supportPhone,
          upiId: serverPay?.upiId || fallback.upiId,
          upiPayeeName: serverPay?.upiPayeeName || fallback.upiPayeeName,
          paymentQrDataUrl: serverPay?.paymentQrDataUrl || null,
        },
      };

      cache.set(licenseKey, { state, cachedAt: Date.now() });
      return state;
    } catch {
      const prev = cache.get(licenseKey);
      if (prev) return prev.state;
      return {
        configured: true,
        valid: true,
        status: "OFFLINE_FALLBACK",
        maintenanceStatus: null,
        expiresAt: null,
        paymentInfo: fallbackPaymentInfo(),
      };
    } finally {
      inFlight.delete(licenseKey);
    }
  };

  const promise = run();
  inFlight.set(licenseKey, promise);
  return promise;
}
