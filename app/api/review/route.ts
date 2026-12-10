import { z } from "zod";
import { randomUUID } from "node:crypto";
import { route, ok, fail, rateLimited } from "@/lib/api";
import { store } from "@/lib/pipeline";
import { reviewTrades } from "@/lib/ai";
import { emit, work } from "@/lib/agents/telemetry";

export const POST = route(z.object({ includeDemo: z.boolean().default(true) }), async (b) => {
  if (rateLimited("review", 6, 60_000)) return fail("Easy there: max 6 reviews a minute.", 429);
  const s = await store().read();
  const trades = s.trades.filter((t) => b.includeDemo || !t.demo).sort((a, c) => a.closedAt - c.closedAt);
  const done = work("coach", `Reviewing ${trades.length} trades…`);
  const r = await reviewTrades(s.settings, trades);
  emit("coach", `${r.author} wrote a review of ${trades.length} trades.${r.error ? ` (${r.error})` : ""}`, { to: "you", kind: r.error ? "warn" : "handoff" });
  done(`Last review by ${r.author}`);
  const review = { id: randomUUID(), createdAt: Date.now(), author: r.author, text: r.text, tradeCount: trades.length };
  await store().update((st) => { st.reviews.push(review); st.reviews = st.reviews.slice(-20); });
  return ok({ review, warning: r.error ?? null });
});
