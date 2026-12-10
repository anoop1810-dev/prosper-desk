"use client";
/** JOURNAL · one job: learn from your closed trades. One primary action: Run AI review. */
import { useMemo, useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { useDashboard } from "@/components/data";
import { PageHeader } from "@/components/shell";
import { TradesTable } from "@/components/trades-table";
import { Button, Card, Dialog, Empty, SectionTitle, Skeleton, Stat, Toggle, api, cx, toast, ICON } from "@/components/ui";
import { computeStats } from "@/lib/engine/backtest";
import { STRATEGY_NAMES, type StrategyId, type Trade } from "@/lib/engine/types";
import { dateLabel, money, pct, rr, timeET, tone } from "@/lib/format";

export default function Journal() {
  const { data, loading, refresh } = useDashboard();
  const realCount = data?.trades.filter((t) => !t.demo).length ?? 0;
  const [includeDemo, setIncludeDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [noteFor, setNoteFor] = useState<Trade | null>(null);

  const trades = useMemo(() => (data?.trades ?? []).filter((t) => includeDemo || !t.demo), [data, includeDemo]);
  const stats = useMemo(() => computeStats(trades, data?.settings.rules.accountSize ?? 0), [trades, data]);

  async function review() {
    setBusy(true);
    try {
      const r = await api<{ warning: string | null }>("/api/review", "POST", { includeDemo });
      if (r.warning) toast.error(`${r.warning} Used the built-in rules instead.`); else toast.ok("Review ready.");
      await refresh();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  if (loading && !data) return <div><Skeleton className="h-8 w-40 mb-8" /><div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[92px]" />)}</div><Skeleton className="h-[420px]" /></div>;
  if (!data) return null;
  const latest = data.reviews[0];

  return (
    <div className="rise">
      <PageHeader title="Journal" sub="Every closed paper trade, what worked, and one thing to change."
        action={<Button variant="primary" onClick={review} loading={busy} disabled={!trades.length} icon={<Sparkles {...ICON} />}>Run AI review</Button>} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 mb-4">
        <p className="text-[13px] text-text-3">{realCount ? `${realCount} of your trades` : "You haven't closed a trade yet"}{data.trades.length - realCount > 0 && ` · ${data.trades.length - realCount} made-up demo trades`}</p>
        <div className="w-full sm:w-56"><Toggle checked={includeDemo} onChange={setIncludeDemo} label="Include demo history" /></div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <Stat label="Trades" value={stats.trades.toLocaleString()} sub={`${stats.wins} wins · ${stats.losses} losses`} />
        <Stat label="Win rate" value={pct(stats.winRate * 100, 0)} />
        <Stat label="Average R" value={rr(stats.avgR)} valueClass={tone(stats.avgR)} sub="per trade" />
        <Stat label="Profit factor" value={stats.profitFactor === null ? "∞" : stats.profitFactor.toFixed(2)} sub="$ won ÷ $ lost" />
        <Stat className="col-span-2 lg:col-span-1" label="Total" value={money(stats.netPnl, true)} valueClass={tone(stats.netPnl)} sub={trades.length && trades.every((t) => t.demo) ? "made-up demo trades" : rr(stats.totalR) + " total"} />
      </div>

      <div className="grid lg:grid-cols-[1fr_1fr_1.3fr] gap-4 mb-6">
        <Card><SectionTitle hint="Total R by strategy">By strategy</SectionTitle><Bars trades={trades} by={(t) => STRATEGY_NAMES[t.strategy as StrategyId]} /></Card>
        <Card><SectionTitle hint="How trades ended">By exit</SectionTitle><Bars trades={trades} by={(t) => t.reason} count /></Card>
        <Card className="min-w-0">
          <SectionTitle hint={latest ? `${latest.author} · ${new Date(latest.createdAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${latest.tradeCount} trades` : "Your AI coach reads every trade"}>Latest review</SectionTitle>
          {latest ? <p className="text-[13.5px] leading-[22px] text-text-2 whitespace-pre-wrap">{latest.text}</p> : <p className="text-[13px] text-text-3">Run a review to get one honest change for next week.</p>}
        </Card>
      </div>

      <Card pad={false}>
        <div className="px-5 pt-4"><SectionTitle hint="Click the note icon to write what you learned">All trades</SectionTitle></div>
        {trades.length ? <TradesTable trades={trades} onNote={setNoteFor} showReview /> : <Empty icon={<BookOpen {...ICON} />} title="No trades yet" body="Approve a plan on Today and let it play out. Every closed trade lands here." />}
      </Card>

      {data.vetoed.length > 0 && (
        <Card className="mt-4">
          <SectionTitle hint="Plans the AI check stopped before they could be taken. Never traded, so they aren't in your stats.">Rejected by the AI check</SectionTitle>
          <ul className="divide-y divide-[var(--line)] text-[13px]">
            {data.vetoed.map((v) => (
              <li key={v.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-text-3 w-[110px] tnum">{dateLabel(v.sessionDate)} {timeET(v.at)}</span>
                <span className="num font-medium w-14">{v.symbol}</span>
                <span className={cx("text-[11.5px] w-10", v.side === "long" ? "text-up" : "text-down")}>{v.side}</span>
                <span className="text-text-3 w-44 truncate">{STRATEGY_NAMES[v.strategy]}</span>
                <span className="text-text-2 flex-1 min-w-[220px]"><span className="text-down">{v.review.author}:</span> {v.review.reason}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {noteFor && <NoteDialog trade={noteFor} onClose={() => setNoteFor(null)} onSaved={refresh} />}
    </div>
  );
}

function Bars({ trades, by, count }: { trades: Trade[]; by: (t: Trade) => string; count?: boolean }) {
  const rows = useMemo(() => {
    const m: Record<string, { n: number; r: number }> = {};
    for (const t of trades) { const k = by(t); m[k] ??= { n: 0, r: 0 }; m[k].n++; m[k].r += t.r; }
    return Object.entries(m).sort((a, b) => (count ? b[1].n - a[1].n : b[1].r - a[1].r));
  }, [trades, by, count]);
  const max = Math.max(1, ...rows.map(([, v]) => (count ? v.n : Math.abs(v.r))));
  if (!rows.length) return <p className="text-[13px] text-text-3">Nothing yet.</p>;
  return (
    <ul className="space-y-3.5">
      {rows.map(([k, v]) => {
        const val = count ? v.n : v.r;
        return (
          <li key={k}>
            <div className="flex justify-between text-[13px] mb-1.5"><span className="text-text-2 first-letter:uppercase">{k}</span><span className={cx("num", count ? "text-text-2" : tone(val))}>{count ? v.n : rr(val)}<span className="text-text-3"> {count ? "trades" : `· ${v.n}`}</span></span></div>
            <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
              <div className="h-full rounded-full transition-[width] duration-250 ease-out" style={{ width: `${(Math.abs(val) / max) * 100}%`, background: count ? "var(--text-3)" : val >= 0 ? "var(--up)" : "var(--down)", opacity: 0.8 }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function NoteDialog({ trade, onClose, onSaved }: { trade: Trade; onClose: () => void; onSaved: () => Promise<void> }) {
  const [note, setNote] = useState(trade.note ?? "");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api(`/api/trades/${trade.id}`, "PATCH", { note }); toast.ok("Note saved."); await onSaved(); onClose(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={`${trade.symbol} · ${STRATEGY_NAMES[trade.strategy]} · ${rr(trade.r)}`}>
      <p className="text-[13px] text-text-3 mb-3">What did you notice? Did you follow your rules? One line is enough.</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} maxLength={2000} placeholder="e.g. Took it during FOMC week. Stop was too tight for the range."
        className="input h-auto py-2.5 leading-5 resize-none" autoFocus />
      <div className="flex justify-end gap-2 mt-5"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} loading={busy}>Save note</Button></div>
    </Dialog>
  );
}
