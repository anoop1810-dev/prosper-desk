"use client";
/** The closed-trades table, shared by Positions and Journal. Turns into a list on phones. */
import { NotebookPen } from "lucide-react";
import { STRATEGY_NAMES, type Trade } from "@/lib/engine/types";
import { dateLabel, money, price, rr, timeET, tone } from "@/lib/format";
import { Pill, cx } from "./ui";

export function TradesTable({ trades, onNote, showReview }: { trades: Trade[]; onNote?: (t: Trade) => void; showReview?: boolean }) {
  const heads = ["Closed", "Ticker", "Strategy", "Entry", "Exit", "Why", "R", "P&L", ...(showReview ? ["AI check"] : []), ""];
  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11.5px] text-text-3 border-b border-line">
              {heads.map((h, i) => (
                <th key={i} className={cx("font-normal py-2.5 px-3 first:pl-5 last:pr-5", i >= 3 && i !== 5 && i <= 7 && "text-right")}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.id} className="border-b border-line last:border-0 hover:bg-white/[.02] transition-colors">
                <td className="py-3 px-3 pl-5 text-text-2 whitespace-nowrap">{dateLabel(t.sessionDate)} <span className="tnum text-text-3">{timeET(t.closedAt)}</span></td>
                <td className="py-3 px-3"><span className="num font-medium">{t.symbol}</span> <span className={cx("text-[11.5px]", t.side === "long" ? "text-up" : "text-down")}>{t.side}</span>{t.demo && <Pill className="ml-2 h-5 px-2 text-[10.5px]">demo</Pill>}</td>
                <td className="py-3 px-3 text-text-2 whitespace-nowrap">{STRATEGY_NAMES[t.strategy]}</td>
                <td className="py-3 px-3 text-right num text-text-2">{price(t.entry)}</td>
                <td className="py-3 px-3 text-right num text-text-2">{price(t.exit)}</td>
                <td className="py-3 px-3 text-text-2">{t.reason}</td>
                <td className={cx("py-3 px-3 text-right num", tone(t.r))}>{rr(t.r)}</td>
                <td className={cx("py-3 px-3 text-right num", tone(t.pnl))}>{money(t.pnl, true)}</td>
                {showReview && <td className="py-3 px-3 max-w-[340px]"><ReviewCell t={t} /></td>}
                <td className="py-3 px-3 pr-5 text-right">
                  {onNote && <button onClick={() => onNote(t)} title={t.note ? "Edit note" : "Add note"} className={cx("inline-grid place-items-center size-7 rounded-[8px] hover:bg-white/[.05] transition-colors", t.note ? "text-accent-2" : "text-text-3")}><NotebookPen size={15} strokeWidth={1.75} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden divide-y divide-[var(--line)]">
        {trades.map((t) => (
          <li key={t.id} className="px-5 py-3.5 flex items-center gap-3" onClick={() => onNote?.(t)}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className="num font-medium text-[14px]">{t.symbol}</span><span className={cx("text-[11.5px]", t.side === "long" ? "text-up" : "text-down")}>{t.side}</span>{t.demo && <Pill className="h-5 px-2 text-[10.5px]">demo</Pill>}</div>
              <div className="text-[12px] text-text-3 mt-0.5 truncate">{STRATEGY_NAMES[t.strategy]} · {t.reason} · {dateLabel(t.sessionDate)}</div>
              {showReview && t.review && <div className="text-[12px] text-text-2 mt-1 line-clamp-2">{t.review.author}: {t.review.reason}</div>}
            </div>
            <div className="text-right">
              <div className={cx("num text-[13.5px]", tone(t.pnl))}>{money(t.pnl, true)}</div>
              <div className={cx("num text-[11.5px]", tone(t.r))}>{rr(t.r)}</div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The AI check that cleared this trade, in one line. */
function ReviewCell({ t }: { t: Trade }) {
  if (!t.review) return <span className="text-text-3">{t.demo ? "demo history" : "before AI checks"}</span>;
  return (
    <div className="flex items-start gap-2" title={`${t.review.author}: ${t.review.reason}${t.review.fallback ? ` (${t.review.fallback})` : ""}`}>
      <Pill tone={t.review.verdict === "confirm" ? "up" : "down"} className="h-5 px-2 text-[10.5px] shrink-0">{t.review.author}</Pill>
      <span className="text-[12.5px] text-text-2 leading-[18px] line-clamp-2">{t.review.reason}{t.auto && <span className="text-accent-2"> · Autopilot</span>}</span>
    </div>
  );
}
