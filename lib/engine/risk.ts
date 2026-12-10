/**
 * RISK MANAGER · plain code, never AI. It has the final say on every plan.
 *
 * The one formula:  shares = $ risk ÷ (distance to stop + slippage both ways)
 * Always rounds DOWN. No leverage: you can't spend more paper cash than you have.
 */
import type { RiskCheck, RiskRules, Setup } from "./types";

export type AccountSnapshot = {
  equity: number; // paper equity right now
  buyingPower: number; // cash not tied up in open positions
  realizedToday: number; // P&L of trades closed today (negative = loss)
  tradesToday: number; // positions opened today (filled plans)
  openPositions: number;
  openSymbols: string[];
};

export function checkRisk(setup: Setup, rules: RiskRules, acct: AccountSnapshot, overrideShares?: number): RiskCheck {
  const blockers: string[] = [];
  const notes: string[] = [];
  const dist = Math.abs(setup.trigger - setup.stop);
  const perShareRisk = dist + rules.slippagePerShare * 2;
  const maxRisk = acct.equity * (rules.riskPerTradePct / 100);
  let shares = Math.floor(maxRisk / perShareRisk);

  // can't spend more than you have (no leverage), and one position can't take
  // more than maxPositionPct of your equity
  const cashCap = Math.min(acct.buyingPower, acct.equity * (rules.maxPositionPct / 100));
  const affordable = Math.floor(cashCap / setup.trigger);
  if (shares > affordable) {
    const capped = affordable * perShareRisk;
    notes.push(`Sized by your cash, not your risk: ${affordable.toLocaleString()} shares max (${rules.maxPositionPct}% of equity, no leverage). Max loss $${capped.toFixed(0)} instead of your $${maxRisk.toFixed(0)} limit.`);
    shares = affordable;
  }

  // a manual change can only make the trade SMALLER, never bigger
  if (overrideShares !== undefined) {
    if (overrideShares > shares) blockers.push(`Max size under your rules is ${shares.toLocaleString()} shares.`);
    else { shares = overrideShares; notes.push("Size changed by you."); }
  }

  if (shares < 1) blockers.push("Stop is too far away for your risk per trade. Size would be 0 shares.");

  const dailyLimit = acct.equity * (rules.maxDailyLossPct / 100);
  if (acct.realizedToday <= -dailyLimit) blockers.push(`Daily loss limit hit (−$${dailyLimit.toFixed(0)}). Done for today.`);
  if (acct.tradesToday >= rules.maxTradesPerDay) blockers.push(`Max ${rules.maxTradesPerDay} trades a day reached.`);
  if (acct.openPositions >= rules.maxOpenPositions) blockers.push(`Max ${rules.maxOpenPositions} open positions reached.`);
  if (acct.openSymbols.includes(setup.symbol)) blockers.push(`You already have a ${setup.symbol} position.`);

  const reward = Math.abs(setup.target - setup.trigger);
  const rr = dist > 0 ? reward / dist : 0;
  if (rr < 1.5) blockers.push("Reward is less than 1.5x the risk.");

  const riskDollars = Math.max(0, shares) * perShareRisk;
  return {
    ok: blockers.length === 0,
    shares: Math.max(0, shares),
    riskDollars: Math.round(riskDollars * 100) / 100,
    positionCost: Math.round(Math.max(0, shares) * setup.trigger * 100) / 100,
    rr: Math.round(rr * 100) / 100,
    blockers,
    notes,
  };
}
