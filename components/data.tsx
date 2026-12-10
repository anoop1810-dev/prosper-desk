"use client";
/** One shared copy of the dashboard data for every screen. Refreshes every 20s on live data. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { DashboardView } from "@/lib/view";

type Ctx = { data: DashboardView | null; error: string | null; loading: boolean; refresh: () => Promise<void> };
const DataCtx = createContext<Ctx>({ data: null, error: null, loading: true, refresh: async () => {} });

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (window.location.pathname === "/login") return;
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) { window.location.href = "/login"; return; } // logged out (cloud)
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't load the app data.");
      setData(body); setError(null);
    } catch (e) {
      setError(e instanceof TypeError ? "Can't reach the app. Is the black window still open?" : (e as Error).message);
    } finally { busy.current = false; setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (data?.mode !== "live") return;
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, [data?.mode, refresh]);

  return <DataCtx.Provider value={{ data, error, loading, refresh }}>{children}</DataCtx.Provider>;
}

export const useDashboard = () => useContext(DataCtx);
