/** The agent desk on demo data: the real pipeline, an in-memory store, no network. */
import { describe, expect, test } from "vitest";
import { seedState, sync, advanceDemo } from "@/lib/pipeline";
import { deskSnapshot, emit, resetDesk } from "@/lib/agents/telemetry";
import { LINKS, ROSTER } from "@/lib/agents/roster";
import type { State, Store } from "@/lib/store/types";

delete process.env.ALPACA_KEY_ID;
delete process.env.ALPACA_SECRET_KEY;

class MemStore implements Store {
  constructor(public s: State) {}
  async read() { return structuredClone(this.s); }
  async update<T>(fn: (s: State) => T | Promise<T>) { return fn(this.s); }
  async reset(next: State) { this.s = next; }
}

describe("agent desk", () => {
  test("every agent on the map is wired to at least one other", () => {
    for (const a of ROSTER) expect(LINKS.some(([x, y]) => x === a.id || y === a.id)).toBe(true);
    expect(ROSTER.filter((a) => a.human).map((a) => a.id)).toEqual(["you"]);
  });

  test("a demo cycle wakes the agents and hands plans down the line to you", async () => {
    resetDesk();
    const s = await seedState();
    s.settings.aiProvider = "none"; // no AI calls in tests
    (globalThis as unknown as { __dtStore?: Store }).__dtStore = new MemStore(s);
    await sync();
    let snap = deskSnapshot();
    expect(snap.cycle.count).toBe(1);
    const by = (id: string) => snap.agents.find((a) => a.id === id)!;
    expect(by("data").runs).toBe(1);
    expect(by("data").metrics.mode).toBe("demo");
    expect(by("analyst").runs).toBe(1);
    // the seeded demo starts at a lively moment: setups were found, sized and written up for you
    expect(snap.events.some((e) => e.from === "strategy" && e.to === "risk")).toBe(true);
    expect(snap.events.some((e) => e.from === "writer" && e.to === "reviewer")).toBe(true);
    expect(snap.events.some((e) => e.from === "reviewer" && e.to === "you" && /Built-in rules confirmed/.test(e.text))).toBe(true);
    expect(by("you").state).toBe("waiting");

    // move the clock: the next cycle only reports new candles
    const before = snap.lastEventId;
    await advanceDemo(5);
    await sync();
    snap = deskSnapshot(before);
    expect(snap.cycle.count).toBe(2);
    expect(snap.events.every((e) => e.id > before)).toBe(true);
    expect(snap.events.some((e) => e.from === "data" && /1 new candle|new candles/.test(e.text))).toBe(true);
  });

  test("the feed keeps a bounded history and redacts anything key-shaped", () => {
    resetDesk();
    for (let i = 0; i < 450; i++) emit("data", `msg ${i}`);
    emit("alpaca", "oops sk-ant-api03-SECRETSECRET leaked");
    const snap = deskSnapshot();
    expect(snap.lastEventId).toBe(451);
    expect(snap.events.length).toBeLessThanOrEqual(150);
    expect(JSON.stringify(snap)).not.toContain("SECRETSECRET");
  });
});
