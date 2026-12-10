import { z } from "zod";
import { route, ok } from "@/lib/api";
import { store } from "@/lib/pipeline";
import { emit, status } from "@/lib/agents/telemetry";

/**
 * Autopilot on/off. Turning it ON needs confirm: "AUTOPILOT" (the Desk asks you
 * first). Paper only: it can't reach a real-money account.
 */
const Body = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(true), confirm: z.literal("AUTOPILOT") }),
  z.object({ enabled: z.literal(false) }),
]);

export const POST = route(Body, async (b) => {
  await store().update((s) => { s.settings.autopilot = b.enabled; });
  if (b.enabled) {
    emit("you", "Autopilot ON: plans that pass the Risk Manager and the AI check are taken without asking. Paper only. Your risk rules still apply.", { kind: "decision" });
    status("you", "working", "Autopilot on. Waiting for the next plan.");
  } else {
    emit("you", "Autopilot OFF: every plan waits for your decision again.", { kind: "decision" });
    status("you", "idle", "Autopilot off. Plans wait for you.");
  }
  return ok({ autopilot: b.enabled });
});
