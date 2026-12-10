"use client";
/** LOGIN · one job: unlock your desk. Only shown when the server has APP_PASSWORD set. */
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { Button, Card, Field, ICON } from "@/components/ui";

function LoginForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't log in.");
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/desk";
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <Card className="w-full max-w-sm">
      <div className="flex items-center gap-3 mb-5">
        <span className="size-9 rounded-[10px] card-2 grid place-items-center"><LockKeyhole {...ICON} /></span>
        <div><h1 className="text-[15px] font-medium">Prosper AI Day Trader</h1><p className="text-[12px] text-text-3">This desk is private.</p></div>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Password"><input className="input" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <p className="text-[13px] text-down">{error}</p>}
        <Button variant="primary" className="w-full" loading={busy} disabled={!password}>Unlock</Button>
      </form>
      <p className="text-[11.5px] text-text-3 mt-5">Paper trading only · Not financial advice</p>
    </Card>
  );
}

export default function Login() {
  return <div className="min-h-[70dvh] grid place-items-center"><Suspense><LoginForm /></Suspense></div>;
}
