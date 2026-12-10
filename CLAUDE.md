# Rules for Claude Code in this project

This is **Prosper AI Day Trader**, a beginner's paper-trading research app (Next.js 15, TypeScript, Tailwind 4). Members are beginners. Keep changes small, explained, and tested.

## Never
- Add code that places real-money orders, or any setting that points at a live brokerage API.
- Loosen limits in `lib/engine/risk.ts` (risk per trade, daily loss, caps, no leverage) unless the user explicitly asks, and then explain the risk.
- Let the AI decide sizes or prices, or approve a plan on its own. AI explains numbers the code calculated, and the AI check (`reviewPlan`) may only confirm or **veto** a plan.
- Weaken Autopilot's gates (`lib/autopilot.ts`): a plan is taken only if the Risk Manager passes it (when found and again when taken) AND the AI check confirms it AND the market is open on live data. Autopilot stays off by default and paper only (the owner chose to allow it).
- Send API keys to the browser, log them, or commit `.env.local` / `data/`.
- Add income claims, fake results, or emoji as UI icons.

## Always
- Keep the design system: tokens in `app/tokens.css`, primitives in `components/ui.tsx` (Button, Card, Pill, Stat, Toggle, Segmented, Field, Dialog, Empty, Skeleton, toast), Lucide icons at `ICON` size/stroke, numbers through `lib/format.ts`.
- One clear job and one primary action per screen. Every new screen needs loading, empty, and error states.
- Validate API input with zod via `route()` in `lib/api.ts`.
- New trading logic goes in `lib/engine/` as pure functions with a test in `tests/`.
- Finish with `npm run typecheck` and `npm test`, both green.
- End every UI that shows results with "Paper trading only · Not financial advice".
- New agent work reports to the desk: `work()` / `status()` / `emit()` from `lib/agents/telemetry.ts`, plain English, no keys.
- Broker code talks only to `ALPACA_PAPER_URL` in `lib/broker/alpaca-paper.ts`. Never make that address configurable.
