import { z } from "zod";
import { route, ok } from "@/lib/api";
import { closePosition, store } from "@/lib/pipeline";
import { getMarket } from "@/lib/data/market";

export const POST = route(z.object({}), async (_b, _req, ctx) => {
  const { id } = await ctx.params;
  const view = await getMarket(await store().read());
  return ok({ trade: await closePosition(id, view) });
});
