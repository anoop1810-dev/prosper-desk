/**
 * Core types for the whole app. Read this file first.
 * Everything is a plain object so it saves to JSON and passes over the API.
 */

/** One 5-minute candle. `t` = unix ms at the START of the candle. */
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

/** One regular trading session (9:30–16:00 ET) for one ticker. */
export type Session = { symbol: string; date: string; candles: Candle[] };

export type Side = "long" | "short";
export type StrategyId = "orb" | "pullback" | "vwap";

export const STRATEGY_NAMES: Record<StrategyId, string> = {
  orb: "Opening range breakout",
  pullback: "Trend pullback",
  vwap: "VWAP reclaim",
};

/** What the Market Analyst says about one ticker right now. */
export type AnalystRead = {
  symbol: string;
  price: number;
  changePct: number; // vs session open
  trend: "up" | "down" | "flat";
  vwap: number;
  ema20: number;
  ema50: number;
  atr: number; // 5-min ATR(14)
  relVolume: number; // current candle volume ÷ 20-candle average
  openingRange?: { high: number; low: number; pctOfPrice: number };
  summary: string; // one short line, plain English
};

/** A valid setup the Strategy Engine found. Prices only, no sizing yet. */
export type Setup = {
  symbol: string;
  strategy: StrategyId;
  side: Side;
  trigger: number; // entry price (stop order)
  stop: number;
  target: number;
  timeStop: number; // unix ms, close the trade if still open
  foundAt: number; // unix ms of the candle that created it
  reasons: string[]; // each rule that passed, plain English
};

/** Risk Manager output for a setup. */
export type RiskCheck = {
  ok: boolean;
  shares: number;
  riskDollars: number; // what you lose if the stop hits (incl. slippage)
  positionCost: number;
  rr: number; // reward ÷ risk
  blockers: string[]; // why it can't be taken (empty when ok)
  notes: string[];
};

export type PlanStatus = "pending" | "approved" | "rejected" | "filled" | "expired" | "blocked";

/** The Trade Plan: setup + risk + explanation. The thing YOU approve. */
export type Plan = {
  id: string;
  createdAt: number;
  sessionDate: string;
  setup: Setup;
  risk: RiskCheck;
  explanation: { why: string; invalidation: string; plainRisk: string; author: string };
  status: PlanStatus;
  decidedAt?: number;
  expiresAt: number; // order cancels if not triggered by then
  modified?: boolean;
};

export type ExitReason = "stop" | "target" | "time stop" | "end of day" | "manual";

export type Position = {
  id: string;
  planId: string;
  symbol: string;
  strategy: StrategyId;
  side: Side;
  shares: number;
  entry: number;
  stop: number;
  target: number;
  timeStop: number;
  openedAt: number;
  lastPrice: number;
  sessionDate: string;
};

export type Trade = Omit<Position, "lastPrice"> & {
  exit: number;
  closedAt: number;
  reason: ExitReason;
  pnl: number;
  r: number;
  note?: string;
  demo?: boolean; // true for seeded demo history
};

export type RiskRules = {
  accountSize: number;
  riskPerTradePct: number; // 1 = 1%
  maxDailyLossPct: number;
  maxTradesPerDay: number;
  maxOpenPositions: number;
  maxPositionPct: number; // max % of equity in one position (no leverage)
  slippagePerShare: number; // dollars, each side
};

export type Settings = {
  rules: RiskRules;
  watchlist: string[];
  strategies: Record<StrategyId, boolean>;
  allowShorts: boolean;
  aiProvider: "auto" | "anthropic" | "xai" | "none";
};

export const DEFAULT_SETTINGS: Settings = {
  rules: {
    accountSize: 25000, // US pattern-day-trader minimum, realistic for day trading
    riskPerTradePct: 1,
    maxDailyLossPct: 2,
    maxTradesPerDay: 3,
    maxOpenPositions: 2,
    maxPositionPct: 50,
    slippagePerShare: 0.01,
  },
  watchlist: ["SPY", "QQQ", "AAPL", "MSFT", "NVDA"],
  strategies: { orb: true, pullback: true, vwap: true },
  allowShorts: true,
  aiProvider: "auto",
};
