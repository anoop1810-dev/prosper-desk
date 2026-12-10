"use client";
/** Shared UI pieces. Every screen uses these so buttons, pills and cards look the same everywhere. */
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2, X } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const ICON = { size: 16, strokeWidth: 1.75 } as const; // one stroke weight everywhere

type Variant = "primary" | "secondary" | "ghost" | "danger";
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode };

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "secondary", size = "md", loading, icon, children, className, disabled, ...rest }, ref) {
  const base = "inline-flex items-center justify-center gap-2 rounded-[10px] font-medium whitespace-nowrap select-none transition-[background,border-color,color,box-shadow,transform,opacity] duration-150 ease-out active:translate-y-px disabled:opacity-45 disabled:pointer-events-none";
  const sizes = size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-4 text-sm";
  const variants: Record<Variant, string> = {
    primary: "text-[#1a0d05] shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_1px_2px_rgba(0,0,0,.4),0_0_0_1px_rgba(255,112,40,.6)] hover:brightness-[1.06] [background:var(--accent-grad)]",
    secondary: "bg-surface-2 text-text border border-line-strong hover:bg-surface-3 hover:border-white/15 shadow-[inset_0_1px_0_var(--highlight)]",
    ghost: "text-text-2 hover:text-text hover:bg-white/[.04]",
    danger: "bg-[var(--down-soft)] text-down border border-[rgba(255,92,92,.25)] hover:bg-[rgba(255,92,92,.16)]",
  };
  return (
    <button ref={ref} disabled={disabled || loading} className={cx(base, sizes, variants[variant], className)} {...rest}>
      {loading ? <Loader2 {...ICON} className="animate-spin" /> : icon}
      {children}
    </button>
  );
});

type PillTone = "neutral" | "accent" | "up" | "down" | "warn";
export function Pill({ tone = "neutral", children, className, dot }: { tone?: PillTone; children: ReactNode; className?: string; dot?: boolean }) {
  const tones: Record<PillTone, string> = {
    neutral: "bg-white/[.04] text-text-2 border-line-strong",
    accent: "bg-[var(--accent-soft)] text-accent-2 border-[var(--accent-line)]",
    up: "bg-[var(--up-soft)] text-up border-[rgba(61,214,140,.25)]",
    down: "bg-[var(--down-soft)] text-down border-[rgba(255,92,92,.25)]",
    warn: "bg-[var(--warn-soft)] text-warn border-[rgba(245,181,68,.25)]",
  };
  return (
    <span className={cx("inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border text-xs font-medium whitespace-nowrap", tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={cx("card", pad && "p-5", className)}>{children}</section>;
}

export function SectionTitle({ children, action, hint }: { children: ReactNode; action?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <div>
        <h2 className="text-[13px] font-medium text-text-2 tracking-wide">{children}</h2>
        {hint && <p className="text-xs text-text-3 mt-0.5">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, sub, valueClass, accent, className }: { label: string; value: ReactNode; sub?: ReactNode; valueClass?: string; accent?: boolean; className?: string }) {
  return (
    <div className={cx("card px-5 py-4 min-w-0", className)}>
      <div className="text-xs text-text-3">{label}</div>
      <div className={cx("num text-[22px] leading-8 mt-1 font-medium truncate", accent ? "text-accent-2" : "text-text", valueClass)}>{value}</div>
      {sub && <div className="text-xs text-text-3 mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} />;
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <div className="size-10 rounded-[10px] card-2 grid place-items-center text-text-2 mb-3">{icon}</div>
      <div className="text-sm font-medium">{title}</div>
      <p className="text-[13px] text-text-3 mt-1 max-w-sm leading-5">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center justify-between gap-4 w-full text-left py-3 group">
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-text-3 mt-0.5">{hint}</span>}
      </span>
      <span className={cx("relative h-5 w-9 shrink-0 rounded-full border transition-colors duration-200 ease-out", checked ? "border-[var(--accent-line)] [background:var(--accent-grad)]" : "bg-surface-3 border-line-strong")}>
        <span className={cx("absolute top-[2px] size-3.5 rounded-full bg-white shadow transition-transform duration-200 ease-out", checked ? "translate-x-[18px]" : "translate-x-[2px]")} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex p-0.5 rounded-[10px] bg-surface-2 border border-line-strong">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cx("h-8 px-3 rounded-[8px] text-[13px] transition-colors duration-150", value === o.value ? "bg-surface-3 text-text shadow-[inset_0_1px_0_var(--highlight),0_0_0_1px_var(--line-strong)]" : "text-text-3 hover:text-text-2")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[13px] text-text-2 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-text-3 mt-1.5">{hint}</span>}
    </label>
  );
}

// ── toasts ──────────────────────────────────────────────────────────
type ToastMsg = { id: number; tone: "up" | "down" | "neutral"; text: string };
let push: (t: Omit<ToastMsg, "id">) => void = () => {};
export const toast = { ok: (text: string) => push({ tone: "up", text }), error: (text: string) => push({ tone: "down", text }), info: (text: string) => push({ tone: "neutral", text }) };

export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    push = (t) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x.slice(-2), { ...t, id }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), t.tone === "down" ? 7000 : 3500);
    };
  }, []);
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 w-[min(380px,calc(100vw-40px))]">
      {items.map((t) => (
        <div key={t.id} role="status" className="rise card-2 px-4 py-3 text-[13px] flex items-start gap-3 shadow-2xl shadow-black/50">
          <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", t.tone === "up" ? "bg-up" : t.tone === "down" ? "bg-down" : "bg-text-3")} />
          <span className="flex-1 leading-5">{t.text}</span>
          <button onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))} className="text-text-3 hover:text-text" aria-label="Dismiss"><X size={14} strokeWidth={1.75} /></button>
        </div>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4 fade">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="rise relative card w-full max-w-md p-6 bg-surface-1">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-[15px] font-medium">{title}</h3>
          <button onClick={onClose} className="text-text-3 hover:text-text" aria-label="Close"><X size={16} strokeWidth={1.75} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** POST/PUT helper with friendly errors. */
export async function api<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data as T;
}
