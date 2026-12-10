/** MARKET ANALYST · turns candles into one plain-English read per ticker. */
import { ema, vwap, atr, avgVolumeBefore } from "./indicators";
import type { AnalystRead, Candle } from "./types";

export function analyze(symbol: string, prev: Candle[], today: Candle[]): AnalystRead | null {
  if (!today.length) return null;
  const all = [...prev, ...today];
  const n = all.length - 1;
  const e20 = ema(all, 20)[n], e50 = ema(all, 50)[n];
  const vw = vwap(today)[today.length - 1];
  const a = atr(all)[n];
  const last = today[today.length - 1];
  const open = today[0].o;
  const changePct = ((last.c - open) / open) * 100;
  const relVolume = last.v / Math.max(1, avgVolumeBefore(all, n, 20));
  const trend: AnalystRead["trend"] = last.c > e20 && e20 > e50 ? "up" : last.c < e20 && e20 < e50 ? "down" : "flat";
  let openingRange: AnalystRead["openingRange"];
  if (today.length >= 3) {
    const r = today.slice(0, 3);
    const high = Math.max(...r.map((c) => c.h)), low = Math.min(...r.map((c) => c.l));
    openingRange = { high, low, pctOfPrice: ((high - low) / last.c) * 100 };
  }
  const above = last.c >= vw;
  const summary =
    trend === "up" ? (above ? "Uptrend · above VWAP" : "Uptrend · under VWAP") :
    trend === "down" ? (above ? "Downtrend · over VWAP" : "Downtrend · below VWAP") :
    `Choppy · ${above ? "above" : "below"} VWAP`;
  return { symbol, price: last.c, changePct, trend, vwap: vw, ema20: e20, ema50: e50, atr: a, relVolume, openingRange, summary };
}
