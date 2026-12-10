/**
 * DEMO MARKET DATA · made-up 5-minute candles so the app works with no keys.
 * Not real prices. Every screen that shows them says "Demo data".
 *
 * Same inputs always give the same candles (seeded random), so a demo session
 * looks the same every time you open the app.
 */
import { CANDLE_MS, etTime, isWeekday, prevWeekday, sessionOpen } from "../engine/time";
import type { Candle, Session } from "../engine/types";

const CANDLES_PER_DAY = 78; // 9:30 → 16:00

const PROFILE: Record<string, { base: number; vol: number; volume: number }> = {
  SPY: { base: 500, vol: 0.8, volume: 900_000 },
  QQQ: { base: 430, vol: 1.0, volume: 600_000 },
  AAPL: { base: 210, vol: 1.3, volume: 700_000 },
  MSFT: { base: 420, vol: 1.2, volume: 300_000 },
  NVDA: { base: 130, vol: 2.2, volume: 2_500_000 },
  TSLA: { base: 250, vol: 3.0, volume: 1_200_000 },
  AMD: { base: 140, vol: 2.4, volume: 700_000 },
  META: { base: 560, vol: 1.8, volume: 200_000 },
  AMZN: { base: 190, vol: 1.6, volume: 500_000 },
  GOOGL: { base: 170, vol: 1.5, volume: 400_000 },
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(r: () => number) {
  const u = Math.max(1e-9, r()), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function profile(symbol: string) {
  const s = symbol.toUpperCase();
  if (PROFILE[s]) return PROFILE[s];
  const h = hash(s);
  return { base: 20 + (h % 300), vol: 1.2 + (h % 15) / 10, volume: 200_000 + (h % 800_000) };
}

/** The list of demo session dates, oldest first, ending at `today`. */
export function demoDates(today: string, count: number): string[] {
  const out = [today];
  while (out.length < count) out.unshift(prevWeekday(out[0]));
  return out;
}

export type Regime = "up" | "down" | "range";

/** Generate one session from a previous close. */
function genDay(symbol: string, date: string, prevClose: number, seed: number, forced?: Regime): Session {
  const p = profile(symbol);
  const r = rng(seed);
  const roll = r();
  const regime: Regime = forced ?? (roll < 0.38 ? "up" : roll < 0.62 ? "down" : "range");
  const daily = p.vol / 100;
  const sigma = daily / Math.sqrt(CANDLES_PER_DAY);
  const dir = regime === "up" ? 1 : regime === "down" ? -1 : 0;
  const drift = (dir * daily * (0.7 + r() * 0.6)) / CANDLES_PER_DAY;
  const driveLen = 6 + Math.floor(r() * 6); // opening drive candles on trend days

  let price = prevClose * (1 + normal(r) * daily * 0.25);
  const open = price;
  const t0 = sessionOpen(date);
  const candles: Candle[] = [];
  for (let i = 0; i < CANDLES_PER_DAY; i++) {
    const shape = i < 6 ? 1.5 : i > CANDLES_PER_DAY - 7 ? 1.25 : 1; // busier open + close
    const o = price;
    let h = o, l = o;
    // 5 one-minute steps make realistic wicks
    for (let k = 0; k < 5; k++) {
      let step = drift / 5 + (normal(r) * sigma * shape) / Math.sqrt(5);
      if (regime !== "range" && i >= 3 && i < 3 + driveLen) step += (dir * sigma * 0.55) / 5; // opening drive
      if (regime === "range") step += (-0.05 * (price - open) / open) / 5; // pull back toward the open
      price *= 1 + step;
      h = Math.max(h, price); l = Math.min(l, price);
    }
    const move = Math.abs(price - o) / o / sigma;
    const ushape = 0.75 + 1.3 * Math.exp(-i / 6) + 0.6 * Math.exp(-(CANDLES_PER_DAY - 1 - i) / 5);
    const v = Math.round(p.volume * ushape * (0.6 + 0.5 * move) * Math.exp(normal(r) * 0.25) / 1000) * 1000;
    candles.push({ t: t0 + i * CANDLE_MS, o: r2(o), h: r2(h), l: r2(l), c: r2(price), v: Math.max(1000, v) });
  }
  return { symbol, date, candles };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Every demo session for one symbol, oldest first.
 * `todayRegime` lets the app pick a lively "today" so first launch has setups.
 */
export function demoSeries(symbol: string, dates: string[], salt: number, todayRegime?: Regime): Session[] {
  let close = profile(symbol).base;
  return dates.map((date, k) => {
    const forced = k === dates.length - 1 ? todayRegime : undefined;
    const s = genDay(symbol, date, close, hash(`${symbol}|${date}|${salt}`), forced);
    close = s.candles[s.candles.length - 1].c;
    return s;
  });
}

/** Regimes for "today" in the demo: a mix, so all 3 strategies show up. */
export function todayRegime(symbol: string, index: number): Regime {
  return (["up", "down", "range", "up", "down"] as Regime[])[index % 5];
}

/** Most recent weekday on or before this ET date. */
export function lastWeekday(date: string): string {
  return isWeekday(date) ? date : prevWeekday(date);
}

export { etTime };
