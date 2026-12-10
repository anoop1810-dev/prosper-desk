/**
 * PAPER BROKER · simulated fills only. There is no code in this app that can
 * place a real order. Fills are conservative on purpose:
 *  - entries are stop orders: you only get in if price trades THROUGH the trigger
 *  - if one candle touches both stop and target, we assume the stop hit first
 *  - a gap past your stop fills at the open (worse than your stop)
 *  - slippage is charged on the way in AND the way out
 */
import { CANDLE_MS, etParts } from "./time";
import type { Candle, ExitReason, Plan, Position, Trade } from "./types";

const EOD_MINUTE = 15 * 60 + 55; // flatten everything at 3:55 PM ET

export function tryFill(plan: Plan, c: Candle, slip: number): { price: number } | null {
  const { side, trigger } = plan.setup;
  if (side === "long") {
    if (c.o >= trigger) return { price: c.o + slip };
    if (c.h >= trigger) return { price: trigger + slip };
  } else {
    if (c.o <= trigger) return { price: c.o - slip };
    if (c.l <= trigger) return { price: trigger - slip };
  }
  return null;
}

/** Check one candle against an open position. Returns an exit or null. */
export function checkExit(p: Position, c: Candle, slip: number, sameCandleAsEntry = false): { price: number; reason: ExitReason } | null {
  const long = p.side === "long";
  const out = (price: number, reason: ExitReason) => ({ price: long ? price - slip : price + slip, reason });
  if (!sameCandleAsEntry) {
    if (long ? c.o <= p.stop : c.o >= p.stop) return out(c.o, "stop");
    if (long ? c.o >= p.target : c.o <= p.target) return out(c.o, "target");
  }
  if (long ? c.l <= p.stop : c.h >= p.stop) return out(p.stop, "stop");
  if (long ? c.h >= p.target : c.l <= p.target) return out(p.target, "target");
  const end = c.t + CANDLE_MS;
  if (end >= p.timeStop && p.timeStop < endOfDay(c)) return out(c.c, "time stop");
  const pe = etParts(c.t);
  if (pe.hour * 60 + pe.minute >= EOD_MINUTE) return out(c.c, "end of day");
  return null;
}

function endOfDay(c: Candle) {
  const p = etParts(c.t);
  return c.t + (EOD_MINUTE - (p.hour * 60 + p.minute)) * 60000;
}

export function closeTrade(p: Position, exit: number, closedAt: number, reason: ExitReason): Trade {
  const dir = p.side === "long" ? 1 : -1;
  const pnl = Math.round((exit - p.entry) * dir * p.shares * 100) / 100;
  const riskPerShare = Math.abs(p.entry - p.stop) || 0.01;
  const r = Math.round(((exit - p.entry) * dir / riskPerShare) * 100) / 100;
  const { lastPrice: _lp, ...rest } = p;
  return { ...rest, exit: Math.round(exit * 100) / 100, closedAt, reason, pnl, r };
}

export function unrealized(p: Position): number {
  const dir = p.side === "long" ? 1 : -1;
  return Math.round((p.lastPrice - p.entry) * dir * p.shares * 100) / 100;
}
