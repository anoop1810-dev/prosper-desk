import { z } from "zod";
import { route, ok } from "@/lib/api";
import { store, UserError } from "@/lib/pipeline";

export const PATCH = route(z.object({ note: z.string().max(2000) }), async (b, _req, ctx) => {
  const { id } = await ctx.params;
  const trade = await store().update((s) => {
    const t = s.trades.find((x) => x.id === id);
    if (!t) throw new UserError("Trade not found.");
    t.note = b.note.trim();
    return t;
  });
  return ok({ trade });
});
