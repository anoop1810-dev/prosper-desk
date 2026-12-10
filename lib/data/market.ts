/**
 * MARKET DATA LAYER · one interface, two sources.
 *   demo  made-up candles + a demo clock you move forward (no keys needed)
 *   live  real 5-minute candles from Alpaca's free market data (IEX feed)
 *
 * Bad data stops here: candles with impossible values, duplicates or future
 * timestamps are dropped before any strategy sees them.
 */
import { env } from "../env";
import { demoDates, demoSeries, todayRegime } from "./demo";
import { CANDLE_MS, etParts, sessionClose, sessionOpen } from "../engine/time";
import type { Candle, Session } from "../engine/types";
import type { State } from "../store/types";

export type SymbolData = { prev: Candle[]; today: Candle[] };
export type MarketView = {
  mode: "demo" | "live";
  now: number;
  date: string; // session date being shown (ET)
  marketOpen: boolean; // can plans be approved right now?
  data: Record<string, SymbolData>;
  error?: string;
};

export const liveDataEnabled = () => Boolean(env("ALPACA_KEY_ID") && env("ALPACA_SECRET_KEY"));

// ── validation ───────────────────────────────────────────────────────
export function cleanCandles(raw: Candle[], now: number): Candle[] {
  const seen = new Set<number>();
  return raw
    .filter((c) =>
      [c.o, c.h, c.l, c.c, c.v].every((x) => Number.isFinite(x)) &&
      c.o > 0 && c.l > 0 && c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c) && c.v >= 0 &&
      c.t + CANDLE_MS <= now + 1000 && !seen.has(c.t) && (seen.add(c.t), true))
    .sort((a, b) => a.t - b.t);
}

// ── demo ─────────────────────────────────────────────────────────────
const demoCache = new Map<string, Session[]>();
const DEMO_DAYS = 61; // ~3 months of sessions, always the same length so prices match everywhere
export function demoSessions(symbol: string, state: State): Session[] {
  const days = DEMO_DAYS;
  const key = `${symbol}|${state.demo.date}|${state.demo.salt}`;
  if (!demoCache.has(key)) {
    const idx = Math.max(0, state.settings.watchlist.indexOf(symbol));
    demoCache.set(key, demoSeries(symbol, demoDates(state.demo.date, days), state.demo.salt, todayRegime(symbol, idx)));
  }
  return demoCache.get(key)!;
}

function demoView(state: State): MarketView {
  const now = state.demo.clock;
  const data: Record<string, SymbolData> = {};
  for (const sym of state.settings.watchlist) {
    const s = demoSessions(sym, state);
    data[sym] = { prev: s[s.length - 2].candles, today: s[s.length - 1].candles.filter((c) => c.t + CANDLE_MS <= now) };
  }
  const open = now >= sessionOpen(state.demo.date) && now < sessionClose(state.demo.date);
  return { mode: "demo", now, date: state.demo.date, marketOpen: open, data };
}

// ── live (Alpaca) ────────────────────────────────────────────────────
type AlpacaBar = { t: string; o: number; h: number; l: number; c: number; v: number };

export class DataError extends Error {}

async function alpacaBars(symbols: string[], startMs: number, endMs: number): Promise<Record<string, Candle[]>> {
  const out: Record<string, Candle[]> = {};
  let token: string | undefined;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ symbols: symbols.join(","), timeframe: "5Min", start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString(), feed: "iex", limit: "10000", adjustment: "raw" });
    if (token) q.set("page_token", token);
    let res: Response;
    try {
      res = await fetch(`https://data.alpaca.markets/v2/stocks/bars?${q}`, {
        headers: { "APCA-API-KEY-ID": env("ALPACA_KEY_ID"), "APCA-API-SECRET-KEY": env("ALPACA_SECRET_KEY") },
        signal: AbortSignal.timeout(15000), cache: "no-store",
      });
    } catch {
      throw new DataError("Couldn't reach Alpaca. Check your internet, then try again.");
    }
    if (res.status === 401 || res.status === 403) throw new DataError("Alpaca rejected your keys. Paste them again in Settings → Keys (no spaces).");
    if (res.status === 429) throw new DataError("Alpaca says too many requests. Wait a minute.");
    if (!res.ok) throw new DataError(`Alpaca returned an error (${res.status}). Try again in a minute.`);
    const body = (await res.json()) as { bars?: Record<string, AlpacaBar[]>; next_page_token?: string | null };
    for (const [sym, bars] of Object.entries(body.bars ?? {})) {
      (out[sym] ??= []).push(...bars.map((b) => ({ t: Date.parse(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
    }
    token = body.next_page_token ?? undefined;
    if (!token) break;
  }
  return out;
}

/** Group candles into regular-hours sessions by ET date, oldest first. */
function bySession(candles: Candle[]): { date: string; candles: Candle[] }[] {
  const map = new Map<string, Candle[]>();
  for (const c of candles) {
    const p = etParts(c.t);
    const m = p.hour * 60 + p.minute;
    if (m < 9 * 60 + 30 || m >= 16 * 60) continue; // regular hours only
    (map.get(p.date) ?? map.set(p.date, []).get(p.date)!).push(c);
  }
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, candles]) => ({ date, candles }));
}

async function liveView(state: State): Promise<MarketView> {
  const now = Date.now();
  const syms = state.settings.watchlist;
  const raw = await alpacaBars(syms, now - 6 * 86400000, now);
  const data: Record<string, SymbolData> = {};
  let date = "";
  for (const sym of syms) {
    const sessions = bySession(cleanCandles(raw[sym] ?? [], now));
    if (!sessions.length) continue;
    const last = sessions[sessions.length - 1];
    date = last.date > date ? last.date : date;
    data[sym] = { prev: sessions[sessions.length - 2]?.candles ?? [], today: last.candles };
  }
  if (!date) throw new DataError("Alpaca returned no candles for your watchlist. Check the tickers in Settings.");
  for (const sym of Object.keys(data)) {
    // a ticker with no candles today keeps yesterday as "prev" only
    const last = data[sym].today[data[sym].today.length - 1];
    if (last && etParts(last.t).date !== date) data[sym] = { prev: data[sym].today, today: [] };
  }
  const today = etParts(now).date;
  const open = date === today && now >= sessionOpen(today) && now < sessionClose(today);
  return { mode: "live", now, date, marketOpen: open, data };
}

export async function getMarket(state: State): Promise<MarketView> {
  if (!liveDataEnabled()) return demoView(state);
  try {
    return await liveView(state);
  } catch (e) {
    const v = demoView(state);
    v.error = e instanceof DataError ? e.message : "Live data failed. Showing demo data for now.";
    return v;
  }
}

/** Past sessions for the backtester. */
export async function historyFor(symbol: string, days: number, state: State): Promise<{ sessions: Session[]; mode: "demo" | "live" }> {
  if (liveDataEnabled()) {
    const now = Date.now();
    const raw = await alpacaBars([symbol], now - Math.ceil(days * 1.6 + 4) * 86400000, now);
    const sessions = bySession(cleanCandles(raw[symbol] ?? [], now)).filter((s) => s.candles.length >= 70).map((s) => ({ symbol, ...s }));
    return { sessions: sessions.slice(-(days + 1)), mode: "live" };
  }
  const all = demoSessions(symbol, state);
  return { sessions: all.slice(0, -1).slice(-(days + 1)), mode: "demo" }; // never include the demo "today"
}
