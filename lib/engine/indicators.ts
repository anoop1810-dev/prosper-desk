/** Indicators, computed in code (never by the AI). All pure functions. */
import type { Candle } from "./types";

/** Exponential moving average of closes. Returns one value per candle. */
export function ema(candles: Candle[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  candles.forEach((c, i) => out.push(i === 0 ? c.c : c.c * k + out[i - 1] * (1 - k)));
  return out;
}

/** Session VWAP: cumulative (typical price × volume) ÷ cumulative volume. */
export function vwap(candles: Candle[]): number[] {
  let pv = 0, vol = 0;
  return candles.map((c) => {
    const tp = (c.h + c.l + c.c) / 3;
    pv += tp * c.v; vol += c.v;
    return vol > 0 ? pv / vol : c.c;
  });
}

/** Average true range (Wilder). */
export function atr(candles: Candle[], period = 14): number[] {
  const out: number[] = [];
  let prev = 0;
  candles.forEach((c, i) => {
    const tr = i === 0 ? c.h - c.l : Math.max(c.h - c.l, Math.abs(c.h - candles[i - 1].c), Math.abs(c.l - candles[i - 1].c));
    prev = i === 0 ? tr : i < period ? (prev * i + tr) / (i + 1) : (prev * (period - 1) + tr) / period;
    out.push(prev);
  });
  return out;
}

/** Simple average of the last `n` volumes before index `i` (not including i). */
export function avgVolumeBefore(candles: Candle[], i: number, n = 20): number {
  const from = Math.max(0, i - n);
  const slice = candles.slice(from, i);
  if (!slice.length) return candles[i]?.v ?? 0;
  return slice.reduce((s, c) => s + c.v, 0) / slice.length;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
