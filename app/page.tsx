"use client";
/**
 * TODAY · one job: review today's trade plans. One primary action: Approve plan.
 * Layer 6 of the course: the system proposes, YOU decide.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowDownRight, Check, Clock, FastForward, Pencil, RefreshCw, ScanSearch, ShieldAlert, X } from "lucide-react";
import { useDashboard } from "@/components/data";
import { PageHeader } from "@/components/shell";
import { CandleChart, ChartLegend } from "@/components/charts";
import { Button, Card, Dialog, Empty, Field, Pill, SectionTitle, Skeleton, api, cx, toast, ICON } from "@/components/ui";
import { STRATEGY_NAMES, type Plan } from "@/lib/engine/types";
import { dateLabel, int, money, money0, pct, price, timeET, tone } from "@/lib/format";

const STATUS: Record<Plan["status"], { label: string; tone: "accent" | "up" | "down" | "neutral" | "warn" }> = {
  pending: { label: "Waiting for you", tone: "accent" },
  approved: { label: "Approved · order working", tone: "up" },
  filled: { label: "Filled", tone: "up" },
  rejected: { label: "Rejected", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
  blocked: { label: "Blocked by risk", tone: "warn" },
  vetoed: { label: "Rejected by AI check", tone: "down" },
};

export default function Today() {
  const { data, loading, refresh } = useDashboard();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<"waiting" | "all">("waiting");
  const [busy, setBusy] = useState<string | null>(null);

  const plans = data?.plans ?? [];
  const waiting = plans.filter((p) => p.status === "pending");
  const list = filter === "waiting" ? waiting : plans;
  const current = plans.find((p) => p.id === selected) ?? list[0] ?? plans[0] ?? null;

  useEffect(() => { if (filter === "waiting" && !waiting.length && plans.length) setFilter("all"); }, [filter, waiting.length, plans.length]);

  async function advance(minutes: number) {
    setBusy("advance");
    try { await api("/api/demo/advance", "POST", { minutes }); await refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }

  if (loading && !data) return <TodaySkeleton />;
  if (!data) return null;
  const a = data.account;
  const trades = a.tradesToday;

  return (
    <div className="rise">
      <PageHeader
        serif
        title="Today's plans"
        sub={<>{dateLabel(data.clock.date)} · <span className="tnum">{data.clock.label}</span> ET · {waiting.length ? `${waiting.length} waiting for you` : "nothing waiting right now"}{data.mode === "demo" && <> · <span className="text-accent-2/90">demo data</span></>}</>}
        action={data.mode === "demo" ? (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => advance(30)} disabled={!!busy || data.demo.sessionOver}>+30 min</Button>
            <Button size="sm" onClick={() => advance(5)} loading={busy === "advance"} disabled={data.demo.sessionOver} icon={<FastForward {...ICON} />}>{data.demo.sessionOver ? "Session over" : "Next candle"}</Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={refresh} icon={<RefreshCw {...ICON} />}>Refresh</Button>
        )}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <MiniStat label="Paper equity" value={money(a.equity)} />
        <MiniStat label="Today" value={money(a.realizedToday + a.unrealized, true)} cls={tone(a.realizedToday + a.unrealized)} />
        <MiniStat label="Daily loss room" value={money0(Math.max(0, a.dailyLossLimit + Math.min(0, a.realizedToday)))} sub={`limit ${money0(a.dailyLossLimit)}`} />
        <MiniStat label="Trades today" value={`${trades} / ${data.settings.rules.maxTradesPerDay}`} sub={`${a.openPositions} open`} />
      </div>

      <div className="grid lg:grid-cols-[360px_1fr] gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Card pad={false}>
            <div className="flex items-center justify-between px-5 pt-4 pb-3">
              <h2 className="text-[13px] font-medium text-text-2">Trade plans</h2>
              <div className="flex text-[12px] rounded-[8px] bg-surface-2 border border-line-strong p-0.5">
                {(["waiting", "all"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)} className={cx("px-2.5 h-6 rounded-[6px] transition-colors", filter === f ? "bg-surface-3 text-text" : "text-text-3 hover:text-text-2")}>
                    {f === "waiting" ? `Waiting ${waiting.length}` : `All ${plans.length}`}
                  </button>
                ))}
              </div>
            </div>
            {list.length ? (
              <ul className="px-2 pb-2 flex flex-col gap-1">
                {list.map((p) => <PlanRow key={p.id} plan={p} now={data.clock.now} active={current?.id === p.id} onClick={() => setSelected(p.id)} />)}
              </ul>
            ) : (
              <Empty icon={<ScanSearch {...ICON} />} title="No setups right now"
                body={data.mode === "demo" ? "The team checks every 5-minute candle. Move the demo clock forward to see what it finds." : "The team checks every 5-minute candle. Waiting for a setup is part of the job."}
                action={data.mode === "demo" && !data.demo.sessionOver ? <Button size="sm" onClick={() => advance(5)} icon={<FastForward {...ICON} />}>Next candle</Button> : undefined} />
            )}
          </Card>
          <div className="hidden lg:block"><Watchlist /></div>
        </div>

        {current ? <PlanDetail key={current.id} plan={current} /> : (
          <Card><Empty icon={<ScanSearch {...ICON} />} title="No plans yet today" body="When a setup passes every rule, its plan shows up here with a chart, the reasons, and the exact risk." /></Card>
        )}
        <div className="lg:hidden"><Watchlist /></div>
      </div>
    </div>
  );
}

function MiniStat({ label, value, sub, cls }: { label: string; value: string; sub?: string; cls?: string }) {
  return (
    <div className="card px-4 py-3 min-w-0">
      <div className="text-xs text-text-3">{label}</div>
      <div className={cx("num text-[17px] mt-0.5 font-medium truncate", cls)}>{value}</div>
      {sub && <div className="text-[11.5px] text-text-3 truncate">{sub}</div>}
    </div>
  );
}

function minutesLeft(p: Plan, now: number) {
  return Math.max(0, Math.round((p.expiresAt - now) / 60000));
}

function PlanRow({ plan, now, active, onClick }: { plan: Plan; now: number; active: boolean; onClick: () => void }) {
  const s = plan.setup;
  const long = s.side === "long";
  return (
    <li>
      <button onClick={onClick} className={cx("w-full text-left rounded-[10px] px-3 py-3 border transition-[background,border-color] duration-150", active ? "bg-white/[.045] border-line-strong" : "border-transparent hover:bg-white/[.025]")}>
        <div className="flex items-center gap-2">
          <span className={cx("size-6 rounded-[7px] grid place-items-center", long ? "bg-[var(--up-soft)] text-up" : "bg-[var(--down-soft)] text-down")}>
            {long ? <ArrowUpRight size={14} strokeWidth={1.75} /> : <ArrowDownRight size={14} strokeWidth={1.75} />}
          </span>
          <span className="num text-[14px] font-medium">{s.symbol}</span>
          <span className="text-[12.5px] text-text-3 truncate">{STRATEGY_NAMES[s.strategy]}</span>
          <span className="ml-auto num text-[12.5px] text-text-2">{price(s.trigger)}</span>
        </div>
        <div className="flex items-center gap-2 mt-2 pl-8 text-[12px] text-text-3">
          {plan.status === "pending" ? (
            <span className="flex items-center gap-1 text-accent-2"><Clock size={12} strokeWidth={1.75} /> {minutesLeft(plan, now)} min left</span>
          ) : <span>{STATUS[plan.status].label}</span>}
          <span>·</span><span className="num">{plan.risk.rr.toFixed(1)}R target</span>
          <span>·</span><span className="tnum">{timeET(s.foundAt)}</span>
        </div>
      </button>
    </li>
  );
}

function PlanDetail({ plan }: { plan: Plan }) {
  const { data, refresh } = useDashboard();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [editing, setEditing] = useState(false);
  const s = plan.setup, r = plan.risk;
  const chart = data?.candles[s.symbol];
  const candles = chart?.today ?? [];
  const long = s.side === "long";
  const marketOpen = data?.clock.marketOpen ?? false;
  const levels = useMemo(() => [
    { price: s.trigger, label: "Entry", tone: "accent" as const },
    { price: s.stop, label: "Stop", tone: "down" as const },
    { price: s.target, label: "Target", tone: "up" as const },
  ], [s.trigger, s.stop, s.target]);

  async function act(action: "approve" | "reject", change?: Record<string, number>) {
    setBusy(action);
    try {
      await api(`/api/plans/${plan.id}`, "POST", { action, ...change });
      toast.ok(action === "approve" ? `Approved. Paper order working: fills if ${s.symbol} trades ${long ? "above" : "below"} ${price(s.trigger)}.` : "Rejected. Skipping a trade is a decision too.");
      setEditing(false);
      await refresh();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }

  return (
    <Card pad={false} className="min-w-0 rise">
      <div className="px-5 md:px-6 pt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="num text-[22px] font-semibold tracking-[-0.02em]">{s.symbol}</h2>
        <Pill tone={long ? "up" : "down"}>{long ? "Long" : "Short"}</Pill>
        <span className="text-sm text-text-2">{STRATEGY_NAMES[s.strategy]}</span>
        <span className="text-[13px] text-text-3">found <span className="tnum">{timeET(s.foundAt)}</span></span>
        <div className="ml-auto"><Pill tone={STATUS[plan.status].tone} dot>{STATUS[plan.status].label}</Pill></div>
      </div>

      <div className="px-3 md:px-4 pt-3">
        {candles.length ? <CandleChart candles={candles} context={chart?.prev} levels={levels} markTime={s.foundAt - 5 * 60000} /> : <Skeleton className="h-[280px] mx-2" />}
      </div>
      <div className="px-5 md:px-6 pb-1"><ChartLegend levels /></div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-[var(--line)] border-y border-line mt-4">
        <Cell label="Entry trigger" value={price(s.trigger)} sub={long ? "buy stop, above" : "sell stop, below"} accent />
        <Cell label="Stop" value={price(s.stop)} sub={`${pct(Math.abs(s.trigger - s.stop) / s.trigger * 100, 2)} away`} cls="text-down" />
        <Cell label="Target" value={price(s.target)} sub={`${r.rr.toFixed(1)}x the risk`} cls="text-up" />
        <Cell label="Size" value={`${int(r.shares)} sh`} sub={`max loss ${money(r.riskDollars)}`} />
      </div>

      <div className="px-5 md:px-6 py-5 grid md:grid-cols-3 gap-5">
        <Explain title="Why it's here" body={plan.explanation.why} />
        <Explain title="What proves it wrong" body={plan.explanation.invalidation} />
        <Explain title="Your risk, plainly" body={plan.explanation.plainRisk} />
      </div>
      <ReviewLine plan={plan} />
      <div className="px-5 md:px-6 -mt-2 pb-4 text-[11.5px] text-text-3">
        Written by {plan.explanation.author}. Numbers come from the code, not the AI.{plan.modified && " · You modified this plan."}
      </div>

      {(r.blockers.length > 0 || r.notes.length > 0) && (
        <div className="mx-5 md:mx-6 mb-4 card-2 px-4 py-3 text-[13px] flex gap-3">
          <ShieldAlert {...ICON} className={r.blockers.length ? "text-warn shrink-0 mt-0.5" : "text-text-3 shrink-0 mt-0.5"} />
          <div className="space-y-1">
            {r.blockers.map((b) => <p key={b} className="text-warn">{b}</p>)}
            {r.notes.map((n) => <p key={n} className="text-text-2">{n}</p>)}
          </div>
        </div>
      )}

      <div className="border-t border-line px-5 md:px-6 py-4 flex flex-wrap items-center gap-2">
        {plan.status === "pending" ? (
          <>
            <Button variant="primary" className="w-full sm:w-auto" onClick={() => act("approve")} loading={busy === "approve"} disabled={!marketOpen || !!busy} icon={<Check {...ICON} />}>
              Approve plan · {int(r.shares)} shares
            </Button>
            <Button onClick={() => setEditing(true)} disabled={!marketOpen || !!busy} icon={<Pencil {...ICON} />}>Modify</Button>
            <Button variant="ghost" onClick={() => act("reject")} loading={busy === "reject"} disabled={!!busy} icon={<X {...ICON} />}>Reject</Button>
            <span className="w-full sm:w-auto sm:ml-auto text-[12px] text-text-3">{marketOpen ? <>Expires at <span className="tnum">{timeET(plan.expiresAt)}</span> ET if you don't decide</> : "Market's closed. Plans can be approved 9:30 AM to 4:00 PM ET."}</span>
          </>
        ) : (
          <p className="text-[13px] text-text-2">
            {plan.status === "approved" && <>Paper order working. It fills only if {s.symbol} trades {long ? "above" : "below"} <span className="num">{price(s.trigger)}</span> before <span className="tnum">{timeET(plan.expiresAt)}</span>.</>}
            {plan.status === "filled" && <>Filled. Track it on <Link href="/positions" className="text-accent-2 hover:underline">Positions</Link>.</>}
            {plan.status === "rejected" && "You passed on this one. Skipping is a valid decision."}
            {plan.status === "expired" && "Expired: no decision or no fill within 15 minutes of the setup."}
            {plan.status === "blocked" && "The Risk Manager blocked this one, so it can't be approved. The reason is above."}
            {plan.status === "vetoed" && `${plan.review?.author ?? "The AI check"} rejected this one, so it can't be taken. The reason is above.`}
          </p>
        )}
        {plan.broker && (
          <span className="w-full flex flex-wrap items-center gap-2 text-[12px] text-text-3">
            <Pill tone={plan.broker.error && plan.broker.status === "error" ? "down" : plan.broker.status === "filled" ? "up" : "neutral"} dot>Alpaca paper · {plan.broker.status}</Pill>
            {plan.broker.error && <span className="text-warn">{plan.broker.error}</span>}
            {plan.broker.exit && <span>Exit: {plan.broker.exit.reason ?? plan.broker.exit.status}{plan.broker.exit.price ? ` at ${price(plan.broker.exit.price)}` : ""}</span>}
          </span>
        )}
      </div>

      <ModifyDialog open={editing} onClose={() => setEditing(false)} plan={plan} busy={busy === "approve"} onSubmit={(c) => act("approve", c)} />
    </Card>
  );
}

function Cell({ label, value, sub, cls, accent }: { label: string; value: string; sub?: string; cls?: string; accent?: boolean }) {
  return (
    <div className="bg-surface-1 px-5 py-3.5 min-w-0">
      <div className="text-[11.5px] text-text-3">{label}</div>
      <div className={cx("num text-[16px] mt-0.5 font-medium", accent && "text-accent-2", cls)}>{value}</div>
      {sub && <div className="text-[11.5px] text-text-3 truncate">{sub}</div>}
    </div>
  );
}

function Explain({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h3 className="text-[12px] font-medium text-text-3 uppercase tracking-[0.06em] mb-1.5">{title}</h3>
      <p className="text-[13.5px] leading-[21px] text-text-2">{body}</p>
    </div>
  );
}

function ModifyDialog({ open, onClose, plan, onSubmit, busy }: { open: boolean; onClose: () => void; plan: Plan; onSubmit: (c: Record<string, number>) => void; busy: boolean }) {
  const [stop, setStop] = useState(String(plan.setup.stop));
  const [target, setTarget] = useState(String(plan.setup.target));
  const [shares, setShares] = useState(String(plan.risk.shares));
  return (
    <Dialog open={open} onClose={onClose} title={`Modify ${plan.setup.symbol} plan`}>
      <p className="text-[13px] text-text-3 mb-4 leading-5">You can tighten the stop, move the target or trade smaller. The Risk Manager re-checks everything, and you can't go above your risk per trade.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stop"><input className="input" type="number" step="0.01" value={stop} onChange={(e) => setStop(e.target.value)} /></Field>
        <Field label="Target"><input className="input" type="number" step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <div className="col-span-2"><Field label="Shares" hint={`Max under your rules right now: ${int(plan.risk.shares)}`}><input className="input" type="number" step="1" min="1" value={shares} onChange={(e) => setShares(e.target.value)} /></Field></div>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={() => onSubmit({ stop: Number(stop), target: Number(target), shares: Math.floor(Number(shares)) })} icon={<Check {...ICON} />}>Approve modified plan</Button>
      </div>
    </Dialog>
  );
}

function Watchlist() {
  const { data } = useDashboard();
  if (!data) return null;
  return (
    <Card pad={false}>
      <div className="px-5 pt-4 pb-2"><SectionTitle hint="Market Analyst read, every 5 minutes">Watchlist</SectionTitle></div>
      <ul className="px-2 pb-2 -mt-2">
        {data.reads.map((r) => (
          <li key={r.symbol} className="flex items-center gap-3 px-3 py-2.5 rounded-[10px] hover:bg-white/[.02]">
            <span className="num text-[13.5px] font-medium w-14">{r.symbol}</span>
            <span className="text-[12px] text-text-3 flex-1 truncate">{r.summary}</span>
            <span className="text-right">
              <span className="block num text-[13px]">{price(r.price)}</span>
              <span className={cx("block num text-[11.5px]", tone(r.changePct))}>{pct(r.changePct, 2, true)}</span>
            </span>
          </li>
        ))}
        {!data.reads.length && <li className="px-3 py-4 text-[13px] text-text-3">No candles yet. The market opens at 9:30 AM ET.</li>}
      </ul>
    </Card>
  );
}

function TodaySkeleton() {
  return (
    <div>
      <Skeleton className="h-11 w-72 mb-3" /><Skeleton className="h-4 w-96 mb-8" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[74px]" />)}</div>
      <div className="grid lg:grid-cols-[360px_1fr] gap-4"><Skeleton className="h-[420px]" /><Skeleton className="h-[620px]" /></div>
    </div>
  );
}

/** The AI check on a plan: Claude (or the built-in rules) confirms or rejects it in one line. */
function ReviewLine({ plan }: { plan: Plan }) {
  const rv = plan.review;
  if (plan.status === "blocked" || (!rv && plan.status !== "pending" && !plan.auto)) return null;
  return (
    <div className="mx-5 md:mx-6 mb-4 card-2 px-4 py-3 text-[13px] flex flex-wrap items-center gap-x-3 gap-y-1">
      {rv ? (
        <>
          <Pill tone={rv.verdict === "confirm" ? "up" : "down"} dot>{rv.author} {rv.verdict === "confirm" ? "confirms" : "rejects"}</Pill>
          <span className="text-text-2 flex-1 min-w-[200px]">{rv.reason}</span>
          {rv.fallback && <span className="w-full text-[11.5px] text-warn">{rv.fallback} The built-in rules answered instead.</span>}
        </>
      ) : plan.status === "pending" ? (
        <><Pill tone="neutral" dot>AI check running</Pill><span className="text-text-3">The plan can be taken once the check answers (a few seconds).</span></>
      ) : null}
      {plan.auto && <Pill tone="accent">Taken by Autopilot</Pill>}
    </div>
  );
}
