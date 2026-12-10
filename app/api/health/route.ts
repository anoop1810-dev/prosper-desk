import { ok } from "@/lib/api";
export const GET = () => ok({ ok: true, app: "prosper-ai-day-trader", version: "1.0.0", mode: "paper" });
