/**
 * AUTOPILOT · takes plans without asking you. Off by default. Paper only.
 *
 * A plan is taken only when ALL of these are true, checked in this order:
 *   1. the Risk Manager passed it when it was found (otherwise it's "blocked")
 *   2. the AI check confirmed it (Claude, or built-in rules if Claude is unavailable)
 *   3. the market is open and live data isn't failing over to demo prices
 *   4. the Risk Manager passes it AGAIN at the moment it's taken (daily loss,
 *      trade cap, open positions, cash: the same `decide()` you use)
 * Orders go to the internal paper desk and, if you turned it on, your Alpaca
 * PAPER account. Nothing here can reach a real-money account.
 */
import { decide, ensureReview, RiskBlock, store, sync, UserError, type SyncResult } from "./pipeline";
import { onApproved } from "./broker/bridge";
import { emit, status } from "./agents/telemetry";
import { timeET } from "./format";

const g = globalThis as unknown as { __autopilotBusy?: Promise<void> | null };

/** One full desk cycle: data → … → plans → AI check → (Autopilot) → orders. */
export async function runCycle(): Promise<SyncResult> {
  const r = await sync();
  await autopilot(r);
  return r;
}

export async function autopilot({ view, reads }: Pick<SyncResult, "view" | "reads">): Promise<void> {
  // one autopilot pass at a time, so two refreshes can never take the same plan twice
  while (g.__autopilotBusy) await g.__autopilotBusy;
  let release!: () => void;
  g.__autopilotBusy = new Promise<void>((r) => { release = r; });
  try {
    const s = await store().read();
    if (!s.settings.autopilot) return;
    if (!view.marketOpen) { status("you", "idle", `Autopilot on · market closed (${timeET(view.now)} ET). It takes plans 9:30 AM to 4:00 PM ET.`); return; }
    if (view.error) { status("you", "error", `Autopilot paused: ${view.error}`); return; }

    const pending = s.plans.filter((p) => p.status === "pending" && p.sessionDate === view.date).sort((a, b) => a.createdAt - b.createdAt);
    let taken = 0;
    for (const p of pending) {
      const sym = p.setup.symbol;
      const review = p.review ?? (await ensureReview(p.id, reads));
      if (!review || review.verdict !== "confirm") continue; // a reject already vetoed the plan
      try {
        const plan = await decide(p.id, "approve", view, undefined, { auto: true });
        taken++;
        emit("you", `Autopilot took ${sym} ${plan.setup.side}: ${plan.risk.shares} shares, stop entry ${plan.setup.trigger.toFixed(2)}. ${review.author}: ${review.reason}`, { kind: "decision", to: "execution", symbol: sym });
        if (s.settings.alpacaPaper) emit("you", `Mirroring ${sym} to your Alpaca paper account.`, { to: "alpaca", symbol: sym });
        await onApproved(plan.id, view.mode); // never throws: Alpaca errors are shown on the desk
      } catch (e) {
        if (e instanceof RiskBlock) {
          // the rules said no at the moment of taking it: record it once, don't retry every cycle
          await store().update((st) => {
            const x = st.plans.find((q) => q.id === p.id);
            if (x && x.status === "pending") { x.status = "blocked"; x.risk = { ...x.risk, ok: false, blockers: [e.message, ...x.risk.blockers] }; }
          });
          emit("risk", `Autopilot wanted ${sym}, the Risk Manager said no: ${e.message}`, { kind: "warn", symbol: sym });
        } else if (!(e instanceof UserError)) throw e; // expired / already decided: nothing to do
      }
    }
    const after = await store().read();
    const auto = after.plans.filter((p) => p.sessionDate === view.date && p.auto).length;
    status("you", "working", `Autopilot on · took ${auto} plan${auto === 1 ? "" : "s"} today${taken ? `, ${taken} just now` : ""}. Risk Manager and AI check still apply.`, { autopilotToday: auto });
  } finally {
    g.__autopilotBusy = null;
    release();
  }
}
