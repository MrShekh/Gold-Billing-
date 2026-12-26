"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthProvider";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, license, logout, recheckLicense } = useAuth();
  const [checking, setChecking] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-primary)" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>⚜</div>
        <p style={{ color: "var(--text-muted)", fontSize: 14 }}>Loading…</p>
      </div>
    </div>
  );

  if (!user) return null;

  if (license && !license.valid) {
    const pay = license.paymentInfo;
    const phoneDigits = (pay?.supportPhone || "").replace(/\D/g, "");
    const waDigits = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: "#0b0d13", color: "#f3f4f6" }}>
        <div style={{ maxWidth: 460, width: "100%", background: "#141722", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16, padding: "28px 24px", textAlign: "center", boxShadow: "0 20px 45px rgba(0,0,0,0.45)" }}>
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "6px 14px", borderRadius: 999, background: "rgba(239,68,68,0.14)", color: "#fca5a5", fontSize: 12, fontWeight: 700, marginBottom: 14 }}>
            Service Temporarily Paused
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 10px", color: "#ffffff" }}>
            Annual Maintenance Renewal Pending (₹8,000/year)
          </h1>
          <p style={{ fontSize: 14, color: "#cbd5e1", lineHeight: 1.55, margin: "0 0 16px" }}>
            Access for account <strong>{user.username}</strong> has been paused due to pending annual server &amp; maintenance renewal of <strong>₹8,000/year</strong>.
          </p>
          <div style={{ background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.3)", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#6ee7b7", marginBottom: 18 }}>
            Your bills, customers, and ledgers are 100% safe and untouched. Access reactivates immediately once payment is confirmed.
          </div>

          {(pay?.paymentQrDataUrl || pay?.upiId) && (
            <div style={{ background: "#ffffff", color: "#111827", borderRadius: 12, padding: 16, marginBottom: 18 }}>
              <p style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6, margin: "0 0 10px", color: "#374151" }}>
                Pay via Google Pay / UPI
              </p>
              {pay.paymentQrDataUrl && (
                <img
                  src={pay.paymentQrDataUrl}
                  alt="Google Pay QR Code"
                  style={{ width: 190, height: 190, objectFit: "contain", margin: "0 auto 10px", display: "block" }}
                />
              )}
              {pay.upiPayeeName && (
                <p style={{ fontSize: 14, fontWeight: 700, margin: "0 0 4px" }}>{pay.upiPayeeName}</p>
              )}
              {pay.upiId && (
                <p style={{ fontSize: 14, fontFamily: "monospace", fontWeight: 700, margin: 0, color: "#1d4ed8", wordBreak: "break-all" }}>
                  UPI: {pay.upiId}
                </p>
              )}
            </div>
          )}

          <p style={{ fontSize: 13, color: "#94a3b8", margin: "0 0 12px" }}>
            {pay?.companyName || "PentaForge"}
            {pay?.supportPhone ? ` · ${pay.supportPhone}` : ""}
          </p>

          {phoneDigits && (
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginBottom: 16 }}>
              <a
                href={`tel:${phoneDigits}`}
                style={{ background: "rgba(59,130,246,0.16)", color: "#93c5fd", border: "1px solid rgba(59,130,246,0.35)", borderRadius: 8, padding: "9px 16px", fontWeight: 700, fontSize: 13, textDecoration: "none" }}
              >
                Call {pay.supportPhone}
              </a>
              <a
                href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`Hi ${pay?.upiPayeeName || "Shekh Asif"}, I am sharing the annual maintenance renewal payment (Rs. 8,000) for account ${user.username}.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ background: "rgba(16,185,129,0.16)", color: "#6ee7b7", border: "1px solid rgba(16,185,129,0.35)", borderRadius: 8, padding: "9px 16px", fontWeight: 700, fontSize: 13, textDecoration: "none" }}
              >
                WhatsApp Payment Proof
              </a>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              onClick={async () => {
                setChecking(true);
                try { await recheckLicense(); } finally { setChecking(false); }
              }}
              disabled={checking}
              style={{ background: "#d4a843", color: "#111827", border: "none", borderRadius: 8, padding: "10px 18px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
            >
              {checking ? "Checking..." : "Check Status Again"}
            </button>
            <button
              onClick={() => void logout()}
              style={{ background: "transparent", color: "#cbd5e1", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, padding: "10px 18px", fontWeight: 600, fontSize: 13, cursor: "pointer" }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showBanner = license && license.valid && (license.maintenanceStatus === "OVERDUE" || license.maintenanceStatus === "DUE");
  const isOverdue = license?.maintenanceStatus === "OVERDUE";

  return (
    <>
      {showBanner && (
        <div
          style={{
            background: isOverdue ? "#991b1b" : "#92400e",
            color: "#ffffff",
            padding: "9px 14px",
            fontSize: 13,
            textAlign: "center",
            lineHeight: 1.4,
          }}
        >
          <strong>
            {isOverdue ? "Annual maintenance renewal is OVERDUE." : "Annual maintenance renewal is due soon."}
          </strong>{" "}
          Please clear renewal to avoid service interruption
          {license.paymentInfo?.upiId ? ` (UPI: ${license.paymentInfo.upiId})` : ""}
          {license.paymentInfo?.supportPhone ? ` · Contact: ${license.paymentInfo.supportPhone}` : ""}.
        </div>
      )}
      {children}
    </>
  );
}
