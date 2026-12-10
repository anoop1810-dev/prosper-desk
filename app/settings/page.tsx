"use client";
/** SETTINGS · one job: set your rules and keys. One primary action: Save changes. */
import { useEffect, useState } from "react";
import { Check, KeyRound, Plus, RotateCcw, X } from "lucide-react";
import { useDashboard } from "@/components/data";
import { PageHeader } from "@/components/shell";
import { Button, Card, Dialog, Field, Pill, SectionTitle, Segmented, Skeleton, Toggle, api, toast, ICON } from "@/components/ui";
import type { Settings } from "@/lib/engine/types";

export default function SettingsPage() {
  const { data, refresh } = useDashboard();
  const [form, setForm] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [ticker, setTicker] = useState("");

  useEffect(() => { if (data && !form) setForm(structuredClone(data.settings)); }, [data, form]);
  if (!data || !form) return <div><Skeleton className="h-8 w-40 mb-8" /><Skeleton className="h-[520px]" /></div>;

  // the Alpaca switch saves on its own (in Keys below), so the main form never overrides it
  const dirty = JSON.stringify({ ...form, alpacaPaper: data.settings.alpacaPaper }) !== JSON.stringify(data.settings);
  const rules = form.rules;
  const setRule = (k: keyof Settings["rules"], v: string) => setForm({ ...form, rules: { ...rules, [k]: v === "" ? 0 : Number(v) } });

  async function save() {
    setSaving(true);
    try { await api("/api/settings", "PUT", { ...form, alpacaPaper: data!.settings.alpacaPaper }); toast.ok("Saved. The Risk Manager uses these from the next candle."); await refresh(); setForm(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  function addTicker() {
    const t = ticker.trim().toUpperCase();
    if (!/^[A-Z.]{1,6}$/.test(t)) return toast.error("Use a ticker like SPY or AAPL.");
    if (form!.watchlist.includes(t)) return setTicker("");
    if (form!.watchlist.length >= 12) return toast.error("Max 12 tickers.");
    setForm({ ...form!, watchlist: [...form!.watchlist, t] }); setTicker("");
  }

  return (
    <div className="rise">
      <PageHeader title="Settings" sub="Your rules, your watchlist, your keys. Everything stays on this computer."
        action={<div className="hidden sm:block"><Button variant="primary" onClick={save} loading={saving} disabled={!dirty} icon={<Check {...ICON} />}>Save changes</Button></div>} />

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Card>
          <SectionTitle hint="The Risk Manager enforces these on every plan. Paper money only.">Risk rules</SectionTitle>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Paper account size ($)" hint="$25,000 is the US day-trading minimum"><input className="input" type="number" min={500} value={rules.accountSize} onChange={(e) => setRule("accountSize", e.target.value)} /></Field>
            <Field label="Risk per trade (%)" hint="Keep 1% or less while learning"><input className="input" type="number" step={0.1} min={0.1} max={2} value={rules.riskPerTradePct} onChange={(e) => setRule("riskPerTradePct", e.target.value)} /></Field>
            <Field label="Max daily loss (%)" hint="Hit it and you're done for the day"><input className="input" type="number" step={0.5} min={0.5} max={6} value={rules.maxDailyLossPct} onChange={(e) => setRule("maxDailyLossPct", e.target.value)} /></Field>
            <Field label="Max trades per day"><input className="input" type="number" min={1} max={10} value={rules.maxTradesPerDay} onChange={(e) => setRule("maxTradesPerDay", e.target.value)} /></Field>
            <Field label="Max open positions"><input className="input" type="number" min={1} max={5} value={rules.maxOpenPositions} onChange={(e) => setRule("maxOpenPositions", e.target.value)} /></Field>
            <Field label="Max position size (% of equity)" hint="No leverage, ever"><input className="input" type="number" min={5} max={100} value={rules.maxPositionPct} onChange={(e) => setRule("maxPositionPct", e.target.value)} /></Field>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <SectionTitle hint="Rules for each one are in the course lessons">Strategies</SectionTitle>
            <div className="divide-y divide-[var(--line)] -my-3">
              <Toggle checked={form.strategies.orb} onChange={(v) => setForm({ ...form, strategies: { ...form.strategies, orb: v } })} label="Opening range breakout" hint="First 15 min range, first close outside it, 9:45 to 11:00" />
              <Toggle checked={form.strategies.pullback} onChange={(v) => setForm({ ...form, strategies: { ...form.strategies, pullback: v } })} label="Trend pullback" hint="Dip to the EMA 20 in a clear trend, 10:00 to 3:00" />
              <Toggle checked={form.strategies.vwap} onChange={(v) => setForm({ ...form, strategies: { ...form.strategies, vwap: v } })} label="VWAP reclaim" hint="Dip into VWAP and close back on the trend side" />
              <Toggle checked={form.allowShorts} onChange={(v) => setForm({ ...form, allowShorts: v })} label="Allow short setups" hint="Off = long setups only" />
            </div>
          </Card>
          <Card>
            <SectionTitle hint="Up to 12 liquid US stocks or ETFs">Watchlist</SectionTitle>
            <div className="flex flex-wrap gap-2 mb-4">
              {form.watchlist.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 h-8 pl-3 pr-1.5 rounded-[9px] bg-surface-2 border border-line-strong num text-[13px]">
                  {t}
                  <button onClick={() => form.watchlist.length > 1 && setForm({ ...form, watchlist: form.watchlist.filter((x) => x !== t) })} className="size-5 grid place-items-center rounded-[6px] text-text-3 hover:text-text hover:bg-white/5" aria-label={`Remove ${t}`}><X size={13} strokeWidth={1.75} /></button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input className="input num uppercase placeholder:normal-case placeholder:font-sans" placeholder="Add ticker, e.g. AMD" value={ticker} maxLength={6} onChange={(e) => setTicker(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTicker()} />
              <Button onClick={addTicker} icon={<Plus {...ICON} />}>Add</Button>
            </div>
          </Card>
        </div>
      </div>

      <div id="keys" className="scroll-mt-20 mt-4"><Keys /></div>
      <div className="mt-4"><DangerZone /></div>

      {dirty && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-30 rise card-2 px-4 py-2.5 flex items-center gap-4 shadow-2xl shadow-black/60">
          <span className="text-[13px] text-text-2">Unsaved changes</span>
          <Button size="sm" variant="ghost" onClick={() => setForm(structuredClone(data.settings))}>Discard</Button>
          <Button size="sm" variant="primary" onClick={save} loading={saving}>Save changes</Button>
        </div>
      )}
    </div>
  );
}

type RowProps = { title: string; saved: { saved: boolean; hint: string }; hint: string; link: string; linkLabel: string; cost: string; children: React.ReactNode; busy: string | null; onSave: () => void; onTest: () => void; onRemove: () => void };
function KeyRow({ title, saved, hint, link, linkLabel, cost, children, busy, onSave, onTest, onRemove }: RowProps) {
  return (
    <div className="grid md:grid-cols-[260px_1fr] gap-4 py-5 first:pt-1 last:pb-1">
      <div>
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">{title} {saved.saved ? <Pill tone="up" dot>Saved {saved.hint}</Pill> : <Pill>Not set</Pill>}</div>
        <p className="text-[12.5px] text-text-3 mt-1.5 leading-5">{hint} <a href={link} target="_blank" rel="noreferrer" className="text-accent-2 hover:underline">{linkLabel}</a></p>
        <p className="text-[12px] text-text-3 mt-1">{cost}</p>
      </div>
      <div className="flex flex-col gap-2">
        {children}
        <div className="flex flex-wrap gap-2 mt-1">
          <Button size="sm" onClick={onSave} loading={busy === title} icon={<KeyRound size={14} strokeWidth={1.75} />}>Save</Button>
          <Button size="sm" variant="ghost" onClick={onTest} loading={busy === "test-" + title} disabled={!saved.saved}>Test</Button>
          {saved.saved && <Button size="sm" variant="ghost" onClick={onRemove}>Remove</Button>}
        </div>
      </div>
    </div>
  );
}

function Keys() {
  const { data, refresh } = useDashboard();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  if (!data) return null;
  const k = data.keys;

  async function saveKeys(fields: string[], label: string) {
    const body = Object.fromEntries(fields.map((f) => [f, (vals[f] ?? "").trim()]).filter(([, v]) => v !== ""));
    if (!Object.keys(body).length) return toast.error("Paste a key first.");
    setBusy(label);
    try { await api("/api/keys", "POST", body); setVals({}); toast.ok(`${label} saved on this computer.`); await refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }
  async function removeKeys(fields: string[], label: string) {
    setBusy(label);
    try { await api("/api/keys", "POST", Object.fromEntries(fields.map((f) => [f, ""]))); toast.ok(`${label} removed.`); await refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  async function test(provider: string, label: string) {
    setBusy("test-" + label);
    try { const r = await api<{ message: string }>("/api/keys/test", "POST", { provider }); toast.ok(`${label}: ${r.message}`); }
    catch (e) { toast.error(`${label}: ${(e as Error).message}`); } finally { setBusy(null); }
  }
  async function setMirror(enabled: boolean) {
    try { await api("/api/broker", "POST", { enabled }); toast.ok(enabled ? "Approved plans now go to your Alpaca paper account too." : "Alpaca mirroring is off."); await refresh(); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function setProvider(v: Settings["aiProvider"]) {
    try { await api("/api/settings", "PUT", { ...data!.settings, aiProvider: v }); await refresh(); } catch (e) { toast.error((e as Error).message); }
  }
  const input = (f: string, ph: string) => <input className="input" type="password" autoComplete="off" spellCheck={false} placeholder={ph} value={vals[f] ?? ""} onChange={(e) => setVals({ ...vals, [f]: e.target.value })} />;

  return (
    <Card>
      <SectionTitle hint="Saved to .env.local on this computer. They never reach the browser, and nobody else sees them.">Keys · go live</SectionTitle>
      <div className="divide-y divide-[var(--line)]">
        <KeyRow title="Alpaca (paper account)" saved={k.alpaca}
          hint="Real 5-minute candles, plus optional orders on your Alpaca practice account. Free account, no deposit. Use the keys from Paper Trading." link="https://app.alpaca.markets/signup" linkLabel="Get free keys" cost="Cost: $0 (free IEX data feed, paper account)" busy={busy} onSave={() => saveKeys(["ALPACA_KEY_ID", "ALPACA_SECRET_KEY"], "Alpaca")} onTest={() => test("alpaca", "Alpaca")} onRemove={() => removeKeys(["ALPACA_KEY_ID", "ALPACA_SECRET_KEY"], "Alpaca")}>
          {input("ALPACA_KEY_ID", "API Key ID (paper keys start with PK)")}{input("ALPACA_SECRET_KEY", "Secret Key")}
          <div className="card-2 px-3 -mb-1">
            <Toggle checked={data.settings.alpacaPaper} onChange={setMirror} label="Send approved plans to my Alpaca paper account"
              hint="Practice account only. No real money. Each plan you approve is also sent as a bracket order (entry, stop, target). Watch it on the Agent Desk." />
          </div>
        </KeyRow>
        <KeyRow title="Claude (Anthropic)" saved={k.anthropic}
          hint="Writes the why on each plan and your journal review." link="https://console.anthropic.com/settings/keys" linkLabel="Get a key" cost="Cost: usually cents a day (about 1 short call per plan)" busy={busy} onSave={() => saveKeys(["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"], "Claude (Anthropic)")} onTest={() => test("anthropic", "Claude (Anthropic)")} onRemove={() => removeKeys(["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"], "Claude (Anthropic)")}>
          {input("ANTHROPIC_API_KEY", "sk-ant-...")}
          <input className="input" placeholder={`Model (optional, default claude-sonnet-5-5)${k.models.anthropic ? ` · now ${k.models.anthropic}` : ""}`} value={vals.ANTHROPIC_MODEL ?? ""} onChange={(e) => setVals({ ...vals, ANTHROPIC_MODEL: e.target.value })} />
        </KeyRow>
        <KeyRow title="Grok (xAI)" saved={k.xai}
          hint="Same job as Claude. Use either one." link="https://console.x.ai" linkLabel="Get a key" cost="Cost: usually cents a day" busy={busy} onSave={() => saveKeys(["XAI_API_KEY", "XAI_MODEL"], "Grok (xAI)")} onTest={() => test("xai", "Grok (xAI)")} onRemove={() => removeKeys(["XAI_API_KEY", "XAI_MODEL"], "Grok (xAI)")}>
          {input("XAI_API_KEY", "xai-...")}
          <input className="input" placeholder={`Model (optional, default grok-4.3)${k.models.xai ? ` · now ${k.models.xai}` : ""}`} value={vals.XAI_MODEL ?? ""} onChange={(e) => setVals({ ...vals, XAI_MODEL: e.target.value })} />
        </KeyRow>
      </div>
      <div className="mt-5 pt-5 border-t border-line flex flex-wrap items-center gap-3">
        <span className="text-[13px] text-text-2">AI writer</span>
        <Segmented value={data.settings.aiProvider} onChange={setProvider} options={[{ value: "auto", label: "Auto" }, { value: "anthropic", label: "Claude" }, { value: "xai", label: "Grok" }, { value: "none", label: "Rules only" }]} />
        <span className="text-[12px] text-text-3">Now using: {data.ai.label}</span>
      </div>
    </Card>
  );
}

function DangerZone() {
  const { refresh } = useDashboard();
  const [what, setWhat] = useState<null | "demo" | "demo-history" | "paper">(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const copy = {
    demo: { title: "Replay the demo session", body: "Starts the demo day again from the morning. Your settings stay." },
    "demo-history": { title: "Clear demo history", body: "Removes the made-up demo trades from your journal and stats. Your own trades stay." },
    paper: { title: "Reset paper account", body: "Deletes your paper trades, open positions and today's plans. Back to your starting balance." },
  } as const;
  async function go() {
    setBusy(true);
    try { await api("/api/reset", "POST", { what, confirm: "RESET" }); toast.ok("Done."); setWhat(null); setTyped(""); await refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Card>
      <SectionTitle hint="These can't be undone">Reset</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(copy) as (keyof typeof copy)[]).map((k) => <Button key={k} variant={k === "paper" ? "danger" : "secondary"} size="sm" onClick={() => setWhat(k)} icon={<RotateCcw size={14} strokeWidth={1.75} />}>{copy[k].title}</Button>)}
      </div>
      <Dialog open={!!what} onClose={() => { setWhat(null); setTyped(""); }} title={what ? copy[what].title : ""}>
        {what && <>
          <p className="text-[13px] text-text-2 leading-5 mb-4">{copy[what].body}</p>
          <Field label="Type RESET to confirm"><input className="input num" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field>
          <div className="flex justify-end gap-2 mt-5"><Button variant="ghost" onClick={() => setWhat(null)}>Cancel</Button><Button variant="danger" onClick={go} loading={busy} disabled={typed !== "RESET"}>{copy[what].title}</Button></div>
        </>}
      </Dialog>
    </Card>
  );
}
