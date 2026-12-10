/**
 * ALPACA PAPER CLIENT · talks to Alpaca's practice sandbox. No real money.
 *
 * The address below is hard-coded on purpose. It is never read from settings,
 * keys or the browser, and every request is checked against it before it's
 * sent. There is no way to point this file at a live brokerage account.
 */
import { env } from "../env";
import type { BracketRequest } from "../engine/bracket";

export const ALPACA_PAPER_URL = "https://paper-api.alpaca.markets";
const PAPER_HOST = "paper-api.alpaca.markets";

export class BrokerError extends Error {
  constructor(message: string, public status = 0, public detail = "") { super(message); }
}

export const brokerKeysSaved = () => Boolean(env("ALPACA_KEY_ID") && env("ALPACA_SECRET_KEY"));

/** Tests swap this for a fake. */
let fetcher: typeof fetch = (...a) => fetch(...a);
export function __setFetch(f: typeof fetch) { fetcher = f; }

async function call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (!path.startsWith("/v2/")) throw new BrokerError("Blocked: unknown Alpaca path.");
  const url = new URL(path, ALPACA_PAPER_URL);
  if (url.protocol !== "https:" || url.host !== PAPER_HOST) throw new BrokerError("Blocked: only Alpaca's paper address is allowed.");
  if (!brokerKeysSaved()) throw new BrokerError("No Alpaca keys saved. Add them in Settings → Keys.");
  let res: Response;
  try {
    res = await fetcher(url.toString(), {
      method,
      headers: { "APCA-API-KEY-ID": env("ALPACA_KEY_ID"), "APCA-API-SECRET-KEY": env("ALPACA_SECRET_KEY"), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new BrokerError("Couldn't reach Alpaca's paper account. Check your internet.");
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const msg = (data as { message?: string } | null)?.message ?? "";
    if (res.status === 401 || res.status === 403) throw new BrokerError("Alpaca rejected your keys. Use the keys from your PAPER account (they start with PK).", res.status, msg);
    if (res.status === 429) throw new BrokerError("Alpaca says too many requests. It will retry shortly.", res.status, msg);
    if (res.status === 404) throw new BrokerError("Alpaca couldn't find that.", 404, msg);
    throw new BrokerError(msg ? `Alpaca: ${msg}` : `Alpaca returned an error (${res.status}).`, res.status, msg);
  }
  return data as T;
}

// ── shapes (Alpaca sends numbers as strings) ────────────────────────
export type AlpacaAccount = { account_number: string; status: string; equity: string; last_equity: string; cash: string; buying_power: string; trading_blocked?: boolean; pattern_day_trader?: boolean; daytrade_count?: number };
export type AlpacaPosition = { symbol: string; qty: string; side: "long" | "short"; avg_entry_price: string; current_price: string; market_value: string; unrealized_pl: string; unrealized_plpc: string };
export type AlpacaOrder = {
  id: string; client_order_id: string; symbol: string; side: "buy" | "sell"; type: string; order_class?: string; status: string;
  qty: string | null; filled_qty: string; filled_avg_price: string | null; stop_price: string | null; limit_price: string | null;
  submitted_at: string | null; filled_at: string | null; legs?: AlpacaOrder[] | null;
};

const num = (s: string | null | undefined) => (s === null || s === undefined || s === "" ? undefined : Number(s));
export { num as alpacaNum };

// ── calls ────────────────────────────────────────────────────────────
export const getAccount = () => call<AlpacaAccount>("GET", "/v2/account");
export const getPositions = () => call<AlpacaPosition[]>("GET", "/v2/positions");
export const listOrders = (limit = 25) => call<AlpacaOrder[]>("GET", `/v2/orders?status=all&nested=true&direction=desc&limit=${limit}`);
export const getOrder = (id: string) => call<AlpacaOrder>("GET", `/v2/orders/${encodeURIComponent(id)}?nested=true`);
export const getOrderByClientId = (cid: string) => call<AlpacaOrder>("GET", `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(cid)}&nested=true`);
export const cancelOrder = (id: string) => call<null>("DELETE", `/v2/orders/${encodeURIComponent(id)}`);

/**
 * Sends a bracket order. If Alpaca already has an order with this client id
 * (a retry after a timeout), returns that one instead of sending a second.
 */
export async function submitBracket(req: BracketRequest): Promise<AlpacaOrder> {
  try {
    return await call<AlpacaOrder>("POST", "/v2/orders", req);
  } catch (e) {
    if (e instanceof BrokerError && e.status === 422 && /client.?order.?id/i.test(e.detail)) return getOrderByClientId(req.client_order_id);
    throw e;
  }
}

/** Closes `qty` shares of one symbol at market. Cancel its stop/target legs first. */
export const closeQty = (symbol: string, qty: number) => call<AlpacaOrder>("DELETE", `/v2/positions/${encodeURIComponent(symbol)}?qty=${qty}`);

/** Kill switch: cancel every open order and close every position on the paper account. */
export const flattenEverything = () => call<unknown>("DELETE", "/v2/positions?cancel_orders=true");
