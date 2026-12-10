/**
 * THE DESK ROSTER · the 10 layers of the app, as a team of agents.
 *
 * Each agent is a piece of plain code that already existed in the pipeline.
 * This file only gives them names, jobs and a place on the Agent Desk map.
 * Safe to import in the browser: no server code in here.
 */
export type AgentId =
  | "data" | "analyst" | "strategy" | "risk" | "writer" | "reviewer"
  | "you" | "execution" | "alpaca" | "journal" | "coach";

export type AgentState = "idle" | "working" | "waiting" | "error" | "off";

export type AgentDef = {
  id: AgentId;
  name: string;
  role: string; // one line, what it does
  layer: number; // the course's layer number
  code: string; // where it lives
  human?: boolean; // the one seat that's never automated
};

export const ROSTER: AgentDef[] = [
  { id: "data", layer: 1, name: "Data Scout", role: "Pulls 5-minute candles for the watchlist and throws out bad ones.", code: "lib/data/market.ts" },
  { id: "analyst", layer: 2, name: "Market Analyst", role: "Reads trend, VWAP, EMAs, ATR and volume for each ticker.", code: "lib/engine/analyst.ts" },
  { id: "strategy", layer: 3, name: "Setup Hunter", role: "Scans for opening range breakouts, pullbacks and VWAP reclaims.", code: "lib/engine/strategies.ts" },
  { id: "risk", layer: 4, name: "Risk Manager", role: "Sizes every trade from your rules and blocks anything that breaks them. Plain code, never AI.", code: "lib/engine/risk.ts" },
  { id: "writer", layer: 5, name: "Plan Writer", role: "Writes the why, the invalidation and the risk in plain English (Claude, Grok or built-in rules).", code: "lib/ai/index.ts" },
  { id: "reviewer", layer: 5, name: "AI Check", role: "Claude reads each plan and confirms or rejects it in one line. It can only say no: it never sizes, prices or overrides the Risk Manager. Built-in rules answer if Claude is unavailable.", code: "lib/ai/index.ts" },
  { id: "you", layer: 6, name: "You · Head Trader", role: "Approves, modifies or rejects plans. With Autopilot on, plans that pass the Risk Manager and the AI check are taken without asking.", code: "app/page.tsx", human: true },
  { id: "execution", layer: 7, name: "Paper Desk", role: "Works approved orders and manages stops, targets and time stops on the internal paper account.", code: "lib/engine/broker.ts" },
  { id: "alpaca", layer: 7, name: "Alpaca Bridge", role: "Mirrors approved plans to your Alpaca PAPER account as bracket orders. Paper only.", code: "lib/broker/alpaca-paper.ts" },
  { id: "journal", layer: 8, name: "Journal Keeper", role: "Records every closed trade with its R and exit reason.", code: "lib/store/json-store.ts" },
  { id: "coach", layer: 10, name: "Performance Coach", role: "Tracks your stats and writes the review with one thing to change.", code: "lib/engine/backtest.ts" },
];

export const AGENT = Object.fromEntries(ROSTER.map((a) => [a.id, a])) as Record<AgentId, AgentDef>;

/** Who hands work to whom. Drawn as the lines on the desk map. */
export const LINKS: [AgentId, AgentId][] = [
  ["data", "analyst"], ["analyst", "strategy"], ["strategy", "risk"], ["risk", "writer"], ["writer", "reviewer"], ["reviewer", "you"],
  ["reviewer", "execution"], ["you", "execution"], ["you", "alpaca"], ["execution", "alpaca"], ["execution", "journal"], ["alpaca", "journal"],
  ["journal", "coach"], ["coach", "you"],
];

export type EventKind = "info" | "handoff" | "decision" | "fill" | "exit" | "warn" | "error";

/** One message on the desk feed. `to` set = a hand-off drawn as a moving dot. */
export type DeskEvent = { id: number; at: number; from: AgentId; to?: AgentId; kind: EventKind; text: string; symbol?: string };

export type AgentStatus = {
  id: AgentId;
  state: AgentState;
  note: string; // what it's doing / did last, plain English
  runs: number;
  errors: number;
  lastRunAt: number | null;
  lastMs: number | null; // how long its last job took
  avgMs: number | null;
  metrics: Record<string, string | number>;
};
