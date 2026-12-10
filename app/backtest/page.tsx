"use client";
/** BACKTEST · one job: test a strategy on past sessions. One primary action: Run backtest. */
import { useCallback, useEffect, useRef, useState } from "react";
import { FlaskConical, Info, Play } from "lucide-react";
import { useDashboard } from "@/components/data";
import { PageHeader } from "@/components/shell";
import { EquityChart } from "@/components/charts";
import { TradesTable } from "@/components/trades-table";
import { Button, Card, Empty, Field, SectionTitle, Segmented, Skeleton, Stat, api, cx, toast, ICON } from "@/components/ui";
import type { BacktestResult } from "@/lib/engine/backtest";
import { dateLabel, money, pct, rr, tone } from "@/lib/format";

type Strat = "all" | "orb" | "pullback" | "vwap";
type Result = BacktestResult & { mode: "demo" | "live"; symbol: string; strategy: Strat; from: string; to: string };

export default function Backtest() {
  const { data } = useDashboard();
  const [symbol, setSymbol] = useState("SPY");
  const [strategy, setStrategy] = useState<Strat>("all");
  const [days, setDays] = useState("20");
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);

  const run = useCallback(async () => {
    setBusy(true);
    try { setRes(await api<Result>("/api/backtest", "POST", { symbol, strategy, days: Number(days) })); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }, [symbol, strategy, days]);

  useEffect(() => { if (!ran.current && data) { ran.current = true; run(); } }, [data, run]);

  const s = res?.stats;
  return (
    <div className="rise">
      <PageHeader title="Backtest" sub="Replay past sessions through the same rules, risk and fills as the live app. No look-ahead." />

      <Card className="mb-6">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4">
          <div className="w-full lg:w-44">
            <Field label="Ticker">
              <input className="input num uppercase" value={symbol} maxLength={6} list="tickers" onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z.]/g, ""))} />
              <datalist id="tickers">{data?.settings.watchlist.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
          </div>
          <div><span className="block text-[13px] text-text-2 mb-1.5">Strategy</span>
            <Segmented value={strategy} onChange={setStrategy} options={[{ value: "all", label: "All 3" }, { value: "orb", label: "ORB" }, { value: "pullback", label: "Pullback" }, { value: "vwap", label: "VWAP" }]} /></div>
          <div><span className="block text-[13px] text-text-2 mb-1.5">Sessions</span>
            <Segmented value={days} onChange={setDays} options={[{ value: "10", label: "10" }, { value: "20", label: "20" }, { value: "40", label: "40" }, { value: "60", label: "60" }]} /></div>
          <Button variant="primary" className="lg:ml-auto" onClick={run} loading={busy} disabled={!symbol} icon={<Play {...ICON} />}>Run backtest</Button>
        </div>
      </Card>

      {!res && busy && <><div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[92px]" />)}</div><Skeleton className="h-[260px]" /></>}

      {res && s && (
        <div className={cx("transition-opacity duration-200", busy && "opacity-50")}>
          <div className="card-2 px-4 py-3 mb-5 flex items-start gap-3 text-[13px] text-text-2">
            <Info {...ICON} className="shrink-0 mt-0.5 text-text-3" />
            <span>{res.mode === "demo" ? "Demo data: made-up candles, so these numbers say nothing about real markets. Add Alpaca keys in Settings to backtest real history." : `Real Alpaca history, ${dateLabel(res.from)} to ${dateLabel(res.to)}.`} Past results never predict future results. Fills assume ${data?.settings.rules.slippagePerShare.toFixed(2)} slippage a share, each way.</span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
            <Stat label="Trades" value={s.trades.toLocaleString()} sub={`${res.days} sessions · ${res.symbol}`} />
            <Stat label="Win rate" value={pct(s.winRate * 100, 0)} sub={`${s.wins} W · ${s.losses} L`} />
            <Stat label="Average R" value={rr(s.avgR)} valueClass={tone(s.avgR)} sub={`${rr(s.totalR)} total`} />
            <Stat label="Profit factor" value={s.profitFactor === null ? "∞" : s.profitFactor.toFixed(2)} sub="$ won ÷ $ lost" />
            <Stat className="col-span-2 lg:col-span-1" label="Max drawdown" value={pct(s.maxDrawdownPct, 1)} sub={`net ${money(s.netPnl, true)}`} />
          </div>
          <Card className="mb-6">
            <SectionTitle hint="Paper equity after each trade. Dashed line = starting balance.">Equity curve</SectionTitle>
            {res.equity.length > 1 ? <EquityChart points={res.equity} base={data?.settings.rules.accountSize ?? 0} height={220} /> : <p className="text-[13px] text-text-3">No trades, so nothing to plot.</p>}
          </Card>
          <Card pad={false}>
            <div className="px-5 pt-4"><SectionTitle hint={s.trades > 30 ? "Latest 30 shown" : undefined}>Trades</SectionTitle></div>
            {res.trades.length
              ? <TradesTable trades={[...res.trades].reverse().slice(0, 30).map((t, i) => ({ ...t, id: t.id + i }))} />
              : <Empty icon={<FlaskConical {...ICON} />} title="No trades in this test" body="None of these sessions had a setup that passed every rule. Try more sessions or another strategy." />}
          </Card>
          {s.trades > 0 && s.trades < 30 && <p className="text-[12px] text-text-3 mt-3">Under 30 trades: too few to trust. Run more sessions before drawing conclusions.</p>}
        </div>
      )}
    </div>
  );
}
