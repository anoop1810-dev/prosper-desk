"use client";
/** App frame: sidebar on desktop, top bar + bottom tabs on phones. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BookOpen, FlaskConical, LayoutList, Network, Settings, Wallet, CircleAlert, RefreshCw } from "lucide-react";
import { useDashboard } from "./data";
import { Button, Pill, cx, ICON } from "./ui";

const NAV = [
  { href: "/", label: "Today", icon: LayoutList },
  { href: "/desk", label: "Desk", icon: Network },
  { href: "/positions", label: "Positions", icon: Wallet },
  { href: "/journal", label: "Journal", icon: BookOpen },
  { href: "/backtest", label: "Backtest", icon: FlaskConical },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 group">
      <span className="size-7 rounded-[8px] grid place-items-center [background:var(--accent-grad)] shadow-[inset_0_1px_0_rgba(255,255,255,.35)]">
        <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="#1a0d05" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 11.5 6 8l2.5 2.5L13.5 5" /><path d="M10.5 5h3v3" /></svg>
      </span>
      <span className="leading-tight">
        <span className="block text-[14px] font-semibold tracking-[-0.01em] whitespace-nowrap">Day Trader</span>
        <span className="block text-[11px] text-text-3">Prosper AI</span>
      </span>
    </Link>
  );
}

export function ModePills() {
  const { data } = useDashboard();
  if (!data) return <div className="h-6 w-40 skeleton" />;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Pill tone="neutral" className="hidden sm:inline-flex">Paper only</Pill>
      {data.autopilot && <Link href="/desk"><Pill tone="accent" dot>Autopilot on</Pill></Link>}
      {data.mode === "demo" ? (
        <Link href="/settings#keys"><Pill tone="accent" dot className="hover:brightness-110 transition"><span className="hidden sm:inline">Demo mode · Add your key to go live</span><span className="sm:hidden">Demo · add key</span></Pill></Link>
      ) : (
        <Pill tone="up" dot>Live data · Alpaca</Pill>
      )}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { data, error, refresh } = useDashboard();
  if (path === "/login") return <main className="px-4 py-10">{children}</main>; // no app frame before you log in
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      {/* sidebar */}
      <aside className="hidden md:flex flex-col border-r border-line px-4 py-5 sticky top-0 h-dvh">
        <div className="px-2"><Logo /></div>
        <nav className="mt-8 flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: I }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} className={cx("relative flex items-center gap-3 h-9 px-3 rounded-[10px] text-sm transition-colors duration-150", active ? "bg-white/[.05] text-text" : "text-text-2 hover:text-text hover:bg-white/[.03]")}>
                {active && <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-accent" />}
                <I {...ICON} className={active ? "text-accent-2" : ""} /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto px-2 text-[11px] leading-4 text-text-3">
          Paper trading only.<br />Not financial advice. Educational tool.
        </div>
      </aside>

      <div className="min-w-0 flex flex-col">
        {/* top bar */}
        <header className="sticky top-0 z-30 border-b border-line bg-[rgba(10,10,11,.82)] backdrop-blur-md">
          <div className="flex items-center gap-3 h-14 px-4 md:px-8">
            <div className="md:hidden"><Logo /></div>
            <div className="ml-auto md:ml-0"><ModePills /></div>
            <div className="hidden md:flex ml-auto items-center gap-3 text-[13px] text-text-3">
              {data && <span className="tnum">{data.clock.label} ET{data.mode === "demo" ? " · demo clock" : ""}</span>}
              <span className="text-text-3/60">·</span>
              {data && <span title={data.ai.fallback ?? undefined}>AI: <span className={data.ai.fallback ? "text-warn" : "text-text-2"}>{data.ai.label}</span></span>}
            </div>
          </div>
        </header>

        {(error || data?.dataError) && (
          <div className="mx-4 md:mx-8 mt-4 card-2 border-[rgba(245,181,68,.3)] px-4 py-3 flex items-center gap-3 text-[13px] text-warn fade">
            <CircleAlert {...ICON} className="shrink-0" />
            <span className="flex-1">{error ?? data?.dataError}</span>
            <Button size="sm" variant="ghost" onClick={refresh} icon={<RefreshCw size={14} strokeWidth={1.75} />}>Retry</Button>
          </div>
        )}

        {data && data.aiErrors.length > 0 && (
          <div className="mx-4 md:mx-8 mt-4 card-2 px-4 py-3 flex items-center gap-3 text-[13px] text-warn fade">
            <CircleAlert {...ICON} className="shrink-0" />
            <span className="flex-1">{data.aiErrors[0]} The built-in rules wrote the explanations instead.</span>
          </div>
        )}

        <main className="flex-1 px-4 md:px-8 py-6 md:py-8 pb-28 md:pb-10 w-full max-w-[1320px]">{children}</main>

        <footer className="hidden md:block px-8 pb-6 text-xs text-text-3">Paper trading only · Not financial advice · Educational tool</footer>
      </div>

      {/* phone tabs */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-[rgba(10,10,11,.92)] backdrop-blur-md grid grid-cols-6 pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ href, label, icon: I }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href} className={cx("flex flex-col items-center gap-1 py-2.5 text-[11px]", active ? "text-text" : "text-text-3")}>
              <I {...ICON} className={active ? "text-accent-2" : ""} /> {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PageHeader({ title, sub, action, serif }: { title: string; sub?: ReactNode; action?: ReactNode; serif?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
      <div>
        <h1 className={cx(serif ? "font-serif text-[40px] leading-[44px] tracking-[-0.01em]" : "text-[22px] font-semibold tracking-[-0.02em]")}>{title}</h1>
        {sub && <p className="text-sm text-text-3 mt-1.5">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
