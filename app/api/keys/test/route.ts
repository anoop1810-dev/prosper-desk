import { z } from "zod";
import { route, ok, fail, rateLimited } from "@/lib/api";
import { AIError, testProvider } from "@/lib/ai";
import { env } from "@/lib/env";
import { historyFor, DataError } from "@/lib/data/market";
import { store } from "@/lib/pipeline";
import { BrokerError, getAccount } from "@/lib/broker/alpaca-paper";

export const POST = route(z.object({ provider: z.enum(["anthropic", "xai", "alpaca"]) }), async (b) => {
  if (rateLimited("keytest", 10, 60_000)) return fail("Max 10 tests a minute.", 429);
  try {
    if (b.provider === "alpaca") {
      if (!env("ALPACA_KEY_ID")) return fail("No Alpaca keys saved yet.", 422);
      const h = await historyFor("SPY", 2, await store().read());
      let paper = "";
      try {
        const a = await getAccount();
        paper = ` Paper account ${a.account_number} is ${a.status.toLowerCase()}, equity $${Number(a.equity).toLocaleString("en-US", { maximumFractionDigits: 0 })}.`;
      } catch (e) {
        paper = ` Market data works, but the paper trading account didn't answer: ${e instanceof BrokerError ? e.message : "unknown error"}`;
      }
      return ok({ message: `Keys work. Got ${h.sessions.length} sessions of SPY.${paper}` });
    }
    if (!env(b.provider === "anthropic" ? "ANTHROPIC_API_KEY" : "XAI_API_KEY")) return fail("No key saved yet.", 422);
    return ok({ message: await testProvider(b.provider) });
  } catch (e) {
    if (e instanceof AIError || e instanceof DataError) return fail(e.message, 422);
    throw e;
  }
});
