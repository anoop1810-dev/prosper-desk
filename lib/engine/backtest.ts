/**
 * BACKTESTER · replays past sessions candle by candle using the SAME strategy,
 * risk and fill code as the live app, and takes every setup the Risk Manager
 * approves (no human approval in a backtest). No look-ahead: at each candle it
 * only sees candles that have already closed.
 */
import { checkExit, closeTrade, tryFill } from "./broker";
import { checkRisk } from "./risk";
import { scan, DAILY_LIMIT } from "./strategies";
import { CANDLE_MS } from "./time";
import type { Plan, Position, Session, Settings, StrategyId, Trade } from "./types";

export type BacktestResult = {
  trades: Trade[];
  equity: { t: number; v: number }[];
  stats: Stats;
  days: number;
  symbols: string[];
};

export type Stats = {
  trades: number; wins: number; losses: number; winRate: number;
  avgR: number; totalR: number; profitFactor: number | null;
  netPnl: number; maxDrawdownPct: number; expectancy: number;
};

export function computeStats(trades: Trade[], start: number): Stats {
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const gw = wins.reduce((s, t) => s + t.pnl, 0);
  const gl = -losses.reduce((s, t) => s + t.pnl, 0);
  const net = gw - gl;
  let eq = start, peak = start, dd = 0;
  for (const t of [...trades].sort((a, b) => a.closedAt - b.closedAt)) {
    eq += t.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, (peak - eq) / peak);
  }
  const n = trades.length;
  return {
    trades: n, wins: wins.length, losses: losses.length,
    winRate: n ? wins.length / n : 0,
    avgR: n ? trades.reduce((s, t) => s + t.r, 0) / n : 0,
    totalR: trades.reduce((s, t) => s + t.r, 0),
    profitFactor: gl > 0 ? gw / gl : n && gw > 0 ? null : 0,
    netPnl: Math.round(net * 100) / 100,
    maxDrawdownPct: dd * 100,
    expectancy: n ? net / n : 0,
  };
}

/** `days[k][symbol]` = that symbol's session on day k (oldest day first). */
export function runBacktest(days: Record<string, Session>[], settings: Settings, only?: StrategyId): BacktestResult {
  const rules = settings.rules;
  const enabled = only ? ({ orb: false, pullback: false, vwap: false, [only]: true } as Record<StrategyId, boolean>) : settings.strategies;
  const trades: Trade[] = [];
  let equity = rules.accountSize;
  const curve = [{ t: 0, v: equity }];
  const slip = rules.slippagePerShare;
  const symbols = Object.keys(days[days.length - 1] ?? {});

  for (let d = 1; d < days.length; d++) {
    const day = days[d], prevDay = days[d - 1];
    const syms = Object.keys(day).filter((s) => prevDay[s]);
    if (!syms.length) continue;
    const date = day[syms[0]].date;
    const len = Math.min(...syms.map((s) => day[s].candles.length));
    let orders: Plan[] = [];
    let positions: Position[] = [];
    let realizedToday = 0, tradesToday = 0;
    const used: Record<string, number> = {};

    for (let i = 0; i < len; i++) {
      for (const sym of syms) {
        const c = day[sym].candles[i];
        // 1. exits first (protect money before looking for more)
        for (const p of positions.filter((x) => x.symbol === sym)) {
          const ex = checkExit(p, c, slip);
          if (ex) {
            const tr = closeTrade(p, ex.price, c.t + CANDLE_MS, ex.reason);
            trades.push(tr); equity += tr.pnl; realizedToday += tr.pnl;
            curve.push({ t: tr.closedAt, v: Math.round(equity * 100) / 100 });
            positions = positions.filter((x) => x.id !== p.id);
          }
        }
        // 2. working entry orders
        for (const o of orders.filter((x) => x.setup.symbol === sym)) {
          if (c.t >= o.expiresAt) { orders = orders.filter((x) => x !== o); continue; }
          const f = tryFill(o, c, slip);
          if (!f) continue;
          orders = orders.filter((x) => x !== o);
          tradesToday++;
          const p: Position = { id: o.id, planId: o.id, symbol: sym, strategy: o.setup.strategy, side: o.setup.side, shares: o.risk.shares, entry: f.price, stop: o.setup.stop, target: o.setup.target, timeStop: o.setup.timeStop, openedAt: c.t, lastPrice: c.c, sessionDate: date };
          const ex = checkExit(p, c, slip, true);
          if (ex) {
            const tr = closeTrade(p, ex.price, c.t + CANDLE_MS, ex.reason);
            trades.push(tr); equity += tr.pnl; realizedToday += tr.pnl;
            curve.push({ t: tr.closedAt, v: Math.round(equity * 100) / 100 });
          } else positions.push(p);
        }
        // 3. new setups on this closed candle
        const found = scan({ symbol: sym, date, prev: prevDay[sym].candles, today: day[sym].candles.slice(0, i + 1), i, allowShorts: settings.allowShorts }, enabled);
        for (const s of found) {
          const key = sym + s.strategy;
          if ((used[key] ?? 0) >= DAILY_LIMIT[s.strategy]) continue;
          if (orders.some((o) => o.setup.symbol === sym)) continue;
          const reserved = positions.reduce((a, p) => a + p.entry * p.shares, 0);
          const risk = checkRisk(s, rules, { equity, buyingPower: equity - reserved, realizedToday, tradesToday, openPositions: positions.length + orders.length, openSymbols: positions.map((p) => p.symbol) });
          if (!risk.ok) continue;
          used[key] = (used[key] ?? 0) + 1;
          orders.push({ id: `bt-${date}-${sym}-${i}-${s.strategy}`, createdAt: s.foundAt, sessionDate: date, setup: s, risk, explanation: { why: "", invalidation: "", plainRisk: "", author: "backtest" }, status: "approved", expiresAt: s.foundAt + 3 * CANDLE_MS });
        }
      }
    }
  }
  return { trades, equity: curve, stats: computeStats(trades, rules.accountSize), days: Math.max(0, days.length - 1), symbols };
}
