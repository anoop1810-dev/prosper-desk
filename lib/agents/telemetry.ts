/**
 * DESK TELEMETRY · how the agents report what they're doing.
 *
 * Lives in server memory (one copy per server process, like the store), so it
 * resets when you close the black window. Nothing here is saved or sent anywhere:
 * the Agent Desk page reads it through /api/desk.
 */
import { redact } from "../env";
import { ROSTER, type AgentId, type AgentState, type AgentStatus, type DeskEvent, type EventKind } from "./roster";

const MAX_EVENTS = 400;

type Desk = {
  seq: number;
  events: DeskEvent[];
  agents: Record<AgentId, AgentStatus>;
  cycle: { count: number; lastAt: number | null; lastMs: number | null; startedAt: number };
};

function fresh(): Desk {
  const agents = Object.fromEntries(ROSTER.map((a) => [a.id, {
    id: a.id, state: "idle", note: "Standing by.", runs: 0, errors: 0, lastRunAt: null, lastMs: null, avgMs: null, metrics: {},
  } satisfies AgentStatus])) as Record<AgentId, AgentStatus>;
  return { seq: 0, events: [], agents, cycle: { count: 0, lastAt: null, lastMs: null, startedAt: Date.now() } };
}

const g = globalThis as unknown as { __desk?: Desk };
export const desk = (): Desk => (g.__desk ??= fresh());
export function resetDesk() { g.__desk = fresh(); }

/**
 * Feed timestamps follow the market clock: on demo data that's the demo clock
 * (set every cycle), on live data it's real time (pass null).
 */
const gc = globalThis as unknown as { __deskClock?: number | null };
export function setDeskClock(demoNow: number | null) { gc.__deskClock = demoNow; }
const deskNow = () => gc.__deskClock ?? Date.now();

/** Post a message on the desk feed. Give `to` for a hand-off between agents. */
export function emit(from: AgentId, text: string, opts: { to?: AgentId; kind?: EventKind; symbol?: string; at?: number } = {}): DeskEvent {
  const d = desk();
  const ev: DeskEvent = { id: ++d.seq, at: opts.at ?? deskNow(), from, to: opts.to, kind: opts.kind ?? (opts.to ? "handoff" : "info"), text: redact(text), symbol: opts.symbol };
  d.events.push(ev);
  if (d.events.length > MAX_EVENTS) d.events.splice(0, d.events.length - MAX_EVENTS);
  if (ev.kind === "error") { const a = d.agents[from]; a.errors++; a.state = "error"; a.note = ev.text; }
  return ev;
}

/** Set an agent's state and the one-line note shown on its card. */
export function status(id: AgentId, state: AgentState, note?: string, metrics?: Record<string, string | number>) {
  const a = desk().agents[id];
  a.state = state;
  if (note !== undefined) a.note = redact(note);
  if (metrics) Object.assign(a.metrics, metrics);
}

/** Time one job. `const done = work("risk", "Sizing 2 setups")` … `done("Sized 2")`. */
export function work(id: AgentId, note: string) {
  const a = desk().agents[id];
  const t0 = performance.now();
  a.state = "working"; a.note = note;
  return (doneNote?: string, next: AgentState = "idle", metrics?: Record<string, string | number>) => {
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    a.runs++; a.lastRunAt = Date.now(); a.lastMs = ms;
    a.avgMs = a.avgMs === null ? ms : Math.round((a.avgMs * 0.8 + ms * 0.2) * 10) / 10;
    // an error stays visible until the agent's next successful job
    a.state = next;
    if (doneNote !== undefined) a.note = redact(doneNote);
    if (metrics) Object.assign(a.metrics, metrics);
  };
}

export function cycleDone(ms: number) {
  const c = desk().cycle;
  c.count++; c.lastAt = Date.now(); c.lastMs = Math.round(ms);
}

/** What the Agent Desk page gets. `since` = last event id it already has. */
export function deskSnapshot(since = 0) {
  const d = desk();
  return {
    cycle: d.cycle,
    agents: ROSTER.map((r) => d.agents[r.id]),
    events: d.events.filter((e) => e.id > since).slice(-150),
    lastEventId: d.seq,
  };
}
