"use client";
/** Charts drawn as plain SVG. They only ever draw real candles / real trades. */
import { useEffect, useMemo, useRef, useState } from "react";
import { vwap as vwapCalc, ema } from "@/lib/engine/indicators";
import type { Candle } from "@/lib/engine/types";
import { timeET } from "@/lib/format";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export type Level = { price: number; label: string; tone: "accent" | "up" | "down" };
const TONE = { accent: "var(--accent-2)", up: "var(--up)", down: "var(--down)" };

export function CandleChart({ candles, context = [], levels = [], height = 280, showVwap = true, showEma = true, markTime }: { candles: Candle[]; context?: Candle[]; levels?: Level[]; height?: number; showVwap?: boolean; showEma?: boolean; markTime?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const pad = { l: 8, r: 64, t: 12, b: 24 };
  const g = useMemo(() => {
    if (!candles.length || width < 50) return null;
    // show the end of the previous session (dimmed) so early charts aren't empty
    const ctx = context.slice(-Math.max(0, 48 - candles.length));
    const all = [...ctx, ...candles];
    const lows = [...all.map((c) => c.l), ...levels.map((l) => l.price)];
    const highs = [...all.map((c) => c.h), ...levels.map((l) => l.price)];
    let lo = Math.min(...lows), hi = Math.max(...highs);
    const span = hi - lo || hi * 0.01;
    lo -= span * 0.06; hi += span * 0.06;
    const slots = Math.max(all.length, 30);
    const cw = (width - pad.l - pad.r) / slots;
    const x = (i: number) => pad.l + cw * i + cw / 2;
    const y = (p: number) => pad.t + (1 - (p - lo) / (hi - lo)) * (height - pad.t - pad.b);
    const vwToday = showVwap ? vwapCalc(candles) : [];
    const e20 = showEma ? ema(all, 20) : [];
    const levelYs = levels.map((l) => y(l.price));
    const ticks = Array.from({ length: 5 }, (_, k) => lo + ((hi - lo) * (k + 0.5)) / 5).filter((p) => levelYs.every((ly) => Math.abs(ly - y(p)) > 16));
    const every = Math.max(1, Math.ceil(64 / cw)); // a time label at most every ~64px
    const timeTicks = all.map((c, i) => ({ i, t: c.t })).filter((p) => (p.i - ctx.length) % every === 0 && p.i >= ctx.length);
    return { x, y, cw, vwToday, e20, ticks, timeTicks, ctx, all };
  }, [candles, context, levels, width, height, showVwap, showEma]);

  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {g && (
        <svg width={width} height={height} className="block" role="img" aria-label="5-minute candle chart">
          {g.ticks.map((p) => (
            <g key={p}>
              <line x1={pad.l} x2={width - pad.r} y1={g.y(p)} y2={g.y(p)} stroke="rgba(255,255,255,.04)" />
              <text x={width - pad.r + 8} y={g.y(p) + 4} className="num" fontSize="10.5" fill="var(--text-3)">{p.toFixed(2)}</text>
            </g>
          ))}
          {g.ctx.length > 0 && (
            <g>
              <line x1={g.x(g.ctx.length) - g.cw / 2} x2={g.x(g.ctx.length) - g.cw / 2} y1={pad.t} y2={height - pad.b} stroke="rgba(255,255,255,.1)" strokeDasharray="2 4" />
              <text x={g.x(g.ctx.length) - g.cw / 2 - 6} y={height - pad.b - 6} fontSize="10.5" fill="var(--text-3)" textAnchor="end">prev. session</text>
            </g>
          )}
          {g.timeTicks.map(({ i, t }) => (
            <text key={t} x={g.x(i)} y={height - 6} fontSize="10.5" fill="var(--text-3)" textAnchor="middle" className="tnum">{timeET(t).replace(/ (AM|PM)/, "")}</text>
          ))}
          {markTime !== undefined && (() => { const i = g.all.findIndex((c) => c.t >= markTime); return i >= 0 ? <rect x={g.x(i) - g.cw / 2} y={pad.t} width={g.cw} height={height - pad.t - pad.b} fill="rgba(255,112,40,.07)" /> : null; })()}
          {g.all.map((c, i) => {
            const up = c.c >= c.o;
            const col = up ? "var(--up)" : "var(--down)";
            const bw = Math.max(1, g.cw * 0.62);
            const dim = i < g.ctx.length ? 0.3 : 1;
            return (
              <g key={c.t} opacity={dim}>
                <line x1={g.x(i)} x2={g.x(i)} y1={g.y(c.h)} y2={g.y(c.l)} stroke={col} strokeOpacity={0.75} />
                <rect x={g.x(i) - bw / 2} y={g.y(Math.max(c.o, c.c))} width={bw} height={Math.max(1, Math.abs(g.y(c.o) - g.y(c.c)))} fill={col} fillOpacity={0.88} rx={0.5} />
              </g>
            );
          })}
          {g.vwToday.length > 1 && <polyline fill="none" stroke="#8ab4ff" strokeOpacity={0.75} strokeWidth={1.25} points={g.vwToday.map((v, i) => `${g.x(i + g.ctx.length)},${g.y(v)}`).join(" ")} />}
          {g.e20.length > 1 && <polyline fill="none" stroke="var(--text-2)" strokeOpacity={0.45} strokeDasharray="3 3" strokeWidth={1.25} points={g.e20.map((v, i) => `${g.x(i)},${g.y(v)}`).join(" ")} />}
          {levels.map((l) => (
            <g key={l.label}>
              <line x1={pad.l} x2={width - pad.r} y1={g.y(l.price)} y2={g.y(l.price)} stroke={TONE[l.tone]} strokeOpacity={0.8} strokeDasharray={l.tone === "accent" ? "0" : "4 3"} />
              <rect x={width - pad.r + 2} y={g.y(l.price) - 9} width={pad.r - 4} height={18} rx={5} fill="var(--surface-3)" stroke={TONE[l.tone]} strokeOpacity={0.6} />
              <text x={width - pad.r + 8} y={g.y(l.price) + 4} fontSize="10.5" fill={TONE[l.tone]} className="num">{l.price.toFixed(2)}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

export function ChartLegend({ levels }: { levels?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-text-3">
      <span className="flex items-center gap-1.5"><span className="h-px w-4 bg-[#8ab4ff]" /> VWAP</span>
      <span className="flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-text-2" /> EMA 20</span>
      {levels && <>
        <span className="flex items-center gap-1.5"><span className="h-px w-4 bg-accent-2" /> Entry</span>
        <span className="flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-down" /> Stop</span>
        <span className="flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-up" /> Target</span>
      </>}
    </div>
  );
}

export function EquityChart({ points, base, height = 180 }: { points: { t: number; v: number }[]; base: number; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const pad = { l: 4, r: 64, t: 10, b: 10 };
  const g = useMemo(() => {
    if (points.length < 2 || width < 50) return null;
    const vs = [...points.map((p) => p.v), base];
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const span = hi - lo || 1; lo -= span * 0.1; hi += span * 0.1;
    const x = (i: number) => pad.l + (i / (points.length - 1)) * (width - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
    const line = points.map((p, i) => `${x(i)},${y(p.v)}`).join(" ");
    return { x, y, line, area: `${x(0)},${height - pad.b} ${line} ${x(points.length - 1)},${height - pad.b}`, lo, hi };
  }, [points, base, width, height]);
  const last = points[points.length - 1]?.v ?? base;
  const col = last >= base ? "var(--up)" : "var(--down)";
  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {g && (
        <svg width={width} height={height} className="block" role="img" aria-label="Equity curve">
          <defs><linearGradient id="eq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".16" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
          <line x1={pad.l} x2={width - pad.r} y1={g.y(base)} y2={g.y(base)} stroke="rgba(255,255,255,.12)" strokeDasharray="3 4" />
          <text x={width - pad.r + 8} y={g.y(base) + 4} fontSize="10.5" fill="var(--text-3)" className="num">{Math.round(base).toLocaleString()}</text>
          <polygon points={g.area} fill="url(#eq)" />
          <polyline points={g.line} fill="none" stroke={col} strokeWidth={1.6} strokeLinejoin="round" />
          <text x={width - pad.r + 8} y={g.y(last) + 4} fontSize="10.5" fill={col} className="num">{Math.round(last).toLocaleString()}</text>
        </svg>
      )}
    </div>
  );
}
