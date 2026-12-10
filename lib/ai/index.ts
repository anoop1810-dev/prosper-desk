/**
 * AI LAYER · Claude or Grok explain plans and review your journal.
 * The AI never decides sizes or prices and can't approve anything: it only
 * explains numbers the code already calculated. With no key (or if the call
 * fails) the built-in rules write the text instead, so nothing ever breaks.
 *
 * Runs on the server only. Keys never reach the browser.
 */
import { env, redact } from "../env";
import { STRATEGY_NAMES, type AIReview, type AnalystRead, type Plan, type Trade, type Settings } from "../engine/types";
import { etClock } from "../engine/time";

export type Provider = "anthropic" | "xai";
export class AIError extends Error {}

const DEFAULT_MODELS: Record<Provider, string> = { anthropic: "claude-sonnet-5-5", xai: "grok-4.3" };

export function activeProvider(settings: Settings): Provider | null {
  const has = { anthropic: Boolean(env("ANTHROPIC_API_KEY")), xai: Boolean(env("XAI_API_KEY")) };
  if (settings.aiProvider === "none") return null;
  if (settings.aiProvider === "anthropic") return has.anthropic ? "anthropic" : null;
  if (settings.aiProvider === "xai") return has.xai ? "xai" : null;
  return has.anthropic ? "anthropic" : has.xai ? "xai" : null;
}

export const providerLabel = (p: Provider | null) => (p === "anthropic" ? "Claude" : p === "xai" ? "Grok" : "Built-in rules");

const SYSTEM = `You explain trade plans for a beginner's PAPER trading app (fake money, educational).
Rules: never predict where price will go, never say a trade "will work", never give financial advice,
never change or invent numbers (use only the numbers given), short plain English, no hype, no emojis.`;

async function ask(provider: Provider, prompt: string, maxTokens = 700, system = SYSTEM): Promise<string> {
  const model = env(provider === "anthropic" ? "ANTHROPIC_MODEL" : "XAI_MODEL") || DEFAULT_MODELS[provider];
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = provider === "anthropic"
        ? await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
            body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: prompt }] }),
            signal: AbortSignal.timeout(25000),
          })
        : await fetch("https://api.x.ai/v1/chat/completions", {
            method: "POST",
            headers: { authorization: `Bearer ${env("XAI_API_KEY")}`, "content-type": "application/json" },
            body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
            signal: AbortSignal.timeout(25000),
          });
    } catch {
      if (attempt === 0) continue;
      throw new AIError(`Couldn't reach ${providerLabel(provider)}. Check your internet.`);
    }
    if (res.status === 401 || res.status === 403) throw new AIError(`${providerLabel(provider)} rejected the API key. Paste it again in Settings → Keys.`);
    if (res.status === 404) throw new AIError(`${providerLabel(provider)} doesn't know the model "${model}". Clear the model field in Settings to use the default.`);
    if ((res.status === 429 || res.status >= 500) && attempt === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; }
    if (res.status === 429) throw new AIError(`${providerLabel(provider)} rate limit or no credits left. Check your billing page.`);
    if (!res.ok) throw new AIError(`${providerLabel(provider)} error ${res.status}: ${redact((await res.text()).slice(0, 160))}`);
    const body = await res.json();
    const text: string = provider === "anthropic"
      ? (body.content ?? []).map((b: { text?: string }) => b.text ?? "").join("")
      : body.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) throw new AIError(`${providerLabel(provider)} sent an empty answer.`);
    return text.trim();
  }
  throw new AIError("AI request failed.");
}

function json<T>(text: string): T {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new AIError("The AI answer wasn't in the expected format.");
  return JSON.parse(m[0]) as T;
}

// ── plan explanations ────────────────────────────────────────────────
type Explanation = Plan["explanation"];

export function rulesExplanation(plan: Pick<Plan, "setup" | "risk">, read?: AnalystRead): Explanation {
  const s = plan.setup, r = plan.risk;
  const dir = s.side === "long" ? "above" : "below";
  const name = STRATEGY_NAMES[s.strategy].toLowerCase();
  const context = read ? ` ${read.summary.toLowerCase()}.` : "";
  return {
    why: `${s.symbol} passed every ${name} rule:${context} ${s.reasons.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(". ")}.`,
    invalidation: `The idea is wrong if price trades ${s.side === "long" ? "below" : "above"} $${s.stop.toFixed(2)}. That's your stop. If the entry at $${s.trigger.toFixed(2)} doesn't trigger in 15 minutes, the order cancels. Anything still open at ${etClock(s.timeStop)} ET gets closed.`,
    plainRisk: r.shares > 0
      ? `${r.shares.toLocaleString()} shares. If the stop hits you lose about $${r.riskDollars.toFixed(2)}. If the target ($${s.target.toFixed(2)}) hits you make about ${r.rr.toFixed(1)}x that. Entry only fills if price trades ${dir} $${s.trigger.toFixed(2)}.`
      : "Size would be 0 shares under your rules, so this one can't be taken.",
    author: "Built-in rules",
  };
}

export async function explainPlan(settings: Settings, plan: Pick<Plan, "setup" | "risk">, read?: AnalystRead): Promise<{ explanation: Explanation; error?: string }> {
  const base = rulesExplanation(plan, read);
  const provider = activeProvider(settings);
  if (!provider) return { explanation: base };
  const s = plan.setup, r = plan.risk;
  const prompt = `Explain this paper trade plan to a beginner. Answer ONLY with JSON:
{"why":"2 sentences: why the rules flagged it","invalidation":"1-2 sentences: what would prove it wrong","plainRisk":"1-2 sentences: the risk in dollars, plain English"}

Ticker ${s.symbol} · ${STRATEGY_NAMES[s.strategy]} · ${s.side}
Entry trigger $${s.trigger} · stop $${s.stop} · target $${s.target} · time stop ${etClock(s.timeStop)} ET
Rules that passed: ${s.reasons.join("; ")}
Size ${r.shares} shares · max loss about $${r.riskDollars} · reward/risk ${r.rr}
${read ? `Market read: ${read.summary}. Price $${read.price.toFixed(2)}, VWAP $${read.vwap.toFixed(2)}, EMA20 $${read.ema20.toFixed(2)}, EMA50 $${read.ema50.toFixed(2)}, rel. volume ${read.relVolume.toFixed(1)}x.` : ""}`;
  try {
    const j = json<Partial<Explanation>>(await ask(provider, prompt, 500));
    const pick = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 600) : fb);
    noteAI(true);
    return { explanation: { why: pick(j.why, base.why), invalidation: pick(j.invalidation, base.invalidation), plainRisk: pick(j.plainRisk, base.plainRisk), author: providerLabel(provider) } };
  } catch (e) {
    const msg = e instanceof AIError ? e.message : "AI unavailable. Used the built-in rules.";
    noteAI(false, msg);
    return { explanation: base, error: msg };
  }
}

// ── is the AI answering? (for the header) ───────────────────────────
const gs = globalThis as unknown as { __aiDown?: { at: number; message: string } | null };
const AI_DOWN_MS = 10 * 60_000;
function noteAI(ok: boolean, message = "") { gs.__aiDown = ok ? null : { at: Date.now(), message }; }
/** The last AI failure, if it was in the last 10 minutes (the header shows the fallback). */
export function aiDown(): { at: number; message: string } | null {
  const d = gs.__aiDown;
  return d && Date.now() - d.at < AI_DOWN_MS ? d : null;
}

// ── the AI check: confirm or reject each plan before it can be taken ──
const REVIEWER = `You are a cautious second reviewer on a beginner's PAPER day-trading desk (fake money, educational).
Code already found the setup and sized it within the trader's risk rules; you cannot change any number.
Your only job: CONFIRM the plan, or REJECT it if the numbers given show a clear problem, for example:
entering against the trend, very weak volume, a stop tighter than normal noise (well under 1 ATR),
chasing a move that is already stretched far from VWAP, or a target beyond an obvious nearby level.
Never predict where price will go. Never give financial advice. Plain English, no emojis.`;

/** Fallback when there's no AI: the plan already passed every strategy and risk rule. */
export function rulesVerdict(plan: Pick<Plan, "setup" | "risk">, fallback?: string): AIReview {
  const s = plan.setup, r = plan.risk;
  return {
    verdict: "confirm",
    reason: `Passed every ${STRATEGY_NAMES[s.strategy].toLowerCase()} rule and the Risk Manager: ${r.rr.toFixed(1)}R target, max loss $${r.riskDollars.toFixed(0)}.`,
    author: "Built-in rules", at: Date.now(), ...(fallback ? { fallback } : {}),
  };
}

/** Pull {"verdict","reason"} out of the AI's answer. Anything unclear → null (the caller falls back). */
export function parseVerdict(text: string): { verdict: "confirm" | "reject"; reason: string } | null {
  let j: { verdict?: unknown; reason?: unknown };
  try { j = json(text); } catch { return null; }
  const v = typeof j.verdict === "string" ? j.verdict.trim().toLowerCase() : "";
  const reason = typeof j.reason === "string" ? j.reason.split(/\r?\n/)[0].trim().replace(/\s+/g, " ").slice(0, 180) : "";
  if ((v !== "confirm" && v !== "reject") || !reason) return null;
  return { verdict: v, reason };
}

export async function reviewPlan(settings: Settings, plan: Pick<Plan, "setup" | "risk">, read?: AnalystRead): Promise<{ review: AIReview; error?: string }> {
  const provider = activeProvider(settings);
  if (!provider) return { review: rulesVerdict(plan) };
  const s = plan.setup, r = plan.risk;
  const prompt = `Review this paper trade plan. Answer ONLY with JSON: {"verdict":"confirm" or "reject","reason":"one line, under 140 characters, citing the numbers"}

Ticker ${s.symbol} · ${STRATEGY_NAMES[s.strategy]} · ${s.side}
Entry trigger $${s.trigger} · stop $${s.stop} · target $${s.target} · reward/risk ${r.rr}
Size ${r.shares} shares · max loss about $${r.riskDollars}
Rules that passed: ${s.reasons.join("; ")}
${read ? `Market read: ${read.summary}. Price $${read.price.toFixed(2)}, change ${read.changePct.toFixed(2)}% today, trend ${read.trend}, VWAP $${read.vwap.toFixed(2)}, EMA20 $${read.ema20.toFixed(2)}, EMA50 $${read.ema50.toFixed(2)}, ATR(5-min) $${read.atr.toFixed(2)}, rel. volume ${read.relVolume.toFixed(1)}x.` : "No market read available."}`;
  try {
    const v = parseVerdict(await ask(provider, prompt, 200, REVIEWER));
    if (!v) throw new AIError(`${providerLabel(provider)}'s answer wasn't a clear confirm or reject.`);
    noteAI(true);
    return { review: { ...v, author: providerLabel(provider), at: Date.now() } };
  } catch (e) {
    const msg = e instanceof AIError ? e.message : "AI unavailable.";
    noteAI(false, msg);
    return { review: rulesVerdict(plan, msg), error: msg };
  }
}

// ── journal review ───────────────────────────────────────────────────
const plural = (n: number) => `${n} trade${n === 1 ? "" : "s"}`;
export function rulesReview(trades: Trade[]): string {
  if (!trades.length) return "No closed trades yet. Approve a few plans, let them play out, then come back.";
  const by = (k: (t: Trade) => string) => {
    const m: Record<string, { n: number; r: number }> = {};
    for (const t of trades) { const key = k(t); m[key] ??= { n: 0, r: 0 }; m[key].n++; m[key].r += t.r; }
    return Object.entries(m).sort((a, b) => b[1].r - a[1].r);
  };
  const strat = by((t) => STRATEGY_NAMES[t.strategy]);
  const exits = by((t) => t.reason);
  const totalR = trades.reduce((s, t) => s + t.r, 0);
  const lines = [
    `${trades.length} trades, ${totalR >= 0 ? "+" : ""}${totalR.toFixed(1)}R total.`,
    `Best strategy so far: ${strat[0][0]} (${plural(strat[0][1].n)}, ${strat[0][1].r.toFixed(1)}R).`,
    strat.length > 1 ? `Weakest: ${strat[strat.length - 1][0]} (${plural(strat[strat.length - 1][1].n)}, ${strat[strat.length - 1][1].r.toFixed(1)}R).` : "",
    `Exits: ${exits.map(([k, v]) => `${v.n} ${k}`).join(", ")}.`,
    trades.length < 20 ? "Under 20 trades, so treat all of this as noise for now. Keep following the rules." : "One change for next week: pick the weakest strategy and decide whether to pause it.",
  ];
  return lines.filter(Boolean).join("\n");
}

export async function reviewTrades(settings: Settings, trades: Trade[]): Promise<{ text: string; author: string; error?: string }> {
  const provider = activeProvider(settings);
  if (!provider || !trades.length) return { text: rulesReview(trades), author: "Built-in rules" };
  const rows = trades.slice(-60).map((t) => `${t.sessionDate},${t.symbol},${t.strategy},${t.side},${t.entry},${t.exit},${t.reason},${t.r}R,$${t.pnl}`).join("\n");
  const prompt = `Review these PAPER day trades honestly. No predictions, no new strategies.
Rules: 3 strategies (orb, pullback, vwap), 2R targets, ${settings.rules.riskPerTradePct}% risk per trade, ${settings.rules.maxDailyLossPct}% max daily loss.
Trades (date,ticker,strategy,side,entry,exit,exit reason,R,P&L):
${rows}

Answer in plain text with these 5 short sections:
SCORE: trades | win rate | total R | avg R
WHAT'S WORKING: 1-2 lines with evidence
WHAT'S NOT: 1-2 lines with evidence
PATTERN: one thing that repeats (time, ticker, strategy, exit type)
ONE CHANGE: one specific, checkable change, or "change nothing, need more data"
If there are fewer than 20 trades, say the sample is too small to conclude much.`;
  try {
    return { text: (await ask(provider, prompt, 900)).slice(0, 4000), author: providerLabel(provider) };
  } catch (e) {
    return { text: rulesReview(trades), author: "Built-in rules", error: e instanceof AIError ? e.message : "AI unavailable." };
  }
}

/** A tiny real call to check a key works (Settings → Test). */
export async function testProvider(provider: Provider): Promise<string> {
  const out = await ask(provider, 'Reply with exactly: {"ok":true}', 30);
  return out.includes("ok") ? "Key works." : "Got an answer, but not the expected one. The key still looks valid.";
}
