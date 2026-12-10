/**
 * ALPACA BRIDGE (agent) · mirrors your approved plans to your Alpaca PAPER account.
 *
 *   you approve ──► bracket order sent (stop entry at the trigger, stop loss, take profit)
 *   plan expires ─► Alpaca entry cancelled if it hasn't filled
 *   paper desk exits (time stop, end of day, manual) ─► the Alpaca shares are closed too
 *
 * Off unless you turn on "Send approved plans to my Alpaca paper account" AND
 * live data is on. The internal paper trade keeps running if Alpaca fails, and
 * the error is shown on the Agent Desk. Paper only: see alpaca-paper.ts.
 */
import { store } from "../pipeline";
import { bracketOrder, clientOrderId, DONE_STATUSES, OPEN_STATUSES, OrderBuildError } from "../engine/bracket";
import type { BrokerLink } from "../engine/types";
import { emit, status, work } from "../agents/telemetry";
import {
  alpacaNum, brokerKeysSaved, BrokerError, cancelOrder, closeQty, flattenEverything, getAccount, getOrder, getPositions,
  listOrders, submitBracket, type AlpacaAccount, type AlpacaOrder, type AlpacaPosition,
} from "./alpaca-paper";

const SYNC_EVERY_MS = 8_000;

export type BrokerView = {
  enabled: boolean; // the setting
  keys: boolean;
  live: boolean; // live data on (orders only go out on real prices)
  active: boolean; // all three: orders will be mirrored
  account: { number: string; status: string; equity: number; lastEquity: number; dayPnl: number; cash: number; buyingPower: number; blocked: boolean } | null;
  positions: { symbol: string; side: string; qty: number; avg: number; price: number; pnl: number }[];
  orders: { id: string; symbol: string; side: string; type: string; cls: string; status: string; qty: number; filledAvg?: number; stop?: number; limit?: number; at: number | null; ours: boolean }[];
  error: string | null;
  syncedAt: number | null;
};

type Cache = { at: number; view: BrokerView | null; running: Promise<BrokerView> | null };
const g = globalThis as unknown as { __bridge?: Cache };
const cache = (): Cache => (g.__bridge ??= { at: 0, view: null, running: null });

const msg = (e: unknown) => (e instanceof BrokerError || e instanceof OrderBuildError ? e.message : "Unexpected error talking to Alpaca.");
const ours = (o: AlpacaOrder) => o.client_order_id?.startsWith("prosper-");

// ── when you approve ────────────────────────────────────────────────
export async function onApproved(planId: string, mode: "demo" | "live"): Promise<BrokerLink | null> {
  const s = await store().read();
  if (!s.settings.alpacaPaper) return null;
  const plan = s.plans.find((p) => p.id === planId);
  if (!plan || plan.status !== "approved") return null;
  const sym = plan.setup.symbol;
  if (mode !== "live" || !brokerKeysSaved()) {
    emit("alpaca", `Not sent to Alpaca: ${mode !== "live" ? "demo prices are showing, and demo prices never go to a real account" : "no Alpaca keys saved"}. The internal paper trade is working.`, { kind: "warn", symbol: sym });
    return null;
  }
  const done = work("alpaca", `Sending ${sym} bracket to Alpaca paper…`);
  let link: BrokerLink;
  try {
    const o = await submitBracket(bracketOrder(plan, "stop"));
    link = { via: "stop-bracket", status: o.status, clientOrderId: o.client_order_id, orderId: o.id, sentAt: Date.now(), updatedAt: Date.now() };
    emit("alpaca", `Bracket sent: ${plan.setup.side === "long" ? "buy" : "sell short"} ${plan.risk.shares} ${sym}, stop entry ${plan.setup.trigger.toFixed(2)}, stop ${plan.setup.stop.toFixed(2)}, target ${plan.setup.target.toFixed(2)}. Alpaca says "${o.status}".`, { kind: "fill", symbol: sym });
    done(`Last: ${sym} bracket ${o.status}`);
  } catch (e) {
    const unprocessable = e instanceof BrokerError && e.status === 422;
    if (unprocessable) {
      // Alpaca wouldn't take a stop entry here: send a market bracket the moment the paper desk sees the trigger hit
      link = { via: "market-on-trigger", status: "waiting for trigger", clientOrderId: clientOrderId(plan.id, "market"), error: msg(e), updatedAt: Date.now() };
      emit("alpaca", `Alpaca didn't accept a stop entry for ${sym} (${msg(e)}). It will send a market bracket the moment the trigger hits instead.`, { kind: "warn", symbol: sym });
      done(`Waiting for ${sym} trigger`, "waiting");
    } else {
      link = { via: "stop-bracket", status: "error", clientOrderId: clientOrderId(plan.id, "stop"), error: msg(e), closed: true, updatedAt: Date.now() };
      emit("alpaca", `Couldn't send ${sym} to Alpaca: ${msg(e)} The internal paper trade is still working.`, { kind: "error", symbol: sym });
      done(undefined, "error");
    }
  }
  await store().update((st) => { const p = st.plans.find((x) => x.id === planId); if (p) p.broker = link; });
  cache().at = 0; // refresh the account panel on the next poll
  return link;
}

// ── every few seconds: keep both sides in step ───────────────────────
export async function syncBroker(force = false): Promise<BrokerView> {
  const c = cache();
  if (c.running) return c.running;
  if (!force && c.view && Date.now() - c.at < SYNC_EVERY_MS) return c.view;
  c.running = run().finally(() => { c.running = null; });
  return c.running;
}

async function run(): Promise<BrokerView> {
  const c = cache();
  const s = await store().read();
  const keys = brokerKeysSaved();
  const enabled = s.settings.alpacaPaper;
  const live = keys; // live data is on exactly when Alpaca keys are saved
  const base: BrokerView = { enabled, keys, live, active: enabled && keys && live, account: null, positions: [], orders: [], error: null, syncedAt: null };

  if (!keys) {
    status("alpaca", "off", "No Alpaca keys yet. Add your paper keys in Settings → Keys.");
    c.view = base; c.at = Date.now(); return base;
  }

  const done = work("alpaca", "Checking your Alpaca paper account…");
  try {
    const [acct, positions, orders] = await Promise.all([getAccount(), getPositions(), listOrders(30)]);
    const view: BrokerView = { ...base, account: account(acct), positions: positions.map(position), orders: orders.map(order), syncedAt: Date.now() };
    if (enabled) await reconcile(orders, positions);
    const open = view.orders.filter((o) => OPEN_STATUSES.has(o.status)).length;
    done(
      enabled ? `Linked to ${acct.account_number} · ${positions.length} position${positions.length === 1 ? "" : "s"}, ${open} open order${open === 1 ? "" : "s"}`
        : `Connected to ${acct.account_number}, but sending plans is off.`,
      enabled ? "idle" : "off",
      { account: acct.account_number, equity: Math.round(Number(acct.equity)), positions: positions.length, openOrders: open },
    );
    c.view = view; c.at = Date.now();
    return view;
  } catch (e) {
    const text = msg(e);
    const prev = c.view?.error;
    if (prev !== text) emit("alpaca", `Alpaca paper account: ${text}`, { kind: "error" });
    done(text, "error");
    c.view = { ...base, account: c.view?.account ?? null, positions: c.view?.positions ?? [], orders: c.view?.orders ?? [], error: text, syncedAt: c.view?.syncedAt ?? null };
    c.at = Date.now();
    return c.view;
  }
}

/** Bring each mirrored plan in step with what Alpaca says. */
async function reconcile(recent: AlpacaOrder[], positions: AlpacaPosition[]) {
  const s = await store().read();
  const linked = s.plans.filter((p) => p.broker && !p.broker.closed);
  if (!linked.length) return;
  const patches = new Map<string, BrokerLink>();

  for (const plan of linked) {
    const link = { ...plan.broker! };
    const sym = plan.setup.symbol;
    const trade = s.trades.find((t) => t.planId === plan.id);
    const position = s.positions.find((p) => p.planId === plan.id);
    try {
      // 1. fallback route: send a market bracket once the paper desk sees the trigger
      if (link.via === "market-on-trigger" && !link.orderId) {
        if (plan.status === "filled" && position && !trade) {
          const o = await submitBracket(bracketOrder(plan, "market", position.lastPrice));
          Object.assign(link, { orderId: o.id, status: o.status, sentAt: Date.now(), error: undefined });
          emit("alpaca", `Trigger hit: market bracket sent for ${plan.risk.shares} ${sym}. Alpaca says "${o.status}".`, { kind: "fill", symbol: sym });
        } else if (plan.status !== "approved") {
          Object.assign(link, { status: plan.status === "filled" ? "skipped (trade already over)" : `not sent (plan ${plan.status})`, closed: true });
        }
        patches.set(plan.id, { ...link, updatedAt: Date.now() });
        continue;
      }
      if (!link.orderId) continue;

      // 2. latest status of the order and its stop / target legs
      const o = recent.find((x) => x.id === link.orderId) ?? (await getOrder(link.orderId));
      const filled = alpacaNum(o.filled_qty) ?? 0;
      if (o.status !== link.status && o.status === "filled") emit("alpaca", `Alpaca filled ${filled} ${sym} at ${Number(o.filled_avg_price).toFixed(2)}.`, { kind: "fill", symbol: sym });
      Object.assign(link, { status: o.status, filledQty: filled, filledAvg: alpacaNum(o.filled_avg_price) });
      const exitLeg = (o.legs ?? []).find((l) => l.status === "filled");
      if (exitLeg && !link.exit) {
        const reason = exitLeg.type === "limit" ? "target" : "stop";
        link.exit = { status: "filled", price: alpacaNum(exitLeg.filled_avg_price), reason };
        link.closed = true;
        emit("alpaca", `Alpaca exit: ${sym} ${reason} filled at ${Number(exitLeg.filled_avg_price).toFixed(2)}.`, { kind: "exit", symbol: sym, to: "journal" });
      }

      // 3. plan expired or was never filled internally → cancel the Alpaca entry
      if (!link.closed && filled === 0 && OPEN_STATUSES.has(o.status) && (plan.status === "expired" || plan.status === "rejected")) {
        await cancelOrder(o.id).catch((e) => { if (!(e instanceof BrokerError && e.status === 404)) throw e; });
        Object.assign(link, { status: "canceled", closed: true });
        emit("alpaca", `${sym} plan expired, so its Alpaca entry order was cancelled.`, { kind: "info", symbol: sym });
      } else if (!link.closed && filled === 0 && DONE_STATUSES.has(o.status)) {
        link.closed = true;
      }

      // 4. Alpaca never holds shares the paper desk isn't holding: the desk closed the trade
      //    (time stop, end of day, manual), or its order expired while Alpaca's filled
      const deskFlat = !position && (Boolean(trade) || plan.status === "expired" || plan.status === "rejected");
      if (!link.closed && deskFlat && filled > 0) {
        if (OPEN_STATUSES.has(o.status)) await cancelOrder(o.id).catch(() => {}); // partial fill: stop the rest
        for (const leg of o.legs ?? []) if (OPEN_STATUSES.has(leg.status)) await cancelOrder(leg.id).catch(() => {});
        const held = positions.find((p) => p.symbol === sym);
        const qty = Math.min(filled, Math.abs(Number(held?.qty ?? 0)));
        if (qty > 0) {
          await closeQty(sym, qty);
          emit("alpaca", `Paper desk is flat ${sym} (${trade ? trade.reason : `plan ${plan.status}`}), so ${qty} shares were closed on Alpaca too.`, { kind: "exit", symbol: sym, to: "journal" });
        }
        link.exit = { status: "flattened", reason: "flattened" };
        link.closed = true;
      }
      link.error = undefined;
    } catch (e) {
      link.error = msg(e);
      emit("alpaca", `${sym}: ${msg(e)}`, { kind: "error", symbol: sym });
    }
    patches.set(plan.id, { ...link, updatedAt: Date.now() });
  }

  if (patches.size) await store().update((st) => { for (const p of st.plans) if (patches.has(p.id)) p.broker = patches.get(p.id); });
}

// ── kill switch ──────────────────────────────────────────────────────
export async function flattenAll() {
  const done = work("alpaca", "Flattening the Alpaca paper account…");
  try {
    await flattenEverything();
    await store().update((st) => { for (const p of st.plans) if (p.broker && !p.broker.closed) p.broker = { ...p.broker, closed: true, exit: { status: "flattened", reason: "flattened" }, updatedAt: Date.now() }; });
    emit("alpaca", "Kill switch: every open Alpaca paper order was cancelled and every position closed.", { kind: "warn" });
    done("Flattened everything on Alpaca paper.");
  } catch (e) {
    emit("alpaca", `Kill switch failed: ${msg(e)}`, { kind: "error" });
    done(undefined, "error");
    throw e;
  } finally { cache().at = 0; }
}

// ── shapes for the page ─────────────────────────────────────────────
function account(a: AlpacaAccount): BrokerView["account"] {
  const equity = Number(a.equity), last = Number(a.last_equity);
  return { number: a.account_number, status: a.status, equity, lastEquity: last, dayPnl: Math.round((equity - last) * 100) / 100, cash: Number(a.cash), buyingPower: Number(a.buying_power), blocked: Boolean(a.trading_blocked) };
}
function position(p: AlpacaPosition) {
  return { symbol: p.symbol, side: p.side, qty: Math.abs(Number(p.qty)), avg: Number(p.avg_entry_price), price: Number(p.current_price), pnl: Number(p.unrealized_pl) };
}
function order(o: AlpacaOrder) {
  return {
    id: o.id, symbol: o.symbol, side: o.side, type: o.type, cls: o.order_class ?? "simple", status: o.status, qty: alpacaNum(o.qty) ?? 0,
    filledAvg: alpacaNum(o.filled_avg_price), stop: alpacaNum(o.stop_price), limit: alpacaNum(o.limit_price),
    at: o.submitted_at ? Date.parse(o.submitted_at) : null, ours: ours(o),
  };
}
