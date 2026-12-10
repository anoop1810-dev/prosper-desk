/**
 * The AI check + Autopilot. A fake Claude (stubbed fetch) and an in-memory
 * store: no network, no real files.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { parseVerdict, reviewPlan, rulesVerdict } from "@/lib/ai";
import { decide, ensureReview, RiskBlock, UserError } from "@/lib/pipeline";
import { autopilot } from "@/lib/autopilot";
import { resetDesk } from "@/lib/agents/telemetry";
import { DEFAULT_SETTINGS, type Plan, type Setup } from "@/lib/engine/types";
import type { MarketView } from "@/lib/data/market";
import type { State, Store } from "@/lib/store/types";

delete process.env.ALPACA_KEY_ID;
delete process.env.ALPACA_SECRET_KEY;
delete process.env.XAI_API_KEY;

const NOW = Date.UTC(2026, 11, 10, 15, 0); // 10:00 AM ET, market open
const setup = (o: Partial<Setup> = {}): Setup => ({ symbol: "SPY", strategy: "orb", side: "long", trigger: 50, stop: 49, target: 52, timeStop: NOW + 3600e3, foundAt: NOW, reasons: ["first close above the range"], ...o });
let n = 0;
const plan = (o: Partial<Plan> = {}, s: Partial<Setup> = {}): Plan => ({
  id: `plan-${++n}`, createdAt: NOW, sessionDate: "2026-12-10", setup: setup(s),
  risk: { ok: true, shares: 245, riskDollars: 249.9, positionCost: 12250, rr: 2, blockers: [], notes: [] },
  explanation: { why: "", invalidation: "", plainRisk: "", author: "Built-in rules" }, status: "pending", expiresAt: NOW + 900_000, ...o,
});
const view = (o: Partial<MarketView> = {}): MarketView => ({ mode: "demo", now: NOW, date: "2026-12-10", marketOpen: true, data: {}, ...o });

class MemStore implements Store {
  constructor(public s: State) {}
  async read() { return structuredClone(this.s); }
  async update<T>(fn: (s: State) => T | Promise<T>) { return fn(this.s); }
  async reset(next: State) { this.s = next; }
}
let mem: MemStore;
function useState(plans: Plan[], settings: Partial<State["settings"]> = {}) {
  mem = new MemStore({ version: 1, settings: { ...structuredClone(DEFAULT_SETTINGS), ...settings }, plans, positions: [], trades: [], reviews: [], processed: {}, demo: { date: "2026-12-10", salt: 1, clock: NOW }, createdAt: 0 });
  (globalThis as unknown as { __dtStore?: Store }).__dtStore = mem;
}

/** Fake Claude: answers with `reply`, or an HTTP error status. */
function fakeClaude(reply: string | number) {
  const calls: { url: string; body: { system: string; messages: { content: string }[] } }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    if (typeof reply === "number") return new Response(JSON.stringify({ error: "x" }), { status: reply });
    return new Response(JSON.stringify({ content: [{ type: "text", text: reply }] }), { status: 200 });
  });
  return calls;
}

beforeEach(() => { resetDesk(); process.env.ANTHROPIC_API_KEY = "sk-ant-test-key-123456789"; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.ANTHROPIC_API_KEY; });

describe("AI check", () => {
  test("reads a clear confirm or reject, keeps one line, refuses anything else", () => {
    expect(parseVerdict('{"verdict":"confirm","reason":"Trend up, 1.8x volume, stop 1.2 ATR away."}')).toEqual({ verdict: "confirm", reason: "Trend up, 1.8x volume, stop 1.2 ATR away." });
    expect(parseVerdict('Sure! {"verdict":"REJECT","reason":"Long against a down trend.\\nMore text"}')).toEqual({ verdict: "reject", reason: "Long against a down trend." });
    expect(parseVerdict('{"verdict":"maybe","reason":"x"}')).toBeNull();
    expect(parseVerdict('{"verdict":"confirm"}')).toBeNull();
    expect(parseVerdict("no json here")).toBeNull();
  });

  test("Claude confirms: its one-line reason is kept, no numbers are sent back or changed", async () => {
    const calls = fakeClaude('{"verdict":"confirm","reason":"With the trend, volume 1.8x."}');
    const p = plan();
    const { review, error } = await reviewPlan(DEFAULT_SETTINGS, p);
    expect(error).toBeUndefined();
    expect(review).toMatchObject({ verdict: "confirm", reason: "With the trend, volume 1.8x.", author: "Claude" });
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].body.system).toMatch(/cannot change any number/);
    expect(calls[0].body.messages[0].content).toMatch(/Size 245 shares/);
  });

  test("no key, bad key, or a garbled answer → built-in rules confirm, with the reason why", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect((await reviewPlan(DEFAULT_SETTINGS, plan())).review).toMatchObject({ verdict: "confirm", author: "Built-in rules" });
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-key-123456789";
    fakeClaude(401);
    const bad = await reviewPlan(DEFAULT_SETTINGS, plan());
    expect(bad.review).toMatchObject({ verdict: "confirm", author: "Built-in rules" });
    expect(bad.review.fallback).toMatch(/rejected the API key/);
    fakeClaude("I think it looks fine");
    expect((await reviewPlan(DEFAULT_SETTINGS, plan())).review.fallback).toMatch(/clear confirm or reject/);
    expect(rulesVerdict(plan()).reason).toMatch(/Passed every opening range breakout rule/);
  });

  test("a Claude reject vetoes the plan: it can't be approved, by you or anyone", async () => {
    fakeClaude('{"verdict":"reject","reason":"Long against a falling EMA50."}');
    const p = plan();
    useState([p]);
    await ensureReview(p.id);
    expect(mem.s.plans[0]).toMatchObject({ status: "vetoed", review: { verdict: "reject" } });
    await expect(decide(p.id, "approve", view())).rejects.toThrow(/Claude rejected this plan: Long against a falling EMA50/);
  });

  test("a plan can't be taken before its AI check answers", async () => {
    const p = plan();
    useState([p]);
    await expect(decide(p.id, "approve", view())).rejects.toThrow(/still running/);
  });

  test("Claude's confirm never overrides the Risk Manager", async () => {
    fakeClaude('{"verdict":"confirm","reason":"Looks fine."}');
    const p = plan();
    useState([p]);
    mem.s.trades = [{ ...structuredClone(p.setup), id: "t", planId: "x", symbol: "QQQ", strategy: "orb", side: "long", shares: 1, entry: 1, stop: 0.5, target: 2, timeStop: 0, openedAt: 0, sessionDate: "2026-12-10", exit: 0, closedAt: 0, reason: "stop", pnl: -600, r: -1 }];
    await ensureReview(p.id);
    await expect(decide(p.id, "approve", view())).rejects.toBeInstanceOf(RiskBlock); // daily loss limit (−$500) is hit
  });

  test("two refreshes at once ask Claude only once per plan", async () => {
    const calls = fakeClaude('{"verdict":"confirm","reason":"OK."}');
    const p = plan();
    useState([p]);
    await Promise.all([ensureReview(p.id), ensureReview(p.id), ensureReview(p.id)]);
    expect(calls).toHaveLength(1);
  });
});

describe("Autopilot", () => {
  test("off by default: nothing is taken", async () => {
    fakeClaude('{"verdict":"confirm","reason":"OK."}');
    useState([plan()]);
    await autopilot({ view: view(), reads: [] });
    expect(mem.s.plans[0].status).toBe("pending");
  });

  test("on: takes a confirmed plan, marked as Autopilot, and carries the reason", async () => {
    fakeClaude('{"verdict":"confirm","reason":"With the trend."}');
    useState([plan()], { autopilot: true });
    await autopilot({ view: view(), reads: [] });
    expect(mem.s.plans[0]).toMatchObject({ status: "approved", auto: true, review: { verdict: "confirm", reason: "With the trend." } });
  });

  test("on: never takes a rejected plan", async () => {
    fakeClaude('{"verdict":"reject","reason":"Chasing, 3 ATR above VWAP."}');
    useState([plan()], { autopilot: true });
    await autopilot({ view: view(), reads: [] });
    expect(mem.s.plans[0].status).toBe("vetoed");
  });

  test("on: the Risk Manager still decides at the moment of taking (and it's recorded once)", async () => {
    fakeClaude('{"verdict":"confirm","reason":"OK."}');
    useState([plan({}, { symbol: "SPY" }), plan({}, { symbol: "QQQ" }), plan({}, { symbol: "AAPL" })], { autopilot: true });
    await autopilot({ view: view(), reads: [] });
    // max 2 open positions: the third is blocked by the rules, not taken
    expect(mem.s.plans.map((p) => p.status)).toEqual(["approved", "approved", "blocked"]);
    expect(mem.s.plans[2].risk.blockers[0]).toMatch(/Max 2 open positions/);
  });

  test("on: does nothing when the market is closed or live data is failing", async () => {
    fakeClaude('{"verdict":"confirm","reason":"OK."}');
    useState([plan()], { autopilot: true });
    await autopilot({ view: view({ marketOpen: false }), reads: [] });
    await autopilot({ view: view({ error: "Alpaca rejected your keys." }), reads: [] });
    expect(mem.s.plans[0].status).toBe("pending");
  });

  test("two cycles at once can't take the same plan twice", async () => {
    fakeClaude('{"verdict":"confirm","reason":"OK."}');
    useState([plan()], { autopilot: true });
    await Promise.all([autopilot({ view: view(), reads: [] }), autopilot({ view: view(), reads: [] })]);
    expect(mem.s.plans[0].status).toBe("approved");
  });

  test("decide still throws plain UserErrors for non-risk problems", async () => {
    useState([plan({ status: "expired" })]);
    await expect(decide(mem.s.plans[0].id, "approve", view())).rejects.toBeInstanceOf(UserError);
  });
});
