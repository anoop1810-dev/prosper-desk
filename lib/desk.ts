import { account, isSessionOver, store } from "./pipeline";
import { runCycle } from "./autopilot";
import { aiLabel } from "./view";
import { syncBroker } from "./broker/bridge";
import { deskSnapshot } from "./agents/telemetry";
import { activeProvider, providerLabel } from "./ai";
import { etClock } from "./engine/time";
import type { MarketView } from "./data/market";

const LIVE_EVERY_MS = 15_000; // live data: one agent cycle every 15 s at most (Alpaca's free feed is 5-min candles)
const g = globalThis as unknown as { __deskSync?: { at: number; view: MarketView | null; running: Promise<unknown> | null } };

/**
 * The Agent Desk feed. Each call runs one agent cycle (throttled on live data),
 * keeps the Alpaca bridge in step, then returns what every agent is doing.
 * `since` = the last event id the page already has.
 */
export async function buildDesk(since = 0) {
  const c = (g.__deskSync ??= { at: 0, view: null, running: null });
  const mode = c.view?.mode;
  if (!c.running && (!c.view || mode === "demo" || Date.now() - c.at > LIVE_EVERY_MS)) {
    c.running = runCycle().then((r) => { c.view = r.view; c.at = Date.now(); }).finally(() => { c.running = null; });
  }
  if (c.running) await c.running;
  const view = c.view!;
  const broker = await syncBroker();
  const s = await store().read();
  const acct = account(s, view.date);
  const today = s.plans.filter((p) => p.sessionDate === view.date).sort((a, b) => b.createdAt - a.createdAt);
  const provider = activeProvider(s.settings);
  return {
    ...deskSnapshot(since),
    mode: view.mode,
    dataError: view.error ?? null,
    ai: aiLabel(provider).label,
    autopilot: s.settings.autopilot,
    clock: { now: view.now, label: etClock(view.now), date: view.date, marketOpen: view.marketOpen, nextCycleAt: view.mode === "live" ? c.at + LIVE_EVERY_MS : null },
    demoOver: view.mode === "demo" && isSessionOver(s),
    plans: today.slice(0, 12).map((p) => ({
      id: p.id, symbol: p.setup.symbol, strategy: p.setup.strategy, side: p.setup.side, status: p.status, trigger: p.setup.trigger,
      stop: p.setup.stop, target: p.setup.target, shares: p.risk.shares, riskDollars: p.risk.riskDollars, rr: p.risk.rr, expiresAt: p.expiresAt,
      why: p.explanation.why, author: p.explanation.author, blocker: p.risk.blockers[0] ?? null,
      broker: p.broker ? { status: p.broker.status, via: p.broker.via, error: p.broker.error ?? null, filledAvg: p.broker.filledAvg ?? null, exit: p.broker.exit ?? null } : null,
    })),
    positions: s.positions.map((p) => ({ id: p.id, symbol: p.symbol, side: p.side, shares: p.shares, entry: p.entry, lastPrice: p.lastPrice, stop: p.stop, target: p.target })),
    account: { equity: acct.equity, realizedToday: acct.realizedToday, unrealized: acct.unrealized, tradesToday: acct.tradesToday, maxTrades: s.settings.rules.maxTradesPerDay, dailyLossLimit: acct.equity * (s.settings.rules.maxDailyLossPct / 100) },
    broker,
  };
}
export type DeskView = Awaited<ReturnType<typeof buildDesk>>;
