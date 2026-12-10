"use client";
/**
 * THE SWARM MAP · every agent on the desk as a node, every hand-off as a dot
 * travelling along the line between them. Plain SVG, no chart library.
 * It only ever draws what the agents actually reported.
 */
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Activity, ArrowLeftRight, BadgeCheck, BookOpen, Crosshair, Database, GraduationCap, Link2, PenLine, ShieldCheck, UserRound } from "lucide-react";
import { LINKS, ROSTER, type AgentId, type AgentState, type AgentStatus, type DeskEvent, type EventKind } from "@/lib/agents/roster";

export const AGENT_ICON: Record<AgentId, ComponentType<{ size?: number; strokeWidth?: number; className?: string; x?: number; y?: number; color?: string }>> = {
  data: Database, analyst: Activity, strategy: Crosshair, risk: ShieldCheck, writer: PenLine, reviewer: BadgeCheck,
  you: UserRound, execution: ArrowLeftRight, alpaca: Link2, journal: BookOpen, coach: GraduationCap,
};

export const STATE_COLOR: Record<AgentState, string> = {
  working: "var(--accent-2)", waiting: "var(--warn)", error: "var(--down)", idle: "var(--up)", off: "var(--text-3)",
};
export const STATE_LABEL: Record<AgentState, string> = { working: "Working", waiting: "Waiting", error: "Problem", idle: "Ready", off: "Off" };
export const KIND_COLOR: Record<EventKind, string> = {
  info: "var(--text-2)", handoff: "var(--accent-2)", decision: "var(--accent)", fill: "var(--up)", exit: "var(--text)", warn: "var(--warn)", error: "var(--down)",
};

// ── layout: agents on a ring, the work flows clockwise over the top ──
const W = 1000, H = 600, CX = 500, CY = 296, RX = 380, RY = 222, NODE_R = 30;
const POS = Object.fromEntries(ROSTER.map((a, i) => {
  const ang = Math.PI + (i * 2 * Math.PI) / ROSTER.length;
  return [a.id, { x: CX + RX * Math.cos(ang), y: CY + RY * Math.sin(ang) }];
})) as Record<AgentId, { x: number; y: number }>;
const ORDER = Object.fromEntries(ROSTER.map((a, i) => [a.id, i])) as Record<AgentId, number>;

/** Quadratic curve between two agents. Neighbours bow out a little, far pairs bend toward the hub. */
function curve(a: AgentId, b: AgentId) {
  const p0 = POS[a], p1 = POS[b];
  const gap = Math.min(Math.abs(ORDER[a] - ORDER[b]), ROSTER.length - Math.abs(ORDER[a] - ORDER[b]));
  const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
  const pull = gap <= 1 ? -0.1 : 0.42;
  const c = { x: mx + (CX - mx) * pull, y: my + (CY - my) * pull };
  return { p0, p1, c, d: `M ${p0.x} ${p0.y} Q ${c.x} ${c.y} ${p1.x} ${p1.y}` };
}
function pointAt(k: ReturnType<typeof curve>, t: number) {
  const u = 1 - t;
  return { x: u * u * k.p0.x + 2 * u * t * k.c.x + t * t * k.p1.x, y: u * u * k.p0.y + 2 * u * t * k.c.y + t * t * k.p1.y };
}

type Pulse = { id: number; from: AgentId; to?: AgentId; kind: EventKind; born: number };
const TRAVEL_MS = 1100, PING_MS = 900, STAGGER_MS = 230, MAX_ANIMATED = 10, GLOW_MS = 1600;

/**
 * `incoming` = events that just arrived and should animate (not the history
 * loaded on first open). `selected` highlights one agent.
 */
export function SwarmMap({ agents, incoming, selected, onSelect, hub }: {
  agents: AgentStatus[];
  incoming: DeskEvent[];
  selected: AgentId | null;
  onSelect: (id: AgentId) => void;
  hub: { title: string; line1: string; line2: string };
}) {
  const pulseRef = useRef<Pulse[]>([]);
  const [now, setNow] = useState(0);
  const [running, setRunning] = useState(false);
  const lastActive = useRef<Partial<Record<AgentId, number>>>({});
  const seen = useRef(0);
  const reduced = useRef(false);

  useEffect(() => { reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches; }, []);

  // queue new events as pulses, a beat apart so a burst reads as a sequence
  useEffect(() => {
    const fresh = incoming.filter((e) => e.id > seen.current);
    if (!fresh.length) return;
    seen.current = Math.max(...fresh.map((e) => e.id));
    const t0 = performance.now();
    const animate = fresh.slice(-MAX_ANIMATED);
    for (const e of fresh.slice(0, -MAX_ANIMATED)) lastActive.current[e.from] = t0;
    pulseRef.current = [...pulseRef.current, ...animate.map((e, i) => ({ id: e.id, from: e.from, to: e.to, kind: e.kind, born: t0 + i * STAGGER_MS }))];
    setRunning(true);
  }, [incoming]);

  // animation clock: runs while a dot is moving or a node is still glowing, then stops
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      const t = performance.now();
      for (const x of pulseRef.current) {
        if (t >= x.born) lastActive.current[x.from] = Math.max(lastActive.current[x.from] ?? 0, x.born);
        if (x.to && t >= x.born + TRAVEL_MS) lastActive.current[x.to] = Math.max(lastActive.current[x.to] ?? 0, x.born + TRAVEL_MS);
      }
      pulseRef.current = pulseRef.current.filter((x) => t - x.born < (x.to ? TRAVEL_MS : PING_MS) + 400);
      setNow(t);
      const glowing = Object.values(lastActive.current).some((v) => t - (v ?? 0) < GLOW_MS + 50);
      if (!pulseRef.current.length && !glowing) { setRunning(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  const pulses = pulseRef.current;

  const byId = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, a])) as Record<AgentId, AgentStatus>, [agents]);
  const links = useMemo(() => LINKS.map(([a, b]) => ({ a, b, ...curve(a, b) })), []);
  const hot = (id: AgentId) => now - (lastActive.current[id] ?? -1e9) < GLOW_MS;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label="Live map of the trading desk agents and the messages between them">
      <defs>
        <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(255,112,40,.16)" />
          <stop offset="100%" stopColor="rgba(255,112,40,0)" />
        </radialGradient>
        <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>

      {/* hub + spokes: the desk cycle that wakes every agent */}
      <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke="var(--line)" strokeDasharray="2 6" />
      {ROSTER.map((a) => <line key={a.id} x1={CX} y1={CY} x2={POS[a.id].x} y2={POS[a.id].y} stroke="rgba(255,255,255,.025)" />)}
      <circle cx={CX} cy={CY} r={120} fill="url(#hubGlow)" />

      {/* hand-off lines */}
      {links.map((l) => {
        const live = hot(l.a) && hot(l.b);
        return (
          <g key={`${l.a}-${l.b}`}>
            <path d={l.d} fill="none" stroke="var(--line-strong)" strokeWidth={1.25} />
            <path d={l.d} fill="none" stroke={live ? "var(--accent)" : "rgba(255,255,255,.07)"} strokeWidth={live ? 1.6 : 1} strokeDasharray="3 9" className="desk-flow" style={{ opacity: live ? 0.9 : 0.6 }} />
          </g>
        );
      })}

      {/* hub card */}
      <g>
        <circle cx={CX} cy={CY} r={66} fill="var(--surface-1)" stroke="var(--line-strong)" />
        <circle cx={CX} cy={CY} r={66} fill="none" stroke="var(--accent-line)" strokeDasharray="2 5" className="desk-spin" style={{ transformOrigin: `${CX}px ${CY}px` }} />
        <text x={CX} y={CY - 18} textAnchor="middle" fontSize="11" fill="var(--text-3)" letterSpacing=".08em">{hub.title.toUpperCase()}</text>
        <text x={CX} y={CY + 8} textAnchor="middle" fontSize="22" fill="var(--text)" className="num">{hub.line1}</text>
        <text x={CX} y={CY + 28} textAnchor="middle" fontSize="11" fill="var(--text-3)">{hub.line2}</text>
      </g>

      {/* travelling messages */}
      {!reduced.current && pulses.map((p) => {
        const age = now - p.born;
        if (age < 0) return null;
        if (p.to) {
          const t = Math.min(1, age / TRAVEL_MS);
          const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
          const k = curve(p.from, p.to);
          const pt = pointAt(k, e), tail = pointAt(k, Math.max(0, e - 0.08));
          const fade = t >= 1 ? Math.max(0, 1 - (age - TRAVEL_MS) / 400) : 1;
          return (
            <g key={p.id} style={{ opacity: fade }}>
              <line x1={tail.x} y1={tail.y} x2={pt.x} y2={pt.y} stroke={KIND_COLOR[p.kind]} strokeWidth={3} strokeLinecap="round" opacity={0.45} />
              <circle cx={pt.x} cy={pt.y} r={9} fill={KIND_COLOR[p.kind]} opacity={0.25} filter="url(#soft)" />
              <circle cx={pt.x} cy={pt.y} r={4.2} fill={KIND_COLOR[p.kind]} />
            </g>
          );
        }
        const t = Math.min(1, age / PING_MS);
        const at = POS[p.from];
        return <circle key={p.id} cx={at.x} cy={at.y} r={NODE_R + 4 + t * 22} fill="none" stroke={KIND_COLOR[p.kind]} strokeWidth={1.5} opacity={(1 - t) * 0.8} />;
      })}

      {/* agents */}
      {ROSTER.map((a) => {
        const s = byId[a.id];
        const st: AgentState = s?.state ?? "idle";
        const { x, y } = POS[a.id];
        const Icon = AGENT_ICON[a.id];
        const isSel = selected === a.id;
        const flash = hot(a.id);
        const below = y >= CY - 40; // labels go outside the ring
        const ly = below ? y + NODE_R + 20 : y - NODE_R - 26;
        return (
          <g key={a.id} role="button" tabIndex={0} aria-label={`${a.name}: ${STATE_LABEL[st]}. ${s?.note ?? ""}`}
            onClick={() => onSelect(a.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(a.id)}
            className="cursor-pointer desk-node" style={{ outline: "none" }}>
            {(st === "working" || st === "waiting" || st === "error") && (
              <circle cx={x} cy={y} r={NODE_R} fill="none" stroke={STATE_COLOR[st]} strokeWidth={2} className="desk-ring" style={{ transformOrigin: `${x}px ${y}px` }} />
            )}
            {flash && <circle cx={x} cy={y} r={NODE_R + 10} fill={STATE_COLOR.working} opacity={0.12} filter="url(#soft)" />}
            <circle cx={x} cy={y} r={NODE_R + (isSel ? 6 : 0)} fill="none" stroke={isSel ? "var(--accent)" : "transparent"} strokeWidth={1.5} />
            {a.human
              ? <rect x={x - NODE_R} y={y - NODE_R} width={NODE_R * 2} height={NODE_R * 2} rx={14} fill="var(--surface-2)" stroke={flash ? "var(--accent)" : STATE_COLOR[st]} strokeWidth={1.75} />
              : <circle cx={x} cy={y} r={NODE_R} fill="var(--surface-2)" stroke={flash ? "var(--accent)" : st === "off" ? "var(--line-strong)" : STATE_COLOR[st]} strokeWidth={st === "off" ? 1 : 1.5} strokeDasharray={st === "off" ? "3 4" : undefined} opacity={st === "off" ? 0.7 : 1} />}
            <Icon x={x - 10} y={y - 10} size={20} strokeWidth={1.75} color={st === "off" ? "var(--text-3)" : flash ? "var(--accent-2)" : "var(--text)"} />
            <circle cx={x + NODE_R * 0.72} cy={y - NODE_R * 0.72} r={5} fill={STATE_COLOR[st]} stroke="var(--bg)" strokeWidth={2} />
            <text x={x} y={ly} textAnchor="middle" fontSize="13" fontWeight={500} fill={isSel ? "var(--accent-2)" : "var(--text)"}>{a.name}</text>
            <text x={x} y={ly + 16} textAnchor="middle" fontSize="11" fill="var(--text-3)">{STATE_LABEL[st]}{s?.lastMs != null && st !== "off" ? ` · ${s.lastMs < 10 ? s.lastMs.toFixed(1) : Math.round(s.lastMs)} ms` : ""}</text>
          </g>
        );
      })}
    </svg>
  );
}
