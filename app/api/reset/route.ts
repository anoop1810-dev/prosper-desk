import { z } from "zod";
import { route, ok } from "@/lib/api";
import { seedState, store } from "@/lib/pipeline";

/** paper = clear your paper trades · demo = replay the demo session · all = factory reset */
export const POST = route(z.object({ what: z.enum(["paper", "demo-history", "demo", "all"]), confirm: z.literal("RESET") }), async (b) => {
  const fresh = await seedState();
  await store().update((s) => {
    if (b.what === "paper") { s.trades = s.trades.filter((t) => t.demo); s.positions = []; s.plans = []; s.processed = {}; }
    if (b.what === "demo-history") { s.trades = s.trades.filter((t) => !t.demo); s.reviews = []; }
    if (b.what === "demo") { s.demo = fresh.demo; s.plans = []; s.positions = []; s.processed = {}; }
    if (b.what === "all") Object.assign(s, { ...fresh, settings: s.settings });
  });
  return ok({ done: b.what });
});
