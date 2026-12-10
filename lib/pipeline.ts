/**
 * THE PIPELINE · runs every time the app refreshes.
 *
 *   market data → analyst → (exits first) → working orders → strategy engine
 *   → risk manager → trade plan → waits for YOU (approve / reject / modify)
 *
 * Every candle is processed exactly once (tracked in state.processed).
 */
import path from "node:path";
import { randomUUID } from "node:crypto";
import { JsonFileStore } from "./store/json-store";
import type { State, Store } from "./store/types";
import { getMarket, demoSessions, type MarketView } from "./data/market";
import { lastWeekday } from "./data/demo";
import { analyze } from "./engine/analyst";
import { checkRisk, type AccountSnapshot } from "./engine/risk";
import { scan, DAILY_LIMIT } from "./engine/strategies";
import { checkExit, closeTrade, tryFill, unrealized } from "./engine/broker";
import { runBacktest } from "./engine/backtest";
import { CANDLE_MS, etParts, sessionClose, sessionOpen } from "./engine/time";
import { DEFAULT_SETTINGS, type AnalystRead, type Plan, type Position, type Setup, type Trade } from "./engine/types";
import { explainPlan, rulesExplanation, rulesReview } from "./ai";

const ORDER_LIFETIME = 3 * CANDLE_MS; // an approved entry order cancels after 15 min

// ── store (one per server process) ──────────────────────────────────
const g = globalThis as unknown as { __dtStore?: Store };
export function store(): Store {
  if (!g.__dtStore) g.__dtStore = new JsonFileStore(path.join(process.cwd(), "data", "store.json"), seedState, migrate);
  return g.__dtStore;
}

/** Older save files get any new settings fields filled in with defaults. */
function migrate(s: State): State {
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings, rules: { ...DEFAULT_SETTINGS.rules, ...s.settings?.rules }, strategies: { ...DEFAULT_SETTINGS.strategies, ...s.settings?.strategies } };
  s.processed ??= {}; s.reviews ??= []; s.plans ??= []; s.positions ??= []; s.trades ??= [];
  return s;
}

// ── first run: a lively demo ────────────────────────────────────────
export async function seedState(): Promise<State> {
  const date = lastWeekday(etParts(Date.now()).date);
  const settings = structuredClone(DEFAULT_SETTINGS);
  let best: { salt: number; clock: number } | null = null;
  for (let salt = 1; salt <= 40 && !best; salt++) {
    const s = { settings, demo: { date, salt, clock: 0 } } as State;
    const t = firstLivelyMoment(s);
    if (t && t <= sessionOpen(date) + 60 * 60000) best = { salt, clock: t };
  }
  best ??= { salt: 1, clock: sessionOpen(date) + 30 * 60000 };
  const state: State = {
    version: 1, settings, plans: [], positions: [], trades: [], reviews: [], processed: {},
    demo: { date, salt: best.salt, clock: best.clock }, createdAt: Date.now(),
  };
  // demo history: the last 5 demo sessions before "today", every approved setup taken
  const days = [] as Record<string, import("./engine/types").Session>[];
  const series = Object.fromEntries(settings.watchlist.map((s) => [s, demoSessions(s, state)]));
  const n = series[settings.watchlist[0]].length;
  for (let k = n - 7; k < n - 1; k++) days.push(Object.fromEntries(settings.watchlist.map((s) => [s, series[s][k]])));
  const bt = runBacktest(days, settings);
  state.trades = bt.trades.map((t) => ({ ...t, id: randomUUID(), demo: true }));
  state.reviews = [{ id: randomUUID(), createdAt: Date.now(), author: "Built-in rules · demo history", text: rulesReview(state.trades), tradeCount: state.trades.length }];
  return state;
}

/** Earliest demo time with at least 2 live setups, so first launch isn't empty. */
function firstLivelyMoment(state: State): number | null {
  const found: Setup[] = [];
  for (const sym of state.settings.watchlist) {
    const s = demoSessions(sym, state);
    const prev = s[s.length - 2].candles, today = s[s.length - 1].candles;
    for (let i = 0; i < 40; i++) found.push(...scan({ symbol: sym, date: state.demo.date, prev, today: today.slice(0, i + 1), i, allowShorts: true }, state.settings.strategies));
  }
  found.sort((a, b) => a.foundAt - b.foundAt);
  for (const f of found) {
    const live = found.filter((x) => x.foundAt <= f.foundAt && f.foundAt < x.foundAt + ORDER_LIFETIME);
    if (new Set(live.map((x) => x.symbol)).size >= 2) return f.foundAt;
  }
  return null;
}

// ── account math ─────────────────────────────────────────────────────
export function account(state: State, date: string): AccountSnapshot & { start: number; realized: number; unrealized: number; cash: number } {
  const real = state.trades.filter((t) => !t.demo);
  const realized = real.reduce((s, t) => s + t.pnl, 0);
  const unreal = state.positions.reduce((s, p) => s + unrealized(p), 0);
  const reserved = state.positions.reduce((s, p) => s + p.entry * p.shares, 0);
  const working = state.plans.filter((p) => p.status === "approved").reduce((s, p) => s + p.risk.positionCost, 0);
  const start = state.settings.rules.accountSize;
  return {
    start, realized, unrealized: unreal,
    equity: start + realized + unreal,
    cash: start + realized - reserved,
    buyingPower: Math.max(0, start + realized - reserved - working),
    realizedToday: real.filter((t) => t.sessionDate === date).reduce((s, t) => s + t.pnl, 0),
    tradesToday: real.filter((t) => t.sessionDate === date).length + state.positions.filter((p) => p.sessionDate === date).length,
    openPositions: state.positions.length + state.plans.filter((p) => p.status === "approved").length,
    openSymbols: [...state.positions.map((p) => p.symbol), ...state.plans.filter((p) => p.status === "approved").map((p) => p.setup.symbol)],
  };
}

// ── the sync: process new candles ────────────────────────────────────
export type SyncResult = { view: MarketView; reads: AnalystRead[]; aiErrors: string[] };

export async function sync(): Promise<SyncResult> {
  const st = store();
  const snapshot = await st.read();
  const view = await getMarket(snapshot);
  const newPlans: Plan[] = [];

  await st.update((s) => {
    const slip = s.settings.rules.slippagePerShare;
    // a new session: anything left from an old one is done
    for (const p of s.plans) if ((p.status === "pending" || p.status === "approved") && p.sessionDate !== view.date) p.status = "expired";
    for (const [sym, d] of Object.entries(view.data)) {
      const lastDone = s.processed[`${view.mode}:${sym}`] ?? 0;
      d.today.forEach((c, i) => {
        if (c.t <= lastDone) return;
        // 1. exits first
        for (const p of s.positions.filter((x) => x.symbol === sym && c.t > x.openedAt)) {
          const ex = checkExit(p, c, slip);
          if (ex) { s.trades.push(closeTrade(p, ex.price, c.t + CANDLE_MS, ex.reason)); s.positions = s.positions.filter((x) => x.id !== p.id); }
          else p.lastPrice = c.c;
        }
        // 2. approved entry orders
        for (const o of s.plans.filter((x) => x.status === "approved" && x.setup.symbol === sym && c.t >= x.setup.foundAt)) {
          if (c.t >= o.expiresAt) { o.status = "expired"; continue; }
          const f = tryFill(o, c, slip);
          if (!f) continue;
          o.status = "filled";
          const pos: Position = { id: randomUUID(), planId: o.id, symbol: sym, strategy: o.setup.strategy, side: o.setup.side, shares: o.risk.shares, entry: Math.round(f.price * 100) / 100, stop: o.setup.stop, target: o.setup.target, timeStop: o.setup.timeStop, openedAt: c.t, lastPrice: c.c, sessionDate: view.date };
          const ex = checkExit(pos, c, slip, true);
          if (ex) s.trades.push(closeTrade(pos, ex.price, c.t + CANDLE_MS, ex.reason)); else s.positions.push(pos);
        }
        // 3. new setups → trade plans (only ones you could still act on)
        const found = scan({ symbol: sym, date: view.date, prev: d.prev, today: d.today.slice(0, i + 1), i, allowShorts: s.settings.allowShorts }, s.settings.strategies);
        for (const setup of found) {
          const expiresAt = setup.foundAt + ORDER_LIFETIME;
          const today = s.plans.filter((p) => p.sessionDate === view.date && p.setup.symbol === sym);
          if (today.filter((p) => p.setup.strategy === setup.strategy).length >= DAILY_LIMIT[setup.strategy]) continue;
          if (today.some((p) => p.status === "pending" || p.status === "approved")) continue;
          if (expiresAt <= view.now) continue; // too old to act on
          const risk = checkRisk(setup, s.settings.rules, account(s, view.date));
          const plan: Plan = {
            id: randomUUID(), createdAt: setup.foundAt, sessionDate: view.date, setup, risk,
            explanation: rulesExplanation({ setup, risk }), status: risk.ok ? "pending" : "blocked", expiresAt,
          };
          s.plans.push(plan);
          if (risk.ok) newPlans.push(plan);
        }
        s.processed[`${view.mode}:${sym}`] = c.t;
      });
    }
    // pending plans you didn't decide on in time
    for (const p of s.plans) if (p.status === "pending" && p.expiresAt <= view.now) p.status = "expired";
    // keep the file small: plans from the last 10 sessions
    const keepDates = [...new Set(s.plans.map((p) => p.sessionDate))].sort().slice(-10);
    s.plans = s.plans.filter((p) => keepDates.includes(p.sessionDate));
  });

  const reads = Object.entries(view.data).map(([sym, d]) => analyze(sym, d.prev, d.today)).filter(Boolean) as AnalystRead[];

  // AI explanations for brand-new plans (max 3 per refresh to keep costs tiny)
  const aiErrors: string[] = [];
  const settings = (await st.read()).settings;
  const explained = await Promise.all(newPlans.slice(-3).map(async (p) => {
    const r = await explainPlan(settings, p, reads.find((x) => x.symbol === p.setup.symbol));
    if (r.error) aiErrors.push(r.error);
    return { id: p.id, explanation: r.explanation };
  }));
  if (explained.some((e) => e.explanation.author !== "Built-in rules")) {
    await st.update((s) => { for (const e of explained) { const p = s.plans.find((x) => x.id === e.id); if (p) p.explanation = e.explanation; } });
  }
  return { view, reads, aiErrors: [...new Set(aiErrors)] };
}

// ── your decisions ───────────────────────────────────────────────────
export class UserError extends Error {}

export async function decide(id: string, action: "approve" | "reject", view: MarketView, change?: { stop?: number; target?: number; shares?: number }) {
  return store().update((s) => {
    const plan = s.plans.find((p) => p.id === id);
    if (!plan) throw new UserError("That plan doesn't exist anymore. Refresh the page.");
    if (plan.status !== "pending") throw new UserError(`This plan is already ${plan.status}.`);
    if (plan.expiresAt <= view.now) { plan.status = "expired"; throw new UserError("Too late: this plan expired (15 minutes after it was found)."); }
    if (action === "reject") { plan.status = "rejected"; plan.decidedAt = view.now; return plan; }
    if (!view.marketOpen) throw new UserError("The market is closed, so plans can't be approved right now.");
    let setup = plan.setup;
    if (change && (change.stop !== undefined || change.target !== undefined)) {
      const stop = change.stop ?? setup.stop, target = change.target ?? setup.target;
      const long = setup.side === "long";
      if (long ? stop >= setup.trigger : stop <= setup.trigger) throw new UserError(`For a ${setup.side}, the stop has to be ${long ? "below" : "above"} the entry ($${setup.trigger.toFixed(2)}).`);
      if (long ? target <= setup.trigger : target >= setup.trigger) throw new UserError(`For a ${setup.side}, the target has to be ${long ? "above" : "below"} the entry.`);
      setup = { ...setup, stop, target };
    }
    const risk = checkRisk(setup, s.settings.rules, account(s, view.date), change?.shares);
    if (!risk.ok) throw new UserError(risk.blockers[0]);
    const modified = Boolean(change && Object.values(change).some((v) => v !== undefined));
    Object.assign(plan, { setup, risk, status: "approved", decidedAt: view.now, modified });
    if (modified) plan.explanation = { ...plan.explanation, plainRisk: rulesExplanation({ setup, risk }).plainRisk };
    return plan;
  });
}

export async function closePosition(id: string, view: MarketView) {
  return store().update((s) => {
    const p = s.positions.find((x) => x.id === id);
    if (!p) throw new UserError("That position is already closed. Refresh the page.");
    const slip = s.settings.rules.slippagePerShare;
    const exit = p.side === "long" ? p.lastPrice - slip : p.lastPrice + slip;
    const t: Trade = closeTrade(p, exit, view.now, "manual");
    s.trades.push(t);
    s.positions = s.positions.filter((x) => x.id !== id);
    return t;
  });
}

/** Demo only: move the demo clock forward. */
export async function advanceDemo(minutes: number) {
  return store().update((s) => {
    const close = sessionClose(s.demo.date);
    if (s.demo.clock >= close) throw new UserError("The demo session is over. Reset the demo in Settings to replay it.");
    s.demo.clock = Math.min(close, s.demo.clock + minutes * 60000);
    return s.demo.clock;
  });
}

export const isSessionOver = (s: State) => s.demo.clock >= sessionClose(s.demo.date);
