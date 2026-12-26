"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { clearDataCache } from "@/lib/db";
import type { LicenseState } from "@/lib/pentaforgeLicense";

interface AuthUser {
  id?: string;
  email: string;
  username: string;
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  hasAccount: boolean;
  license: LicenseState | null;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  recheckLicense: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: true,
  hasAccount: true,
  license: null,
  logout: async () => { },
  refresh: async () => { },
  recheckLicense: async () => { },
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasAccount, setHasAccount] = useState(true);
  const [license, setLicense] = useState<LicenseState | null>(null);

  async function fetchMe(forceLicense = false) {
    try {
      const res = await fetch(forceLicense ? "/api/auth/me?refresh=1" : "/api/auth/me", {
        cache: "no-store",
      });
      const data = await res.json();
      setUser(data.user ?? null);
      setHasAccount(data.hasAccount ?? true);
      setLicense(data.license ?? null);
    } catch {
      setUser(null);
      setLicense(null);
    } finally {
      setLoading(false);
    }
  }

  async function refresh() {
    await fetchMe(false);
  }

  async function recheckLicense() {
    await fetchMe(true);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    clearDataCache();
    setUser(null);
    setLicense(null);
    window.location.href = "/login";
  }

  useEffect(() => {
    void fetchMe(false);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, hasAccount, license, logout, refresh, recheckLicense }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
