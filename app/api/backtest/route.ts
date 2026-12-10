import { z } from "zod";
import { route, ok, fail, rateLimited } from "@/lib/api";
import { store } from "@/lib/pipeline";
import { historyFor, DataError } from "@/lib/data/market";
import { runBacktest } from "@/lib/engine/backtest";

const Body = z.object({
  symbol: z.string().trim().toUpperCase().regex(/^[A-Z.]{1,6}$/, "use a ticker like SPY"),
  strategy: z.enum(["orb", "pullback", "vwap", "all"]),
  days: z.number().int().min(5).max(60),
});

export const POST = route(Body, async (b) => {
  if (rateLimited("backtest", 20, 60_000)) return fail("Max 20 backtests a minute.", 429);
  const s = await store().read();
  let hist;
  try { hist = await historyFor(b.symbol, b.days, s); }
  catch (e) { return fail(e instanceof DataError ? e.message : "Couldn't load history.", 502); }
  if (hist.sessions.length < 3) return fail(`Not enough history for ${b.symbol}. Try another ticker.`, 422);
  const days = hist.sessions.map((x) => ({ [b.symbol]: x }));
  const r = runBacktest(days, s.settings, b.strategy === "all" ? undefined : b.strategy);
  return ok({ ...r, mode: hist.mode, symbol: b.symbol, strategy: b.strategy, from: hist.sessions[1]?.date, to: hist.sessions[hist.sessions.length - 1].date });
});
