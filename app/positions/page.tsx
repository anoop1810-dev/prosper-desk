"use client";
/** POSITIONS · one job: watch your open paper trades. One primary action: Close position. */
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import { useDashboard } from "@/components/data";
import { PageHeader } from "@/components/shell";
import { CandleChart } from "@/components/charts";
import { TradesTable } from "@/components/trades-table";
import { Button, Card, Empty, Pill, SectionTitle, Skeleton, Stat, api, cx, toast, ICON } from "@/components/ui";
import { STRATEGY_NAMES } from "@/lib/engine/types";
import { money, price, timeET, tone } from "@/lib/format";
import type { DashboardView } from "@/lib/view";

type Pos = DashboardView["positions"][number];

export default function Positions() {
  const { data, loading } = useDashboard();
  if (loading && !data) return <div><Skeleton className="h-8 w-48 mb-8" /><div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[92px]" />)}</div><Skeleton className="h-[360px]" /></div>;
  if (!data) return null;
  const a = data.account;
  const recent = data.trades.slice(0, 8);
  return (
    <div className="rise">
      <PageHeader title="Positions" sub="Your open paper trades. Stops and targets are managed for you every 5 minutes." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat label="Paper equity" value={money(a.equity)} sub={`started at ${money(a.start)}`} />
        <Stat label="Open P&L" value={money(a.unrealized, true)} valueClass={tone(a.unrealized)} sub={`${data.positions.length} open`} />
        <Stat label="Closed today" value={money(a.realizedToday, true)} valueClass={tone(a.realizedToday)} sub="realized" />
        <Stat label="Free cash" value={money(a.buyingPower)} sub="no leverage" />
      </div>

      {data.positions.length ? (
        <div className={cx("grid gap-4 mb-6", data.positions.length > 1 && "xl:grid-cols-2")}>
          {data.positions.map((p) => <PositionCard key={p.id} p={p} />)}
        </div>
      ) : (
        <Card className="mb-6">
          <Empty icon={<Wallet {...ICON} />} title="No open positions" body="Approve a trade plan on Today. Once the entry triggers, the position shows up here with its stop and target."
            action={<Link href="/"><Button icon={<ArrowRight {...ICON} />}>Review today's plans</Button></Link>} />
        </Card>
      )}

      <Card pad={false}>
        <div className="px-5 pt-4"><SectionTitle hint="Most recent first" action={<Link href="/journal" className="text-[13px] text-text-3 hover:text-text transition-colors">Open journal</Link>}>Recent paper trades</SectionTitle></div>
        {recent.length ? <TradesTable trades={recent} /> : <p className="px-5 pb-5 text-[13px] text-text-3">No closed trades yet.</p>}
      </Card>
    </div>
  );
}

function PositionCard({ p }: { p: Pos }) {
  const { data, refresh } = useDashboard();
  const [busy, setBusy] = useState(false);
  const chart = data?.candles[p.symbol];
  const long = p.side === "long";
  // where price sits between stop (0%) and target (100%)
  const prog = Math.min(1, Math.max(0, (p.lastPrice - p.stop) / (p.target - p.stop)));

  async function close() {
    setBusy(true);
    try { await api(`/api/positions/${p.id}/close`, "POST", {}); toast.ok(`${p.symbol} closed at about ${price(p.lastPrice)}.`); await refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Card pad={false} className="min-w-0">
      <div className="px-5 pt-4 flex items-center gap-2.5">
        <span className="num text-[17px] font-semibold">{p.symbol}</span>
        <Pill tone={long ? "up" : "down"}>{long ? "Long" : "Short"}</Pill>
        <span className="text-[13px] text-text-3 truncate">{STRATEGY_NAMES[p.strategy]} · {p.shares.toLocaleString()} sh · in at <span className="tnum">{timeET(p.openedAt)}</span></span>
        <span className={cx("ml-auto num text-[17px] font-medium", tone(p.unrealized))}>{money(p.unrealized, true)}</span>
      </div>
      <div className="px-3 pt-2">{chart && <CandleChart candles={chart.today} context={chart.prev} height={180} levels={[{ price: p.entry, label: "Entry", tone: "accent" }, { price: p.stop, label: "Stop", tone: "down" }, { price: p.target, label: "Target", tone: "up" }]} />}</div>
      <div className="px-5 pt-3 pb-4">
        <div className="flex justify-between text-[11.5px] text-text-3 mb-1.5"><span>Stop <span className="num text-down">{price(p.stop)}</span></span><span>Now <span className="num text-text">{price(p.lastPrice)}</span></span><span>Target <span className="num text-up">{price(p.target)}</span></span></div>
        <div className="relative h-1.5 rounded-full bg-surface-3 overflow-hidden">
          <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-250 ease-out" style={{ width: `${prog * 100}%`, background: "linear-gradient(90deg, var(--down), var(--warn) 50%, var(--up))", opacity: 0.85 }} />
        </div>
      </div>
      <div className="border-t border-line px-5 py-3 flex items-center gap-3">
        <span className="text-[12px] text-text-3">Auto-closes at the stop, the target, or <span className="tnum">{timeET(p.timeStop)}</span> ET</span>
        <Button variant="primary" size="sm" className="ml-auto" loading={busy} onClick={close}>Close position</Button>
      </div>
    </Card>
  );
}
