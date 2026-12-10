import { z } from "zod";
import { route, ok } from "@/lib/api";
import { decide, store } from "@/lib/pipeline";
import { getMarket } from "@/lib/data/market";

const Body = z.object({
  action: z.enum(["approve", "reject"]),
  stop: z.number().positive().optional(),
  target: z.number().positive().optional(),
  shares: z.number().int().positive().optional(),
});

export const POST = route(Body, async (body, _req, ctx) => {
  const { id } = await ctx.params;
  const view = await getMarket(await store().read());
  const plan = await decide(id, body.action, view, { stop: body.stop, target: body.target, shares: body.shares });
  return ok({ plan });
});
