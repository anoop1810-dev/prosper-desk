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
import { DEFAULT_SETTINGS, STRATEGY_NAMES, type AIReview, type AnalystRead, type Plan, type Position, type Setup, type Trade } from "./engine/types";
import { DATA_DIR } from "./env";
import { explainPlan, reviewPlan, rulesExplanation, rulesReview } from "./ai";
import { computeStats } from "./engine/backtest";
import { cycleDone, emit, setDeskClock, status, work } from "./agents/telemetry";
import { money, timeET } from "./format";

const ORDER_LIFETIME = 3 * CANDLE_MS; // an approved entry order cancels after 15 min

// ── store (one per server process) ──────────────────────────────────
const g = globalThis as unknown as { __dtStore?: Store };
export function store(): Store {
  if (!g.__dtStore) g.__dtStore = new JsonFileStore(path.join(DATA_DIR, "store.json"), seedState, migrate);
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

const g2 = globalThis as unknown as { __lastDataError?: string | null };

export async function sync(): Promise<SyncResult> {
  const t0 = performance.now();
  const st = store();
  const snapshot = await st.read();
  // ── Data Scout
  const dataDone = work("data", snapshot.settings.watchlist.length ? `Fetching 5-minute candles for ${snapshot.settings.watchlist.join(", ")}…` : "No tickers on the watchlist.");
  const view = await getMarket(snapshot);
  setDeskClock(view.mode === "demo" ? view.now : null); // demo: the feed shows demo-clock times
  const totalToday = Object.values(view.data).reduce((n, d) => n + d.today.length, 0);
  if (view.error && g2.__lastDataError !== view.error) emit("data", view.error, { kind: "error" });
  else if (!view.error && g2.__lastDataError) emit("data", "Live data is back.", { kind: "info" });
  g2.__lastDataError = view.error ?? null;
  // ── Market Analyst (pure math, so it reads before the lock)
  const readDone = work("analyst", "Reading the tape…");
  const reads = Object.entries(view.data).map(([sym, d]) => analyze(sym, d.prev, d.today)).filter(Boolean) as AnalystRead[];
  const mover = [...reads].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0];

  const newPlans: Plan[] = [];
  const tally = { fresh: 0, setups: 0, plans: 0, blocked: 0, fills: 0, exits: 0, expired: 0 };
  const scanDone = work("strategy", "Scanning new candles for setups…");

  await st.update((s) => {
    const slip = s.settings.rules.slippagePerShare;
    // counted inside the lock, so two refreshes at once never announce the same candle twice
    tally.fresh = Object.entries(view.data).reduce((n, [sym, d]) => n + d.today.filter((c) => c.t > (s.processed[`${view.mode}:${sym}`] ?? 0)).length, 0);
    if (tally.fresh > 0) {
      emit("data", `${tally.fresh} new candle${tally.fresh === 1 ? "" : "s"} across ${Object.keys(view.data).length} tickers (${view.mode === "demo" ? "demo" : "Alpaca IEX"}, up to ${timeET(view.now)} ET).`, { to: "analyst" });
      if (mover) emit("analyst", `Biggest mover ${mover.symbol} ${mover.changePct > 0 ? "+" : ""}${mover.changePct.toFixed(2)}%, trend ${mover.trend}, ${mover.relVolume.toFixed(1)}x volume. ${reads.filter((r) => r.trend === "up").length} up, ${reads.filter((r) => r.trend === "down").length} down.`, { to: "strategy", symbol: mover.symbol });
    }
    // a new session: anything left from an old one is done
    for (const p of s.plans) if ((p.status === "pending" || p.status === "approved") && p.sessionDate !== view.date) p.status = "expired";
    for (const [sym, d] of Object.entries(view.data)) {
      const lastDone = s.processed[`${view.mode}:${sym}`] ?? 0;
      d.today.forEach((c, i) => {
        if (c.t <= lastDone) return;
        // 1. exits first
        for (const p of s.positions.filter((x) => x.symbol === sym && c.t > x.openedAt)) {
          const ex = checkExit(p, c, slip);
          if (ex) {
            const t = closeTrade(p, ex.price, c.t + CANDLE_MS, ex.reason);
            s.trades.push(t); s.positions = s.positions.filter((x) => x.id !== p.id); tally.exits++;
            emit("execution", `${sym} ${p.side} closed at ${t.exit.toFixed(2)} (${ex.reason}): ${t.r > 0 ? "+" : ""}${t.r}R, ${money(t.pnl)}.`, { kind: "exit", to: "journal", symbol: sym });
          }
          else p.lastPrice = c.c;
        }
        // 2. approved entry orders
        for (const o of s.plans.filter((x) => x.status === "approved" && x.setup.symbol === sym && c.t >= x.setup.foundAt)) {
          if (c.t >= o.expiresAt) { o.status = "expired"; tally.expired++; emit("execution", `${sym} entry order expired: price never reached ${o.setup.trigger.toFixed(2)}.`, { symbol: sym }); continue; }
          const f = tryFill(o, c, slip);
          if (!f) continue;
          o.status = "filled";
          const pos: Position = { id: randomUUID(), planId: o.id, symbol: sym, strategy: o.setup.strategy, side: o.setup.side, shares: o.risk.shares, entry: Math.round(f.price * 100) / 100, stop: o.setup.stop, target: o.setup.target, timeStop: o.setup.timeStop, openedAt: c.t, lastPrice: c.c, sessionDate: view.date, review: o.review, auto: o.auto };
          tally.fills++;
          emit("execution", `Filled ${pos.shares} ${sym} ${pos.side} at ${pos.entry.toFixed(2)}. Stop ${pos.stop.toFixed(2)}, target ${pos.target.toFixed(2)}.`, { kind: "fill", symbol: sym });
          const ex = checkExit(pos, c, slip, true);
          if (ex) {
            const t = closeTrade(pos, ex.price, c.t + CANDLE_MS, ex.reason); s.trades.push(t); tally.exits++;
            emit("execution", `${sym} hit its ${ex.reason} on the entry candle: ${t.r}R, ${money(t.pnl)}.`, { kind: "exit", to: "journal", symbol: sym });
          } else s.positions.push(pos);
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
          tally.setups++;
          emit("strategy", `${STRATEGY_NAMES[setup.strategy]} ${setup.side} on ${sym}: trigger ${setup.trigger.toFixed(2)}, stop ${setup.stop.toFixed(2)}, target ${setup.target.toFixed(2)}.`, { to: "risk", symbol: sym });
          if (risk.ok) {
            newPlans.push(plan); tally.plans++;
            emit("risk", `${sym} approved for sizing: ${risk.shares} shares, risks ${money(risk.riskDollars)} for ${risk.rr}R.`, { to: "writer", symbol: sym });
            emit("writer", `Plan ready: ${sym} ${setup.side} ${risk.shares} shares, open until ${timeET(expiresAt)} ET. Sent for the AI check.`, { to: "reviewer", symbol: sym });
          } else {
            tally.blocked++;
            emit("risk", `Blocked ${sym}: ${risk.blockers[0]}`, { kind: "warn", symbol: sym });
          }
        }
        s.processed[`${view.mode}:${sym}`] = c.t;
      });
    }
    // pending plans you didn't decide on in time
    for (const p of s.plans) if (p.status === "pending" && p.expiresAt <= view.now) {
      p.status = "expired";
      emit("you", `${p.setup.symbol} plan expired: no decision within 15 minutes.`, { kind: "warn", symbol: p.setup.symbol });
    }
    // keep the file small: plans from the last 10 sessions
    const keepDates = [...new Set(s.plans.map((p) => p.sessionDate))].sort().slice(-10);
    s.plans = s.plans.filter((p) => keepDates.includes(p.sessionDate));
  });

  dataDone(view.error ? view.error : `${view.mode === "demo" ? "Demo" : "Alpaca"} · ${totalToday} candles today · last check ${timeET(view.now)} ET`,
    view.error ? "error" : "idle", { mode: view.mode, tickers: Object.keys(view.data).length, candlesToday: totalToday, newCandles: tally.fresh });
  scanDone(tally.setups ? `Found ${tally.setups} setup${tally.setups === 1 ? "" : "s"} on the last candle` : tally.fresh ? "Scanned. No new setups." : "Waiting for the next candle.", "idle",
    { setupsLastScan: tally.setups, plansToday: (await st.read()).plans.filter((p) => p.sessionDate === view.date).length });
  readDone(reads.length ? `${reads.length} reads · ${reads.map((r) => `${r.symbol} ${r.trend}`).join(" · ")}` : "No candles to read yet today.", "idle",
    { up: reads.filter((r) => r.trend === "up").length, down: reads.filter((r) => r.trend === "down").length, flat: reads.filter((r) => r.trend === "flat").length });

  // ── Risk Manager, Paper Desk, Journal, Coach, You: their status after this cycle
  const after = await st.read();
  const acct = account(after, view.date);
  const rules = after.settings.rules;
  status("risk", "idle", `${acct.tradesToday}/${rules.maxTradesPerDay} trades today · ${acct.openPositions}/${rules.maxOpenPositions} slots used · day P&L ${money(acct.realizedToday)} of −$${(acct.equity * rules.maxDailyLossPct / 100).toFixed(0)} limit`,
    { riskPerTrade: `${rules.riskPerTradePct}%`, dailyLossUsed: acct.realizedToday < 0 ? `${Math.round(-acct.realizedToday / (acct.equity * rules.maxDailyLossPct / 100) * 100)}%` : "0%", blockedToday: after.plans.filter((p) => p.sessionDate === view.date && p.status === "blocked").length });
  const working = after.plans.filter((p) => p.status === "approved");
  status("execution", after.positions.length || working.length ? "working" : "idle",
    after.positions.length || working.length ? `${after.positions.length} open position${after.positions.length === 1 ? "" : "s"}, ${working.length} order${working.length === 1 ? "" : "s"} working` : "Flat. No orders working.",
    { open: after.positions.length, working: working.length, unrealized: Math.round(acct.unrealized), equity: Math.round(acct.equity) });
  const pending = after.plans.filter((p) => p.status === "pending" && p.sessionDate === view.date);
  status("you", pending.length ? "waiting" : "idle", pending.length ? `${pending.length} plan${pending.length === 1 ? "" : "s"} waiting for your decision` : "Nothing waiting for you.",
    { waiting: pending.length, approvedToday: after.plans.filter((p) => p.sessionDate === view.date && p.decidedAt && p.status !== "rejected").length, rejectedToday: after.plans.filter((p) => p.sessionDate === view.date && p.status === "rejected").length });
  const real = after.trades.filter((t) => !t.demo);
  status("journal", "idle", `${real.length} paper trade${real.length === 1 ? "" : "s"} logged${after.trades.length > real.length ? ` (+${after.trades.length - real.length} demo history)` : ""}`,
    { trades: real.length, today: real.filter((t) => t.sessionDate === view.date).length });
  const stats = computeStats(real, rules.accountSize);
  if (tally.exits > 0) {
    const done = work("coach", "Updating your stats…");
    emit("journal", `Logged ${tally.exits} closed trade${tally.exits === 1 ? "" : "s"}. Journal now holds ${real.length}.`, { to: "coach" });
    if (real.length) emit("coach", `${stats.trades} trade${stats.trades === 1 ? "" : "s"} · win rate ${Math.round(stats.winRate * 100)}% · avg ${stats.avgR.toFixed(2)}R · net ${money(stats.netPnl)}.`, { to: "you" });
    done();
  }
  status("coach", "idle", real.length ? `${stats.trades} trade${stats.trades === 1 ? "" : "s"} · win ${Math.round(stats.winRate * 100)}% · avg ${stats.avgR.toFixed(2)}R · net ${money(stats.netPnl)}` : "No closed paper trades yet. Stats start with your first one.",
    { trades: stats.trades, winRate: `${Math.round(stats.winRate * 100)}%`, avgR: stats.avgR.toFixed(2), net: Math.round(stats.netPnl) });

  // AI explanations for brand-new plans (max 3 per refresh to keep costs tiny)
  const aiErrors: string[] = [];
  const settings = (await st.read()).settings;
  const writeDone = newPlans.length ? work("writer", `Writing ${Math.min(3, newPlans.length)} plan explanation${newPlans.length === 1 ? "" : "s"}…`) : null;
  // the AI check runs alongside: every pending plan without one (max 3 per refresh)
  const unreviewed = after.plans.filter((p) => p.status === "pending" && !p.review && p.sessionDate === view.date).sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
  const reviewing = Promise.all(unreviewed.map((p) => ensureReview(p.id, reads).catch(() => null)));
  const explained = await Promise.all(newPlans.slice(-3).map(async (p) => {
    const r = await explainPlan(settings, p, reads.find((x) => x.symbol === p.setup.symbol));
    if (r.error) { aiErrors.push(r.error); emit("writer", `AI writer failed (${r.error}). Built-in rules wrote the ${p.setup.symbol} plan instead.`, { kind: "warn", symbol: p.setup.symbol }); }
    else if (r.explanation.author !== "Built-in rules") emit("writer", `${r.explanation.author} explained ${p.setup.symbol}: "${r.explanation.why.slice(0, 140)}${r.explanation.why.length > 140 ? "…" : ""}"`, { symbol: p.setup.symbol });
    return { id: p.id, explanation: r.explanation };
  }));
  for (const rv of await reviewing) if (rv?.fallback) aiErrors.push(rv.fallback);
  if (writeDone) writeDone(`Last plan by ${explained[explained.length - 1]?.explanation.author ?? "Built-in rules"}`, aiErrors.length ? "error" : "idle");
  else status("writer", "idle", undefined);
  if (explained.some((e) => e.explanation.author !== "Built-in rules")) {
    await st.update((s) => { for (const e of explained) { const p = s.plans.find((x) => x.id === e.id); if (p) p.explanation = e.explanation; } });
  }
  cycleDone(performance.now() - t0);
  return { view, reads, aiErrors: [...new Set(aiErrors)] };
}

// ── the AI check ─────────────────────────────────────────────────────
const gr = globalThis as unknown as { __reviews?: Map<string, Promise<AIReview | null>> };

/**
 * Makes sure a pending plan has its AI check (Claude, or the built-in rules if
 * there's no key or the call fails). A "reject" vetoes the plan: it can't be
 * taken. A "confirm" doesn't approve anything: you (or Autopilot) still decide,
 * and the Risk Manager still checks every rule at that moment.
 */
export async function ensureReview(planId: string, reads?: AnalystRead[]): Promise<AIReview | null> {
  const inflight = (gr.__reviews ??= new Map());
  if (inflight.has(planId)) return inflight.get(planId)!;
  const job = (async () => {
    const s = await store().read();
    const plan = s.plans.find((p) => p.id === planId);
    if (!plan) return null;
    if (plan.review || plan.status !== "pending") return plan.review ?? null;
    const read = reads?.find((r) => r.symbol === plan.setup.symbol);
    const done = work("reviewer", `Checking ${plan.setup.symbol} ${plan.setup.side}…`);
    const { review, error } = await reviewPlan(s.settings, plan, read);
    await store().update((st) => {
      const p = st.plans.find((x) => x.id === planId);
      if (!p || p.review) return;
      p.review = review;
      if (review.verdict === "reject" && p.status === "pending") { p.status = "vetoed"; p.decidedAt = Date.now(); }
    });
    if (error) emit("reviewer", `${error} Built-in rules checked ${plan.setup.symbol} instead.`, { kind: "warn", symbol: plan.setup.symbol });
    emit("reviewer", `${review.author} ${review.verdict === "confirm" ? "confirmed" : "rejected"} ${plan.setup.symbol}: ${review.reason}`,
      { kind: review.verdict === "confirm" ? "handoff" : "warn", to: "you", symbol: plan.setup.symbol });
    done(`Last: ${plan.setup.symbol} ${review.verdict === "confirm" ? "confirmed" : "rejected"} by ${review.author}`, error ? "error" : "idle");
    return review;
  })().finally(() => inflight.delete(planId));
  inflight.set(planId, job);
  return job;
}

// ── your decisions ───────────────────────────────────────────────────
export class UserError extends Error {}
/** The Risk Manager refused at the moment of taking the plan. */
export class RiskBlock extends UserError {}

export async function decide(id: string, action: "approve" | "reject", view: MarketView, change?: { stop?: number; target?: number; shares?: number }, opts: { auto?: boolean } = {}) {
  return store().update((s) => {
    const plan = s.plans.find((p) => p.id === id);
    if (!plan) throw new UserError("That plan doesn't exist anymore. Refresh the page.");
    if (plan.status === "vetoed") throw new UserError(`${plan.review?.author ?? "The AI check"} rejected this plan: ${plan.review?.reason ?? "no reason given"}`);
    if (plan.status !== "pending") throw new UserError(`This plan is already ${plan.status}.`);
    if (plan.expiresAt <= view.now) { plan.status = "expired"; throw new UserError("Too late: this plan expired (15 minutes after it was found)."); }
    if (action === "reject") { plan.status = "rejected"; plan.decidedAt = view.now; return plan; }
    if (!plan.review) throw new UserError("The AI check on this plan is still running. Try again in a few seconds.");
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
    if (!risk.ok) throw new RiskBlock(risk.blockers[0]);
    const modified = Boolean(change && Object.values(change).some((v) => v !== undefined));
    Object.assign(plan, { setup, risk, status: "approved", decidedAt: view.now, modified, ...(opts.auto ? { auto: true } : {}) });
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
    emit("you", `Closed ${p.symbol} by hand at ${t.exit.toFixed(2)}: ${t.r}R, ${money(t.pnl)}.`, { kind: "decision", to: "execution", symbol: p.symbol });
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
