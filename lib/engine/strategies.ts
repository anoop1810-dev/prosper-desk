/**
 * STRATEGY ENGINE · the 3 strategies from the course, as exact rules.
 *
 *   orb       Opening range breakout. First 15 min sets a range, trade the
 *             first 5-min close outside it with above-average volume.
 *   pullback  Trend pullback. Price > EMA20 > EMA50 (or the reverse), price
 *             dips to the EMA20 and closes back in the trend direction.
 *   vwap      VWAP reclaim. Price holding above VWAP dips into it and closes
 *             back above (or the reverse for shorts).
 *
 * Every setup has an entry trigger, a stop, a 2R target and a time stop.
 * To add your own strategy: write a function like `orb` below and add it to
 * STRATEGIES at the bottom. Nothing else needs to change.
 */
import { ema, vwap, atr, avgVolumeBefore, round2 } from "./indicators";
import { etParts, etTime, CANDLE_MS } from "./time";
import type { Candle, Setup, Side, StrategyId } from "./types";

export type ScanInput = {
  symbol: string;
  date: string; // session date (ET)
  prev: Candle[]; // previous session (warm-up for EMAs + volume average)
  today: Candle[]; // closed candles of this session, oldest first
  i: number; // index in `today` of the candle that just closed
  allowShorts: boolean;
};

const TARGET_R = 2;
const MIN_STOP_PCT = 0.05; // stop must be at least 0.05% away
const MAX_STOP_PCT = 1.5; // and at most 1.5% away

/** Minutes since midnight ET at the END of candle i. */
const closeMinute = (c: Candle) => {
  const p = etParts(c.t + CANDLE_MS);
  return p.hour * 60 + p.minute;
};

function build(inp: ScanInput, strategy: StrategyId, side: Side, trigger: number, stop: number, timeStop: number, reasons: string[]): Setup | null {
  trigger = round2(trigger); stop = round2(stop);
  const risk = Math.abs(trigger - stop);
  const pct = (risk / trigger) * 100;
  if (risk <= 0 || pct < MIN_STOP_PCT || pct > MAX_STOP_PCT) return null;
  if (side === "long" && stop >= trigger) return null;
  if (side === "short" && stop <= trigger) return null;
  const target = round2(side === "long" ? trigger + TARGET_R * risk : trigger - TARGET_R * risk);
  return { symbol: inp.symbol, strategy, side, trigger, stop, target, timeStop, foundAt: inp.today[inp.i].t + CANDLE_MS, reasons };
}

// ── A · opening range breakout ───────────────────────────────────────
export function orb(inp: ScanInput): Setup | null {
  const { today, i } = inp;
  if (i < 3) return null; // need the 9:30, 9:35, 9:40 candles first
  const range = today.slice(0, 3);
  const hi = Math.max(...range.map((c) => c.h));
  const lo = Math.min(...range.map((c) => c.l));
  const mid = (hi + lo) / 2;
  const c = today[i], p = today[i - 1];
  if (closeMinute(c) > 11 * 60) return null; // only breakouts before 11:00
  const rangePct = ((hi - lo) / c.c) * 100;
  if (rangePct > 1) return null; // range too wide, stop would be too far
  const all = [...inp.prev, ...today];
  const idx = inp.prev.length + i;
  const avgVol = avgVolumeBefore(all, idx, 20);
  if (c.v <= avgVol) return null;
  // only the FIRST close outside the range counts
  for (let k = 3; k < i; k++) if (today[k].c > hi || today[k].c < lo) return null;
  const timeStop = etTime(inp.date, 11, 30);
  const volX = (c.v / avgVol).toFixed(1);
  if (c.c > hi && p.c <= hi) {
    return build(inp, "orb", "long", c.c, mid, timeStop, [
      `5-min candle closed at $${c.c.toFixed(2)}, above the opening range high of $${hi.toFixed(2)}`,
      `volume ${volX}x the 20-candle average`,
      `opening range is ${rangePct.toFixed(2)}% of price (under the 1% limit)`,
    ]);
  }
  if (inp.allowShorts && c.c < lo && p.c >= lo) {
    return build(inp, "orb", "short", c.c, mid, timeStop, [
      `5-min candle closed at $${c.c.toFixed(2)}, below the opening range low of $${lo.toFixed(2)}`,
      `volume ${volX}x the 20-candle average`,
      `opening range is ${rangePct.toFixed(2)}% of price (under the 1% limit)`,
    ]);
  }
  return null;
}

// ── B · trend pullback ───────────────────────────────────────────────
export function pullback(inp: ScanInput): Setup | null {
  const { today, i } = inp;
  const m = closeMinute(today[i]);
  if (m < 10 * 60 || m > 15 * 60) return null; // 10:00 to 3:00 PM only
  const all = [...inp.prev, ...today];
  const idx = inp.prev.length + i;
  if (idx < 55) return null;
  const e20 = ema(all, 20), e50 = ema(all, 50);
  const c = all[idx];
  const spread = Math.abs(e20[idx] - e50[idx]) / c.c * 100;
  if (spread < 0.05) return null; // EMAs tangled = no clear trend
  const recent = all.slice(idx - 2, idx + 1);
  const swing = all.slice(idx - 4, idx + 1);
  const eod = etTime(inp.date, 15, 55);
  const up = c.c > e20[idx] && e20[idx] > e50[idx] && e20[idx] > e20[idx - 3];
  const down = c.c < e20[idx] && e20[idx] < e50[idx] && e20[idx] < e20[idx - 3];
  // a real pullback: at least one of the 3 candles before this one closed against
  // the trend, and this is the FIRST candle closing back with the trend
  const prior = all.slice(idx - 3, idx);
  const prevC = all[idx - 1];
  if (up && prior.some((x) => x.c < x.o) && !(prevC.c > prevC.o) && Math.min(...recent.map((x) => x.l)) <= e20[idx] * 1.001 && c.c > c.o) {
    return build(inp, "pullback", "long", c.h + 0.01, Math.min(...swing.map((x) => x.l)) - 0.01, eod, [
      `uptrend: price above EMA 20 ($${e20[idx].toFixed(2)}) above EMA 50 ($${e50[idx].toFixed(2)})`,
      `price pulled back to the EMA 20 and this candle closed green`,
      `entry is a break above this candle's high ($${c.h.toFixed(2)})`,
    ]);
  }
  if (inp.allowShorts && down && prior.some((x) => x.c > x.o) && !(prevC.c < prevC.o) && Math.max(...recent.map((x) => x.h)) >= e20[idx] * 0.999 && c.c < c.o) {
    return build(inp, "pullback", "short", c.l - 0.01, Math.max(...swing.map((x) => x.h)) + 0.01, eod, [
      `downtrend: price below EMA 20 ($${e20[idx].toFixed(2)}) below EMA 50 ($${e50[idx].toFixed(2)})`,
      `price bounced up to the EMA 20 and this candle closed red`,
      `entry is a break below this candle's low ($${c.l.toFixed(2)})`,
    ]);
  }
  return null;
}

// ── C · VWAP reclaim ─────────────────────────────────────────────────
export function vwapReclaim(inp: ScanInput): Setup | null {
  const { today, i } = inp;
  const m = closeMinute(today[i]);
  if (m < 10 * 60 || m > 15 * 60 || i < 7) return null;
  const vw = vwap(today);
  const a = atr([...inp.prev, ...today])[inp.prev.length + i];
  const c = today[i];
  const before = today.slice(i - 6, i);
  const above = before.filter((x, k) => x.c > vw[i - 6 + k]).length;
  const eod = etTime(inp.date, 15, 55);
  if (above >= 5 && c.l <= vw[i] && c.c > vw[i] && c.c > c.o) {
    return build(inp, "vwap", "long", c.h + 0.01, Math.min(c.l, vw[i] - 0.5 * a) - 0.01, eod, [
      `price held above VWAP for ${above} of the last 6 candles`,
      `this candle dipped to VWAP ($${vw[i].toFixed(2)}) and closed back above it, green`,
      `entry is a break above this candle's high ($${c.h.toFixed(2)})`,
    ]);
  }
  const below = 6 - above;
  if (inp.allowShorts && below >= 5 && c.h >= vw[i] && c.c < vw[i] && c.c < c.o) {
    return build(inp, "vwap", "short", c.l - 0.01, Math.max(c.h, vw[i] + 0.5 * a) + 0.01, eod, [
      `price held below VWAP for ${below} of the last 6 candles`,
      `this candle poked up to VWAP ($${vw[i].toFixed(2)}) and closed back below it, red`,
      `entry is a break below this candle's low ($${c.l.toFixed(2)})`,
    ]);
  }
  return null;
}

export const STRATEGIES: Record<StrategyId, (inp: ScanInput) => Setup | null> = {
  orb,
  pullback,
  vwap: vwapReclaim,
};

/** Max setups per strategy, per ticker, per day (from the course rules). */
export const DAILY_LIMIT: Record<StrategyId, number> = { orb: 1, pullback: 2, vwap: 2 };

/** Run every enabled strategy on the candle that just closed. */
export function scan(inp: ScanInput, enabled: Record<StrategyId, boolean>): Setup[] {
  const out: Setup[] = [];
  for (const id of Object.keys(STRATEGIES) as StrategyId[]) {
    if (!enabled[id]) continue;
    const s = STRATEGIES[id](inp);
    if (s) out.push(s);
  }
  return out;
}
