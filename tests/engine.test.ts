import { describe, expect, test } from "vitest";
import { checkRisk } from "@/lib/engine/risk";
import { checkExit, closeTrade, tryFill } from "@/lib/engine/broker";
import { ema, vwap } from "@/lib/engine/indicators";
import { orb, scan } from "@/lib/engine/strategies";
import { runBacktest } from "@/lib/engine/backtest";
import { etParts, etTime, sessionOpen } from "@/lib/engine/time";
import { demoDates, demoSeries } from "@/lib/data/demo";
import { cleanCandles } from "@/lib/data/market";
import { DEFAULT_SETTINGS, type Candle, type Plan, type Position, type Setup } from "@/lib/engine/types";

const rules = DEFAULT_SETTINGS.rules;
const acct = { equity: 25000, buyingPower: 25000, realizedToday: 0, tradesToday: 0, openPositions: 0, openSymbols: [] as string[] };
const setup = (o: Partial<Setup> = {}): Setup => ({ symbol: "XYZ", strategy: "orb", side: "long", trigger: 50, stop: 49, target: 52, timeStop: Date.now() + 3600e3, foundAt: 0, reasons: [], ...o });
const c = (t: number, o: number, h: number, l: number, cl: number, v = 1000): Candle => ({ t, o, h, l, c: cl, v });

describe("risk manager", () => {
  test("sizes from the stop and rounds down", () => {
    // $250 risk ÷ ($1 stop + $0.02 slippage) = 245.09 → 245 shares, $12,250 < 50% cap
    const r = checkRisk(setup(), rules, acct);
    expect(r.ok).toBe(true);
    expect(r.shares).toBe(245);
    expect(r.riskDollars).toBeCloseTo(249.9, 1);
  });
  test("caps by cash (no leverage) and explains it", () => {
    const r = checkRisk(setup({ trigger: 500, stop: 499.5, target: 501 }), rules, acct);
    expect(r.shares).toBe(25); // 50% of 25,000 = 12,500 ÷ 500
    expect(r.notes[0]).toMatch(/Sized by your cash/);
  });
  test("blocks at the daily loss limit, trade cap, position cap and duplicate symbol", () => {
    expect(checkRisk(setup(), rules, { ...acct, realizedToday: -500 }).blockers.join()).toMatch(/Daily loss limit/);
    expect(checkRisk(setup(), rules, { ...acct, tradesToday: 3 }).blockers.join()).toMatch(/Max 3 trades/);
    expect(checkRisk(setup(), rules, { ...acct, openPositions: 2 }).blockers.join()).toMatch(/Max 2 open/);
    expect(checkRisk(setup(), rules, { ...acct, openSymbols: ["XYZ"] }).blockers.join()).toMatch(/already have/);
  });
  test("a manual change can only make the trade smaller", () => {
    expect(checkRisk(setup(), rules, acct, 9999).ok).toBe(false);
    expect(checkRisk(setup(), rules, acct, 10).shares).toBe(10);
  });
  test("blocks reward under 1.5x risk", () => {
    expect(checkRisk(setup({ target: 51 }), rules, acct).blockers.join()).toMatch(/1.5x/);
  });
});

describe("paper broker", () => {
  const plan = { setup: setup() } as Plan;
  test("entry only fills when price trades through the trigger", () => {
    expect(tryFill(plan, c(0, 49.5, 49.9, 49.4, 49.8), 0.01)).toBeNull();
    expect(tryFill(plan, c(0, 49.8, 50.2, 49.7, 50.1), 0.01)?.price).toBeCloseTo(50.01);
    expect(tryFill(plan, c(0, 50.5, 50.8, 50.4, 50.6), 0.01)?.price).toBeCloseTo(50.51); // gap = fill at open
  });
  const pos: Position = { id: "p", planId: "x", symbol: "XYZ", strategy: "orb", side: "long", shares: 100, entry: 50, stop: 49, target: 52, timeStop: etTime("2026-11-27", 11, 30), openedAt: 0, lastPrice: 50, sessionDate: "2026-11-27" };
  const t10 = etTime("2026-11-27", 10, 0);
  test("stop first when one candle hits both", () => {
    expect(checkExit(pos, c(t10, 50, 52.5, 48.5, 51), 0)?.reason).toBe("stop");
  });
  test("gap through the stop fills at the open, worse than the stop", () => {
    const ex = checkExit(pos, c(t10, 48.2, 48.5, 48, 48.3), 0);
    expect(ex).toEqual({ price: 48.2, reason: "stop" });
  });
  test("target, time stop and end of day", () => {
    expect(checkExit(pos, c(t10, 51, 52.1, 50.9, 52), 0)?.reason).toBe("target");
    expect(checkExit(pos, c(etTime("2026-11-27", 11, 25), 50.5, 50.7, 50.4, 50.6), 0)?.reason).toBe("time stop");
    expect(checkExit({ ...pos, timeStop: etTime("2026-11-27", 15, 55) }, c(etTime("2026-11-27", 15, 55), 50.5, 50.7, 50.4, 50.6), 0)?.reason).toBe("end of day");
  });
  test("P&L and R include direction", () => {
    const tr = closeTrade({ ...pos, side: "short", stop: 51, target: 48 }, 49, 1, "manual");
    expect(tr.pnl).toBe(100);
    expect(tr.r).toBe(1);
  });
});

describe("indicators + time", () => {
  test("EMA of a flat series is flat, VWAP weights volume", () => {
    const flat = Array.from({ length: 30 }, (_, i) => c(i, 10, 10, 10, 10));
    expect(ema(flat, 20).at(-1)).toBe(10);
    expect(vwap([c(0, 10, 10, 10, 10, 100), c(1, 20, 20, 20, 20, 300)]).at(-1)).toBe(17.5);
  });
  test("9:30 ET is correct in summer and winter", () => {
    expect(etParts(sessionOpen("2026-07-15")).hour).toBe(9);
    expect(etParts(sessionOpen("2026-12-15")).minute).toBe(30);
    expect(new Date(sessionOpen("2026-07-15")).getUTCHours()).toBe(13);
    expect(new Date(sessionOpen("2026-12-15")).getUTCHours()).toBe(14);
  });
});

describe("data", () => {
  test("bad candles are dropped", () => {
    const now = 10e9;
    const out = cleanCandles([c(1, 10, 11, 9, 10), c(1, 10, 11, 9, 10), c(2, 10, 9, 11, 10), c(3, -1, 1, -2, 0), c(now, 10, 11, 9, 10)], now);
    expect(out.length).toBe(1);
  });
  test("demo data is the same every time", () => {
    const d = demoDates("2026-11-27", 5);
    expect(demoSeries("SPY", d, 3)[4].candles[10]).toEqual(demoSeries("SPY", d, 3)[4].candles[10]);
    expect(demoSeries("SPY", d, 3)[4].candles.length).toBe(78);
  });
});

describe("strategies + backtest", () => {
  test("ORB triggers on the first close above the range with volume", () => {
    const date = "2026-11-27", t0 = sessionOpen(date);
    const prev = Array.from({ length: 30 }, (_, i) => c(t0 - 86400e3 + i * 300e3, 100, 100.2, 99.8, 100, 1000));
    const today = [c(t0, 100, 100.3, 99.9, 100.1, 2000), c(t0 + 300e3, 100.1, 100.4, 100, 100.2, 1500), c(t0 + 600e3, 100.2, 100.3, 100, 100.1, 1200), c(t0 + 900e3, 100.1, 100.7, 100.1, 100.6, 3000)];
    const s = orb({ symbol: "X", date, prev, today, i: 3, allowShorts: true });
    expect(s?.side).toBe("long");
    expect(s?.stop).toBeCloseTo(100.15, 2); // middle of the range
    expect(s!.target - s!.trigger).toBeCloseTo(2 * (s!.trigger - s!.stop), 2);
  });
  test("no setups before the range forms, nothing disabled runs", () => {
    const d = demoSeries("SPY", demoDates("2026-11-27", 2), 1);
    expect(scan({ symbol: "SPY", date: d[1].date, prev: d[0].candles, today: d[1].candles.slice(0, 2), i: 1, allowShorts: true }, { orb: false, pullback: false, vwap: false })).toEqual([]);
  });
  test("backtest respects the daily trade cap", () => {
    const dates = demoDates("2026-11-27", 15);
    const s = demoSeries("NVDA", dates, 2);
    const r = runBacktest(s.map((x) => ({ NVDA: x })), DEFAULT_SETTINGS);
    const perDay: Record<string, number> = {};
    for (const t of r.trades) perDay[t.sessionDate] = (perDay[t.sessionDate] ?? 0) + 1;
    expect(Math.max(0, ...Object.values(perDay))).toBeLessThanOrEqual(3);
    expect(r.stats.trades).toBe(r.trades.length);
  });
});
