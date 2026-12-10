import { z } from "zod";
import { route, ok } from "@/lib/api";
import { decide, ensureReview, store } from "@/lib/pipeline";
import { analyze } from "@/lib/engine/analyst";
import type { AnalystRead } from "@/lib/engine/types";
import { getMarket } from "@/lib/data/market";
import { onApproved } from "@/lib/broker/bridge";
import { emit } from "@/lib/agents/telemetry";

const Body = z.object({
  action: z.enum(["approve", "reject"]),
  stop: z.number().positive().optional(),
  target: z.number().positive().optional(),
  shares: z.number().int().positive().optional(),
});

export const POST = route(Body, async (body, _req, ctx) => {
  const { id } = await ctx.params;
  const view = await getMarket(await store().read());
  if (body.action === "approve") {
    // the AI check always runs before a plan can be taken (it answers in seconds, or the built-in rules do)
    const p = (await store().read()).plans.find((x) => x.id === id);
    if (p && p.status === "pending" && !p.review) {
      const d = view.data[p.setup.symbol];
      const read = d ? analyze(p.setup.symbol, d.prev, d.today) : null;
      await ensureReview(id, read ? [read as AnalystRead] : undefined);
    }
  }
  const plan = await decide(id, body.action, view, { stop: body.stop, target: body.target, shares: body.shares });
  const sym = plan.setup.symbol;
  if (body.action === "reject") {
    emit("you", `Rejected ${sym}. Skipping a trade is a decision too.`, { kind: "decision", symbol: sym });
    return ok({ plan, broker: null });
  }
  emit("you", `Approved ${sym}${plan.modified ? " (modified)" : ""}: ${plan.risk.shares} shares, stop entry ${plan.setup.trigger.toFixed(2)}.`, { kind: "decision", to: "execution", symbol: sym });
  const s = await store().read();
  if (s.settings.alpacaPaper) emit("you", `Mirroring ${sym} to your Alpaca paper account.`, { to: "alpaca", symbol: sym });
  // the internal paper order is already working; Alpaca is a mirror and can never undo that
  const broker = await onApproved(plan.id, view.mode);
  return ok({ plan, broker });
});
