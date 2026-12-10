/**
 * The Alpaca Bridge, tested against a fake Alpaca. No network, no real files:
 * an in-memory store stands in for data/store.json.
 */
import { beforeEach, describe, expect, test } from "vitest";
import { bracketOrder, clientOrderId, tick } from "@/lib/engine/bracket";
import { __setFetch, ALPACA_PAPER_URL } from "@/lib/broker/alpaca-paper";
import { flattenAll, onApproved, syncBroker } from "@/lib/broker/bridge";
import { deskSnapshot, resetDesk } from "@/lib/agents/telemetry";
import { DEFAULT_SETTINGS, type Plan, type Setup, type Trade } from "@/lib/engine/types";
import type { State, Store } from "@/lib/store/types";

process.env.ALPACA_KEY_ID = "PKTESTKEY123456";
process.env.ALPACA_SECRET_KEY = "secretsecretsecret";

const setup = (o: Partial<Setup> = {}): Setup => ({ symbol: "SPY", strategy: "orb", side: "long", trigger: 500.004, stop: 498.5, target: 503, timeStop: 0, foundAt: 0, reasons: [], ...o });
const plan = (o: Partial<Plan> = {}, s: Partial<Setup> = {}): Plan => ({
  id: "11111111-2222-3333-4444-555555555555", createdAt: 0, sessionDate: "2026-12-10", setup: setup(s),
  risk: { ok: true, shares: 160, riskDollars: 243, positionCost: 80000, rr: 2, blockers: [], notes: [] },
  explanation: { why: "", invalidation: "", plainRisk: "", author: "Built-in rules" }, status: "approved", expiresAt: Date.now() + 900_000, ...o,
});

// ── in-memory store ──────────────────────────────────────────────────
class MemStore implements Store {
  constructor(public s: State) {}
  async read() { return structuredClone(this.s); }
  async update<T>(fn: (s: State) => T | Promise<T>) { const out = await fn(this.s); return out; }
  async reset(next: State) { this.s = next; }
}
function state(plans: Plan[], extra: Partial<State> = {}): State {
  return { version: 1, settings: { ...structuredClone(DEFAULT_SETTINGS), alpacaPaper: true }, plans, positions: [], trades: [], reviews: [], processed: {}, demo: { date: "2026-12-10", salt: 1, clock: 0 }, createdAt: 0, ...extra };
}
let mem: MemStore;
const useState = (s: State) => { mem = new MemStore(s); (globalThis as unknown as { __dtStore?: Store }).__dtStore = mem; };

// ── fake Alpaca ──────────────────────────────────────────────────────
type Call = { method: string; url: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let routes: [string, RegExp, (c: Call) => [number, unknown]][] = [];
const on = (method: string, path: RegExp, fn: (c: Call) => [number, unknown]) => routes.unshift([method, path, fn]);
const acct = { account_number: "PA3TEST", status: "ACTIVE", equity: "100000", last_equity: "99500", cash: "100000", buying_power: "200000" };

beforeEach(() => {
  calls = []; routes = [];
  resetDesk();
  (globalThis as unknown as { __bridge?: unknown }).__bridge = undefined;
  on("GET", /^\/v2\/account$/, () => [200, acct]);
  on("GET", /^\/v2\/positions$/, () => [200, []]);
  on("GET", /^\/v2\/orders\?/, () => [200, []]);
  __setFetch((async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const c: Call = { method: init?.method ?? "GET", url: url.toString(), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    const hit = routes.find(([m, re]) => m === c.method && re.test(url.pathname + url.search));
    const [status, body] = hit ? hit[2](c) : [404, { message: "not found" }];
    return new Response(body === null ? null : JSON.stringify(body), { status });
  }) as typeof fetch);
});

const order = (o: Record<string, unknown> = {}) => ({
  id: "ord-1", client_order_id: clientOrderId("11111111-2222-3333-4444-555555555555", "stop"), symbol: "SPY", side: "buy", type: "stop", order_class: "bracket",
  status: "accepted", qty: "160", filled_qty: "0", filled_avg_price: null, stop_price: "500.00", limit_price: null, submitted_at: new Date().toISOString(), filled_at: null,
  legs: [{ id: "leg-tp", type: "limit", status: "held", filled_qty: "0", filled_avg_price: null }, { id: "leg-sl", type: "stop", status: "held", filled_qty: "0", filled_avg_price: null }], ...o,
});

describe("bracket order builder", () => {
  test("uses the plan's exact size and prices, rounded to Alpaca's tick", () => {
    const o = bracketOrder(plan(), "stop");
    expect(o).toMatchObject({ symbol: "SPY", qty: "160", side: "buy", type: "stop", stop_price: "500.00", time_in_force: "day", order_class: "bracket", take_profit: { limit_price: "503.00" }, stop_loss: { stop_price: "498.50" } });
    expect(o.client_order_id).toBe("prosper-11111111-2222-3333-4444-555555555555");
    expect(tick(0.51234)).toBe("0.5123");
  });
  test("shorts sell, and a market entry has no stop price", () => {
    const o = bracketOrder(plan({}, { side: "short", trigger: 100, stop: 101, target: 98 }), "market", 99.9);
    expect(o).toMatchObject({ side: "sell", type: "market" });
    expect(o.stop_price).toBeUndefined();
  });
  test("refuses anything that isn't an approved, sane plan", () => {
    expect(() => bracketOrder(plan({ status: "pending" }), "stop")).toThrow(/approved/);
    expect(() => bracketOrder(plan({ risk: { ...plan().risk, shares: 0 } }), "stop")).toThrow(/no shares/);
    expect(() => bracketOrder(plan({}, { stop: 501 }), "stop")).toThrow(/wrong side/);
    expect(() => bracketOrder(plan(), "market", 503.5)).toThrow(/past the stop or target/);
  });
});

describe("alpaca bridge", () => {
  test("every request goes to the paper address and nowhere else", async () => {
    useState(state([plan()]));
    on("POST", /^\/v2\/orders$/, () => [200, order()]);
    await onApproved(plan().id, "live");
    await syncBroker(true);
    expect(calls.length).toBeGreaterThan(2);
    for (const c of calls) expect(new URL(c.url).origin).toBe(ALPACA_PAPER_URL);
    expect(ALPACA_PAPER_URL).toBe("https://paper-api.alpaca.markets");
  });

  test("approve → bracket sent and linked to the plan", async () => {
    useState(state([plan()]));
    on("POST", /^\/v2\/orders$/, () => [200, order()]);
    const link = await onApproved(plan().id, "live");
    expect(link).toMatchObject({ via: "stop-bracket", orderId: "ord-1", status: "accepted" });
    expect(calls[0].body).toMatchObject({ type: "stop", stop_price: "500.00", qty: "160" });
    expect(mem.s.plans[0].broker?.orderId).toBe("ord-1");
    expect(deskSnapshot().events.some((e) => e.from === "alpaca" && /Bracket sent/.test(e.text))).toBe(true);
  });

  test("nothing is sent when the setting is off or demo prices are showing", async () => {
    useState({ ...state([plan()]), settings: { ...DEFAULT_SETTINGS, alpacaPaper: false } });
    expect(await onApproved(plan().id, "live")).toBeNull();
    useState(state([plan()]));
    expect(await onApproved(plan().id, "demo")).toBeNull();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  test("a retry never sends twice: duplicate client id returns the existing order", async () => {
    useState(state([plan()]));
    on("POST", /^\/v2\/orders$/, () => [422, { message: "client_order_id must be unique" }]);
    on("GET", /^\/v2\/orders:by_client_order_id/, () => [200, order({ id: "ord-existing" })]);
    expect((await onApproved(plan().id, "live"))?.orderId).toBe("ord-existing");
  });

  test("Alpaca won't take a stop entry → waits, then sends a market bracket when the desk fills", async () => {
    useState(state([plan()]));
    on("POST", /^\/v2\/orders$/, (c) => (c.body?.type === "stop" ? [422, { message: "bracket orders must be market or limit" }] : [200, order({ id: "ord-m", type: "market" })]));
    expect(await onApproved(plan().id, "live")).toMatchObject({ via: "market-on-trigger", status: "waiting for trigger" });
    // the paper desk sees the trigger hit
    mem.s.plans[0].status = "filled";
    mem.s.positions = [{ id: "pos", planId: plan().id, symbol: "SPY", strategy: "orb", side: "long", shares: 160, entry: 500.01, stop: 498.5, target: 503, timeStop: 0, openedAt: 0, lastPrice: 500.2, sessionDate: "2026-12-10" }];
    await syncBroker(true);
    expect(calls.filter((c) => c.method === "POST").map((c) => c.body?.type)).toEqual(["stop", "market"]);
    expect(mem.s.plans[0].broker).toMatchObject({ orderId: "ord-m" });
  });

  test("plan expires unfilled → Alpaca entry cancelled", async () => {
    useState(state([plan({ status: "expired", broker: { via: "stop-bracket", status: "accepted", clientOrderId: "x", orderId: "ord-1", updatedAt: 0 } })]));
    on("GET", /^\/v2\/orders\?/, () => [200, [order()]]);
    on("DELETE", /^\/v2\/orders\/ord-1$/, () => [204, null]);
    await syncBroker(true);
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/v2/orders/ord-1"))).toBe(true);
    expect(mem.s.plans[0].broker).toMatchObject({ status: "canceled", closed: true });
  });

  test("paper desk exits on a time stop → legs cancelled and the exact shares closed on Alpaca", async () => {
    const trade = { planId: plan().id, symbol: "SPY", reason: "time stop" } as Trade;
    useState(state([plan({ status: "filled", broker: { via: "stop-bracket", status: "filled", clientOrderId: "x", orderId: "ord-1", updatedAt: 0 } })], { trades: [trade] }));
    on("GET", /^\/v2\/orders\?/, () => [200, [order({ status: "filled", filled_qty: "160", filled_avg_price: "500.03" })]]);
    on("GET", /^\/v2\/positions$/, () => [200, [{ symbol: "SPY", qty: "160", side: "long", avg_entry_price: "500.03", current_price: "501", market_value: "80160", unrealized_pl: "155", unrealized_plpc: "0.002" }]]);
    on("DELETE", /^\/v2\/orders\/leg-/, () => [204, null]);
    on("DELETE", /^\/v2\/positions\/SPY\?qty=160$/, () => [200, order({ id: "close" })]);
    await syncBroker(true);
    const deletes = calls.filter((c) => c.method === "DELETE").map((c) => new URL(c.url).pathname + new URL(c.url).search);
    expect(deletes).toEqual(["/v2/orders/leg-tp", "/v2/orders/leg-sl", "/v2/positions/SPY?qty=160"]);
    expect(mem.s.plans[0].broker).toMatchObject({ closed: true, exit: { status: "flattened" } });
  });

  test("Alpaca's own stop or target fill is recorded as the exit", async () => {
    useState(state([plan({ status: "filled", broker: { via: "stop-bracket", status: "filled", clientOrderId: "x", orderId: "ord-1", updatedAt: 0 } })]));
    mem.s.positions = [{ id: "pos", planId: plan().id, symbol: "SPY", strategy: "orb", side: "long", shares: 160, entry: 500, stop: 498.5, target: 503, timeStop: 0, openedAt: 0, lastPrice: 503, sessionDate: "2026-12-10" }];
    on("GET", /^\/v2\/orders\?/, () => [200, [order({ status: "filled", filled_qty: "160", filled_avg_price: "500.02", legs: [{ id: "leg-tp", type: "limit", status: "filled", filled_qty: "160", filled_avg_price: "503.00" }, { id: "leg-sl", type: "stop", status: "canceled" }] })]]);
    await syncBroker(true);
    expect(mem.s.plans[0].broker).toMatchObject({ closed: true, exit: { status: "filled", reason: "target", price: 503 } });
  });

  test("bad keys show a friendly error on the desk, never the key", async () => {
    useState(state([]));
    on("GET", /^\/v2\/account$/, () => [401, { message: "unauthorized" }]);
    const v = await syncBroker(true);
    expect(v.error).toMatch(/rejected your keys/);
    const snap = deskSnapshot();
    expect(snap.agents.find((a) => a.id === "alpaca")?.state).toBe("error");
    expect(JSON.stringify(snap)).not.toContain("PKTESTKEY123456");
  });

  test("kill switch cancels everything in one call and closes linked plans", async () => {
    useState(state([plan({ broker: { via: "stop-bracket", status: "accepted", clientOrderId: "x", orderId: "ord-1", updatedAt: 0 } })]));
    on("DELETE", /^\/v2\/positions\?cancel_orders=true$/, () => [207, []]);
    await flattenAll();
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/v2/positions?cancel_orders=true"))).toBe(true);
    expect(mem.s.plans[0].broker?.closed).toBe(true);
  });
});
