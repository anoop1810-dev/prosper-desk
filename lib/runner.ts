/**
 * BACKGROUND RUNNER · keeps the desk working with no browser open.
 *
 * Started once per server by instrumentation.ts. Every DESK_INTERVAL_SEC
 * (default 30 s) it runs one full desk cycle (data → … → AI check → Autopilot)
 * and keeps the Alpaca paper account in step. This is what lets the app trade
 * on Autopilot in the cloud. Turn it off with DESK_RUNNER=off.
 */
import { runCycle } from "./autopilot";
import { syncBroker } from "./broker/bridge";
import { emit } from "./agents/telemetry";
import { redact } from "./env";

const g = globalThis as unknown as { __runner?: { timer: NodeJS.Timeout; busy: boolean } };

export function startRunner() {
  if (g.__runner || process.env.DESK_RUNNER === "off") return;
  const every = Math.max(15, Number(process.env.DESK_INTERVAL_SEC) || 30) * 1000;
  const state = { timer: null as unknown as NodeJS.Timeout, busy: false };
  const tick = async () => {
    if (state.busy) return; // a slow cycle never overlaps the next one
    state.busy = true;
    try {
      const r = await runCycle();
      if (r.view.mode === "live") await syncBroker();
    } catch (e) {
      const msg = redact(e instanceof Error ? e.message : String(e));
      console.error("[runner]", msg);
      emit("data", `Background cycle failed: ${msg}. It will try again in ${every / 1000} s.`, { kind: "error" });
    } finally { state.busy = false; }
  };
  state.timer = setInterval(tick, every);
  state.timer.unref?.();
  g.__runner = state;
  setTimeout(tick, 3000).unref?.();
  console.log(`[runner] desk cycle every ${every / 1000} s (set DESK_RUNNER=off to disable)`);
}
