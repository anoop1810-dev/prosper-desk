import { z } from "zod";
import { route, ok, fail, rateLimited } from "@/lib/api";
import { flattenAll, syncBroker } from "@/lib/broker/bridge";
import { BrokerError } from "@/lib/broker/alpaca-paper";

/** Kill switch for the Alpaca PAPER account: cancel all orders, close all positions. */
export const POST = route(z.object({ confirm: z.literal("FLATTEN") }), async () => {
  if (rateLimited("flatten", 3, 60_000)) return fail("Max 3 a minute.", 429);
  try { await flattenAll(); } catch (e) { if (e instanceof BrokerError) return fail(e.message, 422); throw e; }
  return ok({ broker: await syncBroker(true) });
});
