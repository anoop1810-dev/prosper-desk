/**
 * BRACKET ORDER BUILDER · turns an approved plan into the order we send to
 * your Alpaca PAPER account. Pure function: no network, fully tested.
 *
 * A bracket = entry + stop loss + take profit, sent as one order. The sizes and
 * prices are exactly what the Risk Manager and Strategy Engine calculated.
 * Nothing here can make a trade bigger than the plan you approved.
 */
import type { Plan } from "./types";

export type BracketRequest = {
  symbol: string;
  qty: string;
  side: "buy" | "sell";
  type: "stop" | "market";
  time_in_force: "day";
  order_class: "bracket";
  client_order_id: string;
  stop_price?: string;
  take_profit: { limit_price: string };
  stop_loss: { stop_price: string };
};

/** Alpaca wants 2 decimals at $1 and up, 4 below. */
export const tick = (p: number) => (p >= 1 ? p.toFixed(2) : p.toFixed(4));

/** Same plan → same id, so a retry can never send the order twice. */
export const clientOrderId = (planId: string, entry: "stop" | "market") => `prosper-${planId}${entry === "market" ? "-m" : ""}`;

export class OrderBuildError extends Error {}

/**
 * entry "stop": the order waits at Alpaca until price trades through the trigger (same as the paper desk).
 * entry "market": sent the moment the paper desk sees the trigger hit.
 */
export function bracketOrder(plan: Plan, entry: "stop" | "market", lastPrice?: number): BracketRequest {
  const s = plan.setup;
  const long = s.side === "long";
  const qty = plan.risk.shares;
  if (plan.status !== "approved" && plan.status !== "filled") throw new OrderBuildError(`Only approved plans can be sent (this one is ${plan.status}).`);
  if (!Number.isInteger(qty) || qty < 1) throw new OrderBuildError("The plan has no shares to send.");
  if (long ? !(s.stop < s.trigger && s.target > s.trigger) : !(s.stop > s.trigger && s.target < s.trigger))
    throw new OrderBuildError("Stop and target are on the wrong side of the entry.");
  // a market entry fills near the current price, so the bracket must still make sense from there
  if (entry === "market" && lastPrice !== undefined) {
    if (long ? lastPrice <= s.stop || lastPrice >= s.target : lastPrice >= s.stop || lastPrice <= s.target)
      throw new OrderBuildError(`Price (${tick(lastPrice)}) is already past the stop or target, so the order wasn't sent.`);
  }
  return {
    symbol: s.symbol,
    qty: String(qty),
    side: long ? "buy" : "sell",
    type: entry,
    time_in_force: "day",
    order_class: "bracket",
    client_order_id: clientOrderId(plan.id, entry),
    ...(entry === "stop" ? { stop_price: tick(s.trigger) } : {}),
    take_profit: { limit_price: tick(s.target) },
    stop_loss: { stop_price: tick(s.stop) },
  };
}

/** Alpaca order statuses that mean "this order is done, it won't fill any more". */
export const DONE_STATUSES = new Set(["filled", "canceled", "expired", "rejected", "done_for_day", "replaced", "stopped", "suspended"]);
/** Statuses where the entry can still fill (so it's safe and right to cancel it). */
export const OPEN_STATUSES = new Set(["new", "accepted", "pending_new", "accepted_for_bidding", "partially_filled", "held", "calculated", "pending_replace"]);
