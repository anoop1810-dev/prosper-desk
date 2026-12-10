import { z } from "zod";
import { route, ok } from "@/lib/api";
import { store } from "@/lib/pipeline";

const Body = z.object({
  rules: z.object({
    accountSize: z.number().min(500).max(10_000_000),
    riskPerTradePct: z.number().min(0.1).max(2),
    maxDailyLossPct: z.number().min(0.5).max(6),
    maxTradesPerDay: z.number().int().min(1).max(10),
    maxOpenPositions: z.number().int().min(1).max(5),
    maxPositionPct: z.number().min(5).max(100),
    slippagePerShare: z.number().min(0).max(0.25),
  }),
  watchlist: z.array(z.string().trim().toUpperCase().regex(/^[A-Z.]{1,6}$/)).min(1).max(12),
  strategies: z.object({ orb: z.boolean(), pullback: z.boolean(), vwap: z.boolean() }),
  allowShorts: z.boolean(),
  aiProvider: z.enum(["auto", "anthropic", "xai", "none"]),
  alpacaPaper: z.boolean().optional(), // ignored here: /api/broker owns it
  autopilot: z.boolean().optional(), // ignored here: /api/autopilot owns it (with a confirmation)
});

export const GET = route(null, async () => ok({ settings: (await store().read()).settings }));
export const PUT = route(Body, async (b) => {
  const settings = await store().update((s) => {
    const changed = s.settings.watchlist.join() !== [...new Set(b.watchlist)].join();
    s.settings = { ...b, watchlist: [...new Set(b.watchlist)], alpacaPaper: s.settings.alpacaPaper, autopilot: s.settings.autopilot };
    if (changed) s.processed = {}; // new tickers: scan their candles from the start
    return s.settings;
  });
  return ok({ settings });
});
