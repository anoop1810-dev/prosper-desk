"use client";
/**
 * AGENT DESK · one job: watch your trading desk's agents work, live.
 * Primary action: decide on the plans that reach you.
 *
 *   swarm map   every agent and every hand-off between them, animated
 *   inspector   what one agent is doing, how long it took, its numbers
 *   feed        every message on the desk, newest first
 *   inbox       plans waiting for you (approve / reject)
 *   Alpaca      your Alpaca PAPER account as the bridge sees it
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Check, CircleAlert, Network, OctagonX, Pause, Play, Plug, RefreshCw, StepForward, X } from "lucide-react";
import { PageHeader } from "@/components/shell";
import { useDashboard } from "@/components/data";
import { AGENT_ICON, KIND_COLOR, STATE_COLOR, STATE_LABEL, SwarmMap } from "@/components/swarm";
import { Button, Card, Dialog, Empty, Pill, SectionTitle, Segmented, Skeleton, Stat, Toggle, api, cx, toast, ICON } from "@/components/ui";
import { AGENT, ROSTER, type AgentId, type DeskEvent } from "@/lib/agents/roster";
import type { DeskView } from "@/lib/desk";
import { STRATEGY_NAMES } from "@/lib/engine/types";
import { int, money, money0, price, rr, timeET, tone } from "@/lib/format";

const POLL_MS = 2500;
const PLAY_MS = 2600; // demo autoplay: one 5-minute candle every 2.6 s

// ── live feed from /api/desk ───────────────────────────────────────
function useDesk() {
  const [data, setData] = useState<DeskView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<DeskEvent[]>([]);
  const [incoming, setIncoming] = useState<DeskEvent[]>([]);
  const last = useRef(0);
  const first = useRef(true);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetch(`/api/desk?since=${last.current}`, { cache: "no-store" });
      if (res.status === 401) { window.location.href = "/login?next=/desk"; return; }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't load the desk.");
      const d = body as DeskView;
      if (d.lastEventId < last.current) { last.current = 0; setFeed([]); } // the server restarted: start the feed over
      if (d.events.length) {
        last.current = Math.max(last.current, ...d.events.map((e) => e.id));
        setFeed((f) => [...f, ...d.events].slice(-300));
        if (!first.current) setIncoming(d.events); // history from before you opened the page doesn't animate
      }
      first.current = false;
      setData(d); setError(null);
    } catch (e) {
      setError(e instanceof TypeError ? "Can't reach the app. Is the black window still open?" : (e as Error).message);
    } finally { busy.current = false; }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  return { data, error, feed, incoming, load };
}

export default function DeskPage() {
  const { data, error, feed, incoming, load } = useDesk();
  const { refresh } = useDashboard();
  const [selected, setSelected] = useState<AgentId>("you");
  const [playing, setPlaying] = useState(false);
  const [pauseOnPlan, setPauseOnPlan] = useState(true);
  const seenPlans = useRef<Set<string>>(new Set());

  const waiting = data?.plans.filter((p) => p.status === "pending") ?? [];

  // demo autoplay: move the demo clock forward one candle at a time.
  // Its own steady timer (polling must not reset it), reading the latest data through a ref.
  const latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    if (!playing) return;
    let stepping = false;
    const t = setInterval(async () => {
      const d = latest.current;
      if (stepping || !d) return;
      if (d.mode !== "demo") { setPlaying(false); return; }
      if (d.demoOver) { setPlaying(false); toast.info("The demo session is over. Reset the demo in Settings to replay it."); return; }
      stepping = true;
      try { await api("/api/demo/advance", "POST", { minutes: 5 }); await load(); }
      catch (e) { setPlaying(false); toast.error((e as Error).message); }
      finally { stepping = false; }
    }, PLAY_MS);
    return () => clearInterval(t);
  }, [playing, load]);

  // pause when a NEW plan reaches you (by id, so one expiring at the same moment can't hide it)
  const waitingKey = waiting.map((p) => p.id).join();
  useEffect(() => {
    const ids = new Set(waitingKey ? waitingKey.split(",") : []);
    const isNew = [...ids].some((id) => !seenPlans.current.has(id));
    if (playing && pauseOnPlan && isNew) {
      setPlaying(false); setSelected("you");
      toast.info("Paused: a new plan is waiting for your decision.");
    }
    seenPlans.current = ids;
  }, [waitingKey, playing, pauseOnPlan]);

  async function step() {
    try { await api("/api/demo/advance", "POST", { minutes: 5 }); await load(); } catch (e) { toast.error((e as Error).message); }
  }

  if (!data) {
    return (
      <div>
        <PageHeader title="Agent Desk" sub="Your trading desk, live." />
        {error ? (
          <Card><Empty icon={<CircleAlert {...ICON} />} title="Couldn't load the desk" body={error} action={<Button onClick={load} icon={<RefreshCw {...ICON} />}>Try again</Button>} /></Card>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[84px]" />)}</div>
            <Skeleton className="h-[520px]" />
          </>
        )}
      </div>
    );
  }

  const b = data.broker;
  const agents = data.agents;
  const busyCount = agents.filter((a) => a.state === "working").length;

  return (
    <div className="rise">
      <PageHeader
        title="Agent Desk"
        sub={<>{ROSTER.length} agents · {data.mode === "demo" ? "demo data and demo clock" : "live Alpaca data, real New York time"} · {busyCount ? `${busyCount} working now` : "all caught up"}</>}
        action={data.mode === "demo" ? (
          <div className="flex flex-wrap items-center gap-2">
            <AutopilotSwitch on={data.autopilot} onChange={load} />
            <Button variant="ghost" size="sm" onClick={step} disabled={playing || data.demoOver} icon={<StepForward size={14} strokeWidth={1.75} />}>Next candle</Button>
            <Button size="sm" onClick={() => setPlaying((p) => !p)} disabled={data.demoOver} icon={playing ? <Pause size={14} strokeWidth={1.75} /> : <Play size={14} strokeWidth={1.75} />}>
              {playing ? "Pause session" : "Play session"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <AutopilotSwitch on={data.autopilot} onChange={load} />
            <Pill tone="up" dot>Live · next desk cycle {data.clock.nextCycleAt ? `in ${Math.max(0, Math.round((data.clock.nextCycleAt - Date.now()) / 1000))} s` : "now"}</Pill>
          </div>
        )}
      />

      {error && <Banner text={`${error} Showing the last update.`} />}
      {data.dataError && <Banner text={data.dataError} />}

      {/* the numbers that matter right now */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
        <Stat label="Desk cycles" value={int(data.cycle.count)} sub={data.cycle.lastMs != null ? `last took ${data.cycle.lastMs} ms` : "starting…"} />
        <Stat label="Market clock" value={<span className="tnum">{data.clock.label}</span>} sub={`ET · ${data.clock.marketOpen ? "market open" : "market closed"}${data.mode === "demo" ? " · demo" : ""}`} />
        <Stat label="Waiting for you" value={waiting.length} accent={waiting.length > 0} sub={waiting.length ? "decide below" : "nothing to decide"} />
        <Stat label="Paper desk today" value={money(data.account.realizedToday, true)} valueClass={tone(data.account.realizedToday)} sub={`${data.account.tradesToday}/${data.account.maxTrades} trades · ${money0(data.account.unrealized, true)} open`} />
        <Stat label="Daily loss room" value={money0(Math.max(0, data.account.dailyLossLimit + Math.min(0, data.account.realizedToday)))} sub={`of ${money0(data.account.dailyLossLimit)} limit`} />
        <Stat label="Alpaca paper equity" value={b.account ? money0(b.account.equity) : "—"} valueClass={b.account ? undefined : "text-text-3"} sub={b.account ? <span className={tone(b.account.dayPnl)}>{money(b.account.dayPnl, true)} today</span> : b.keys ? "connecting…" : "not connected"} />
      </div>

      {/* swarm + inspector */}
      <div className="grid xl:grid-cols-[1fr_340px] gap-4 mb-4">
        <Card pad={false} className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
            <SectionTitle hint="Every line is a hand-off. Dots are messages moving between agents right now. Tap an agent to inspect it.">Desk map</SectionTitle>
            <Legend />
          </div>
          <div className="px-2 md:px-4 pb-2">
            <SwarmMap agents={agents} incoming={incoming} selected={selected} onSelect={setSelected}
              hub={{ title: "Desk cycle", line1: `#${int(data.cycle.count)}`, line2: `${data.clock.label} ET${data.mode === "demo" ? " · demo" : ""}` }} />
          </div>
        </Card>
        <Inspector id={selected} data={data} feed={feed} onPick={setSelected} />
      </div>

      {/* feed + inbox */}
      <div className="grid lg:grid-cols-[1fr_400px] gap-4 mb-4">
        <Feed feed={feed} selected={selected} />
        <Inbox data={data} onDone={async () => { await load(); refresh(); }} pauseOnPlan={pauseOnPlan} setPauseOnPlan={setPauseOnPlan} />
      </div>

      <AlpacaPanel data={data} onChange={load} />

      <p className="text-xs text-text-3 mt-6">Paper trading only · Not financial advice · The Alpaca Bridge only ever talks to Alpaca&apos;s paper (practice) address.</p>
    </div>
  );
}

function Banner({ text }: { text: string }) {
  return <div className="mb-4 card-2 border-[rgba(245,181,68,.3)] px-4 py-3 flex items-center gap-3 text-[13px] text-warn fade"><CircleAlert {...ICON} className="shrink-0" /><span>{text}</span></div>;
}

function Legend() {
  const items: [string, string][] = [["Ready", STATE_COLOR.idle], ["Working", STATE_COLOR.working], ["Waiting on you", STATE_COLOR.waiting], ["Problem", STATE_COLOR.error], ["Off", STATE_COLOR.off]];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-text-3 mb-4">
      {items.map(([l, c]) => <span key={l} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: c }} />{l}</span>)}
    </div>
  );
}

// ── one agent, up close ──────────────────────────────────────────────
function ago(ms: number | null) {
  if (!ms) return "never";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
}

function Inspector({ id, data, feed, onPick }: { id: AgentId; data: DeskView; feed: DeskEvent[]; onPick: (id: AgentId) => void }) {
  const def = AGENT[id];
  const s = data.agents.find((a) => a.id === id)!;
  const Icon = AGENT_ICON[id];
  const recent = feed.filter((e) => e.from === id || e.to === id).slice(-6).reverse();
  const metrics = Object.entries(s.metrics);
  return (
    <Card className="flex flex-col min-w-0">
      <div className="flex items-start gap-3">
        <span className="size-10 shrink-0 rounded-[10px] card-2 grid place-items-center"><Icon {...ICON} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-medium">{def.name}</h3>
            <Pill tone={s.state === "error" ? "down" : s.state === "waiting" ? "warn" : s.state === "working" ? "accent" : s.state === "off" ? "neutral" : "up"} dot>{STATE_LABEL[s.state]}</Pill>
          </div>
          <p className="text-[12px] text-text-3 mt-0.5">Layer {def.layer} · <span className="font-mono text-[11px]">{def.code}</span></p>
        </div>
      </div>
      <p className="text-[13px] text-text-2 leading-5 mt-3">{def.role}</p>
      <div className="card-2 px-3 py-2.5 mt-3 text-[13px] leading-5">{s.note}</div>

      <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
        {[["Runs", int(s.runs)], ["Last job", s.lastMs != null ? `${s.lastMs} ms` : "—"], ["Errors", int(s.errors)]].map(([k, v]) => (
          <div key={k} className="card-2 py-2"><dt className="text-[11px] text-text-3">{k}</dt><dd className="num text-[14px] mt-0.5">{v}</dd></div>
        ))}
      </dl>
      <p className="text-[11.5px] text-text-3 mt-2">Last run {ago(s.lastRunAt)}{s.avgMs != null ? ` · average ${s.avgMs} ms` : ""}</p>

      {metrics.length > 0 && (
        <dl className="mt-3 divide-y divide-[var(--line)] text-[12.5px]">
          {metrics.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-text-3">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd className="num text-text-2 truncate">{typeof v === "number" ? int(v) : v}</dd></div>
          ))}
        </dl>
      )}

      <div className="mt-4 text-[12px] text-text-3 mb-1.5">Latest from this agent</div>
      {recent.length ? (
        <ul className="space-y-1.5">
          {recent.map((e) => <li key={e.id} className="text-[12.5px] leading-[18px] text-text-2"><span className="tnum text-text-3 mr-1.5">{timeET(e.at)}</span>{e.text}</li>)}
        </ul>
      ) : <p className="text-[12.5px] text-text-3">Nothing yet since you opened the desk.</p>}

      <div className="mt-auto pt-4 flex flex-wrap gap-1.5">
        {ROSTER.map((a) => {
          const I = AGENT_ICON[a.id];
          const st = data.agents.find((x) => x.id === a.id)!.state;
          return (
            <button key={a.id} onClick={() => onPick(a.id)} title={a.name} aria-label={a.name}
              className={cx("relative size-8 rounded-[8px] grid place-items-center border transition-colors", a.id === id ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent-2" : "border-line-strong text-text-2 hover:text-text hover:bg-white/[.04]")}>
              <I size={14} strokeWidth={1.75} />
              <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-[var(--bg)]" style={{ background: STATE_COLOR[st] }} />
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// ── the desk feed ────────────────────────────────────────────────────
type FeedFilter = "all" | "trades" | "problems" | "agent";
function Feed({ feed, selected }: { feed: DeskEvent[]; selected: AgentId }) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const shown = useMemo(() => {
    const f = feed.filter((e) =>
      filter === "all" ? true
        : filter === "trades" ? ["fill", "exit", "decision"].includes(e.kind)
          : filter === "problems" ? e.kind === "warn" || e.kind === "error"
            : e.from === selected || e.to === selected);
    return f.slice(-120).reverse();
  }, [feed, filter, selected]);
  const newest = feed.length ? feed[feed.length - 1].id : 0;

  return (
    <Card pad={false} className="min-w-0 flex flex-col">
      <div className="px-5 pt-4 flex flex-wrap items-start justify-between gap-3">
        <SectionTitle hint="Every message the agents sent, newest first.">Desk feed</SectionTitle>
        <Segmented value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, { value: "trades", label: "Trades" }, { value: "problems", label: "Problems" }, { value: "agent", label: AGENT[selected].name.split(" ·")[0] }]} />
      </div>
      {shown.length ? (
        <ol className="max-h-[440px] overflow-y-auto px-3 pb-3" aria-live="polite">
          {shown.map((e) => {
            const I = AGENT_ICON[e.from];
            return (
              <li key={e.id} className={cx("flex gap-3 px-2 py-2 rounded-[8px] text-[13px] leading-5", e.id > newest - 3 && "feed-in")}>
                <span className="tnum text-[11.5px] text-text-3 w-[58px] shrink-0 pt-px">{timeET(e.at)}</span>
                <span className="shrink-0 mt-[3px] size-1.5 rounded-full" style={{ background: KIND_COLOR[e.kind] }} />
                <span className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-text-2 font-medium mr-1.5">
                    <I size={13} strokeWidth={1.75} />{AGENT[e.from].name}
                    {e.to && <><ArrowRight size={12} strokeWidth={1.75} className="text-text-3" />{AGENT[e.to].name}</>}
                  </span>
                  <span className={cx(e.kind === "error" ? "text-down" : e.kind === "warn" ? "text-warn" : "text-text-2")}>{e.text}</span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <Empty icon={<Network {...ICON} />} title="Quiet desk" body={filter === "all" ? "Messages appear here as the agents work. On demo data, press Play session to move the clock." : "Nothing matches this filter yet."} />
      )}
    </Card>
  );
}

// ── plans waiting for you ────────────────────────────────────────────
function Inbox({ data, onDone, pauseOnPlan, setPauseOnPlan }: { data: DeskView; onDone: () => Promise<void>; pauseOnPlan: boolean; setPauseOnPlan: (v: boolean) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const pending = data.plans.filter((p) => p.status === "pending");
  const others = data.plans.filter((p) => p.status !== "pending").slice(0, 5);

  async function act(id: string, action: "approve" | "reject") {
    setBusy(id + action);
    try {
      const r = await api<{ broker: { status: string; error?: string } | null }>(`/api/plans/${id}`, "POST", { action });
      if (action === "approve") {
        toast.ok(r.broker && r.broker.status !== "error" ? `Approved. Paper order working, and mirrored to Alpaca paper (${r.broker.status}).` : "Approved. Paper order working.");
        if (r.broker?.status === "error") toast.error(`Alpaca: ${r.broker.error}`);
      } else toast.ok("Rejected. Skipping a trade is a decision too.");
      await onDone();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <Card className="min-w-0 flex flex-col">
      <SectionTitle hint={data.autopilot ? "Autopilot is on: plans the AI check confirms are taken without asking." : "Nothing trades until you say so."} action={<Link href="/" className="text-[12px] text-accent-2 hover:underline whitespace-nowrap">Full plans on Today</Link>}>Your decisions</SectionTitle>
      {pending.length ? (
        <ul className="space-y-3">
          {pending.map((p) => (
            <li key={p.id} className="card-2 p-3.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium">{p.symbol}</span>
                <Pill tone={p.side === "long" ? "up" : "down"}>{p.side}</Pill>
                <span className="text-[12px] text-text-3">{STRATEGY_NAMES[p.strategy]}</span>
                <span className="ml-auto text-[11.5px] text-text-3 tnum">until {timeET(p.expiresAt)} ET</span>
              </div>
              <div className="grid grid-cols-4 gap-2 mt-2.5 text-[12px]">
                {[["Entry", price(p.trigger)], ["Stop", price(p.stop)], ["Target", price(p.target)], ["Risk", money0(p.riskDollars)]].map(([k, v]) => (
                  <div key={k}><div className="text-text-3">{k}</div><div className="num text-text">{v}</div></div>
                ))}
              </div>
              <p className="text-[12.5px] text-text-2 leading-5 mt-2 line-clamp-2">{p.why}</p>
              <div className="flex gap-2 mt-3">
                <Button variant="primary" size="sm" onClick={() => act(p.id, "approve")} loading={busy === p.id + "approve"} disabled={!data.clock.marketOpen || !!busy} icon={<Check size={14} strokeWidth={1.75} />}>Approve · {int(p.shares)} sh</Button>
                <Button variant="ghost" size="sm" onClick={() => act(p.id, "reject")} loading={busy === p.id + "reject"} disabled={!!busy} icon={<X size={14} strokeWidth={1.75} />}>Reject</Button>
                <span className="ml-auto self-center text-[11.5px] text-text-3">{rr(p.rr, false)} reward</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={<Check {...ICON} />} title="Nothing waiting for you" body="When the Risk Manager clears a setup, the plan lands here. You have 15 minutes to decide." />
      )}

      {others.length > 0 && (
        <div className="mt-4">
          <div className="text-[12px] text-text-3 mb-1.5">Earlier today</div>
          <ul className="divide-y divide-[var(--line)] text-[12.5px]">
            {others.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5">
                <span className="font-medium w-12">{p.symbol}</span>
                <span className="text-text-3 truncate flex-1">{p.status === "blocked" ? p.blocker : STRATEGY_NAMES[p.strategy]}</span>
                {p.broker && <Pill tone={p.broker.status === "error" ? "down" : "neutral"}>Alpaca · {p.broker.status}</Pill>}
                <Pill tone={p.status === "filled" ? "up" : p.status === "approved" ? "accent" : "neutral"}>{p.status}</Pill>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.mode === "demo" && (
        <div className="mt-auto pt-3 border-t border-line">
          <Toggle checked={pauseOnPlan} onChange={setPauseOnPlan} label="Pause the session when a plan reaches me" hint="So a plan never expires while you're watching the map." />
        </div>
      )}
    </Card>
  );
}

// ── your Alpaca paper account ────────────────────────────────────────
function AlpacaPanel({ data, onChange }: { data: DeskView; onChange: () => Promise<void> }) {
  const b = data.broker;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function toggle(enabled: boolean) {
    setBusy(true);
    try { await api("/api/broker", "POST", { enabled }); toast.ok(enabled ? "Approved plans now go to your Alpaca paper account too." : "Alpaca mirroring is off."); await onChange(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function flatten() {
    setBusy(true);
    try { await api("/api/broker/flatten", "POST", { confirm: "FLATTEN" }); toast.ok("Done. Every Alpaca paper order was cancelled and every position closed."); setConfirm(false); await onChange(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const statusPill = !b.keys ? <Pill>Not connected</Pill>
    : b.error ? <Pill tone="down" dot>Problem</Pill>
      : b.active ? <Pill tone="up" dot>Linked · mirroring your approvals</Pill>
        : <Pill tone="warn" dot>Connected · sending is off</Pill>;

  return (
    <Card>
      <SectionTitle hint="Alpaca's practice account. Fake money, real order handling. The bridge can only reach paper-api.alpaca.markets." action={statusPill}>Alpaca paper account</SectionTitle>

      {!b.keys ? (
        <Empty icon={<Plug {...ICON} />} title="Connect your Alpaca paper account"
          body="Make a free account at alpaca.markets, switch to Paper Trading, generate API keys, then paste them in Settings → Keys. The same keys turn on live market data."
          action={<Link href="/settings#keys"><Button icon={<Plug {...ICON} />}>Add Alpaca keys</Button></Link>} />
      ) : (
        <>
          {b.error && <div className="mb-4 card-2 px-4 py-3 text-[13px] text-down flex gap-3"><CircleAlert {...ICON} className="shrink-0 mt-0.5" />{b.error}</div>}
          <div className="grid lg:grid-cols-[300px_1fr_1fr] gap-5">
            <div>
              {b.account ? (
                <dl className="grid grid-cols-2 gap-2">
                  {[["Account", b.account.number], ["Status", b.account.status.toLowerCase()], ["Equity", money0(b.account.equity)], ["Today", money(b.account.dayPnl, true)], ["Buying power", money0(b.account.buyingPower)], ["Cash", money0(b.account.cash)]].map(([k, v]) => (
                    <div key={k} className="card-2 px-3 py-2"><dt className="text-[11px] text-text-3">{k}</dt><dd className={cx("num text-[13.5px] mt-0.5 truncate", k === "Today" && b.account && tone(b.account.dayPnl))}>{v}</dd></div>
                  ))}
                </dl>
              ) : <Skeleton className="h-[150px]" />}
              <div className="mt-2 border-t border-line">
                <Toggle checked={b.enabled} onChange={(v) => !busy && toggle(v)} label="Send approved plans to my Alpaca paper account" hint="Practice account only. No real money. Off = the internal paper desk only." />
              </div>
              {b.enabled && data.mode === "demo" && <p className="text-[12px] text-warn">Demo prices are showing, so nothing is sent until live data works.</p>}
              <Button variant="danger" size="sm" className="mt-3" onClick={() => setConfirm(true)} disabled={busy} icon={<OctagonX size={14} strokeWidth={1.75} />}>Flatten Alpaca paper account</Button>
              {b.syncedAt && <p className="text-[11.5px] text-text-3 mt-2">Checked {ago(b.syncedAt)}</p>}
            </div>

            <div className="min-w-0">
              <div className="text-[12px] text-text-3 mb-2">Positions</div>
              {b.positions.length ? (
                <table className="w-full text-[12.5px]">
                  <thead><tr className="text-text-3 text-left"><th className="font-normal pb-1.5">Symbol</th><th className="font-normal pb-1.5 text-right">Qty</th><th className="font-normal pb-1.5 text-right">Avg</th><th className="font-normal pb-1.5 text-right">Last</th><th className="font-normal pb-1.5 text-right">P&amp;L</th></tr></thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {b.positions.map((p) => (
                      <tr key={p.symbol}><td className="py-1.5 font-medium">{p.symbol} <span className="text-text-3 font-normal">{p.side}</span></td><td className="num text-right">{int(p.qty)}</td><td className="num text-right">{price(p.avg)}</td><td className="num text-right">{price(p.price)}</td><td className={cx("num text-right", tone(p.pnl))}>{money(p.pnl, true)}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-[12.5px] text-text-3 card-2 px-3 py-6 text-center">Flat. No positions on the paper account.</p>}
            </div>

            <div className="min-w-0">
              <div className="text-[12px] text-text-3 mb-2">Recent orders</div>
              {b.orders.length ? (
                <ul className="divide-y divide-[var(--line)] text-[12.5px] max-h-[260px] overflow-y-auto">
                  {b.orders.slice(0, 15).map((o) => (
                    <li key={o.id} className="flex items-center gap-2 py-1.5">
                      <span className="font-medium w-12">{o.symbol}</span>
                      <span className={o.side === "buy" ? "text-up" : "text-down"}>{o.side}</span>
                      <span className="num text-text-2">{int(o.qty)}</span>
                      <span className="text-text-3 truncate">{o.type}{o.cls !== "simple" ? ` · ${o.cls}` : ""}{o.filledAvg ? ` @ ${price(o.filledAvg)}` : o.stop ? ` @ ${price(o.stop)}` : ""}</span>
                      {o.ours && <Pill tone="accent" className="ml-auto">desk</Pill>}
                      <Pill tone={o.status === "filled" ? "up" : o.status === "rejected" ? "down" : "neutral"} className={o.ours ? "" : "ml-auto"}>{o.status}</Pill>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[12.5px] text-text-3 card-2 px-3 py-6 text-center">No orders yet. Approved plans show up here once sending is on.</p>}
            </div>
          </div>
        </>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Flatten the Alpaca paper account?">
        <p className="text-[13px] text-text-2 leading-5">This cancels every open order and closes every position on your Alpaca <b>paper</b> account, including any you placed yourself on Alpaca&apos;s site. It doesn&apos;t touch the internal paper desk. No real money is involved.</p>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={flatten} loading={busy} icon={<OctagonX {...ICON} />}>Flatten everything</Button>
        </div>
      </Dialog>
    </Card>
  );
}

// ── Autopilot: take confirmed plans without asking (paper only) ──────
function AutopilotSwitch({ on, onChange }: { on: boolean; onChange: () => Promise<void> }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  async function set(enabled: boolean) {
    setBusy(true);
    try {
      await api("/api/autopilot", "POST", enabled ? { enabled, confirm: "AUTOPILOT" } : { enabled });
      toast.ok(enabled ? "Autopilot on. Confirmed plans are taken without asking. Paper only." : "Autopilot off. Plans wait for you again.");
      setAsk(false); await onChange();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <Button size="sm" variant={on ? "secondary" : "ghost"} onClick={() => (on ? set(false) : setAsk(true))} loading={busy}
        icon={<Bot size={14} strokeWidth={1.75} className={on ? "text-accent-2" : ""} />}>
        {on ? "Autopilot on · turn off" : "Autopilot off"}
      </Button>
      <Dialog open={ask} onClose={() => setAsk(false)} title="Turn on Autopilot?">
        <div className="space-y-3 text-[13px] text-text-2 leading-5">
          <p>The desk will take plans <b>without asking you</b>, as long as all of these hold:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>The Risk Manager passes it, when it&apos;s found and again at the moment it&apos;s taken: risk per trade, daily loss limit, trade cap, open positions, no leverage.</li>
            <li>The AI check confirms it (Claude, or the built-in rules when Claude is unavailable).</li>
            <li>The market is open and live data is working.</li>
          </ul>
          <p>Orders go to the internal paper desk and, if turned on, your Alpaca <b>paper</b> account. No real money. You can turn it off any time; open trades keep their stops and targets.</p>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" onClick={() => setAsk(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => set(true)} loading={busy} icon={<Bot {...ICON} />}>Turn on Autopilot</Button>
        </div>
      </Dialog>
    </>
  );
}
