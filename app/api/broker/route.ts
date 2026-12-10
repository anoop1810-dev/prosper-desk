import { z } from "zod";
import { route, ok } from "@/lib/api";
import { store } from "@/lib/pipeline";
import { syncBroker } from "@/lib/broker/bridge";
import { emit } from "@/lib/agents/telemetry";

export const dynamic = "force-dynamic";

/** The Alpaca PAPER account as the bridge sees it (refreshes it now). */
export const GET = route(null, async () => ok({ broker: await syncBroker(true) }));

/** Turn "Send approved plans to my Alpaca paper account" on or off. */
export const POST = route(z.object({ enabled: z.boolean() }), async (b) => {
  await store().update((s) => { s.settings.alpacaPaper = b.enabled; });
  emit("alpaca", b.enabled ? "Switched on: approved plans now go to your Alpaca paper account too. Practice account only, no real money." : "Switched off: approved plans stay on the internal paper desk only.", { kind: "info" });
  return ok({ broker: await syncBroker(true) });
});
