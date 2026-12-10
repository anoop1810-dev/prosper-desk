/** Builds the one JSON object the dashboard needs. No keys in here, ever. */
import { account, isSessionOver, store, sync } from "./pipeline";
import { activeProvider, providerLabel } from "./ai";
import { env, mask } from "./env";
import { liveDataEnabled } from "./data/market";
import { unrealized } from "./engine/broker";
import { computeStats } from "./engine/backtest";
import { etClock, sessionClose, sessionOpen } from "./engine/time";

export async function buildView() {
  const { view, reads, aiErrors } = await sync();
  const s = await store().read();
  const acct = account(s, view.date);
  const plans = s.plans.filter((p) => p.sessionDate === view.date).sort((a, b) => b.createdAt - a.createdAt);
  const provider = activeProvider(s.settings);
  return {
    mode: view.mode,
    dataError: view.error ?? null,
    aiErrors,
    ai: { provider, label: providerLabel(provider) },
    keys: {
      alpaca: { saved: liveDataEnabled(), hint: mask(env("ALPACA_KEY_ID")) },
      anthropic: { saved: Boolean(env("ANTHROPIC_API_KEY")), hint: mask(env("ANTHROPIC_API_KEY")) },
      xai: { saved: Boolean(env("XAI_API_KEY")), hint: mask(env("XAI_API_KEY")) },
      models: { anthropic: env("ANTHROPIC_MODEL"), xai: env("XAI_MODEL") },
    },
    clock: { now: view.now, label: etClock(view.now), date: view.date, marketOpen: view.marketOpen, open: sessionOpen(view.date), close: sessionClose(view.date) },
    demo: { sessionOver: view.mode === "demo" && isSessionOver(s) },
    reads,
    candles: Object.fromEntries(Object.entries(view.data).map(([k, d]) => [k, { prev: d.prev.slice(-36), today: d.today }])),
    plans,
    positions: s.positions.map((p) => ({ ...p, unrealized: unrealized(p) })),
    trades: [...s.trades].sort((a, b) => b.closedAt - a.closedAt),
    reviews: [...s.reviews].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
    account: { ...acct, dailyLossLimit: acct.equity * (s.settings.rules.maxDailyLossPct / 100) },
    stats: computeStats(s.trades, s.settings.rules.accountSize),
    statsReal: computeStats(s.trades.filter((t) => !t.demo), s.settings.rules.accountSize),
    settings: s.settings,
  };
}
export type DashboardView = Awaited<ReturnType<typeof buildView>>;
