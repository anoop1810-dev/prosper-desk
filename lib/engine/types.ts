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

export type PlanStatus = "pending" | "approved" | "rejected" | "filled" | "expired" | "blocked" | "vetoed";

/**
 * The AI second opinion on a plan (Claude, or the built-in rules as fallback).
 * It can only say no. It never changes sizes or prices, and it never overrides
 * the Risk Manager: a plan still has to pass every risk rule to be taken.
 */
export type AIReview = {
  verdict: "confirm" | "reject";
  reason: string; // one line, plain English
  author: string; // "Claude" | "Grok" | "Built-in rules"
  at: number;
  fallback?: string; // why the built-in rules answered instead of the AI
};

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
  broker?: BrokerLink; // set when the plan was mirrored to your Alpaca PAPER account
  review?: AIReview; // the AI check, done before the plan can be taken
  auto?: boolean; // approved by Autopilot, not by you
};

/**
 * The plan's twin order on your Alpaca PAPER account (optional).
 * The internal paper trade is still the source of truth for the journal.
 */
export type BrokerLink = {
  via: "stop-bracket" | "market-on-trigger"; // how the entry was sent
  status: string; // Alpaca's order status, or "waiting for trigger" / "error"
  clientOrderId: string;
  orderId?: string;
  filledQty?: number;
  filledAvg?: number;
  exit?: { status: string; price?: number; reason?: "stop" | "target" | "flattened" };
  closed?: boolean; // the Alpaca side is finished (exited, cancelled or never filled)
  error?: string;
  sentAt?: number;
  updatedAt: number;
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
  review?: AIReview; // copied from the plan, so the Journal can show it
  auto?: boolean;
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
  alpacaPaper: boolean; // mirror approved plans to your Alpaca PAPER account
  autopilot: boolean; // take plans that pass the Risk Manager AND the AI check, without asking you (paper only)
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
  alpacaPaper: false, // off until you turn it on in Settings or on the Agent Desk
  autopilot: false, // off until you turn it on. Paper only, always.
};
