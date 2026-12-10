# Prosper AI Day Trader · technical overview

> Beginners: open **START-HERE.md** instead. This file is for builders.

AI-assisted day-trading research + **paper** trading for US stocks/ETFs. Next.js 15 (App Router) + TypeScript + Tailwind 4. No database: state lives in `data/store.json` behind a `Store` interface. Paper only: there is no code path that places a real order.

## Run it
```bash
npm install
npm run dev        # http://localhost:3000  (launchers bind 127.0.0.1 only)
npm test           # 34 tests (vitest): engine, Alpaca bridge against a fake Alpaca, agent desk
npm run typecheck
npm run screens    # Playwright screenshots of every screen → docs/screenshots (needs Chrome)
bash scripts/package.sh   # → dist/Prosper-AI-Day-Trader.zip
```

## How it works (the course's 10 layers)
```
lib/data/market.ts     1 market data     demo candles (lib/data/demo.ts) or Alpaca 5-min bars; bad candles dropped
lib/engine/analyst.ts  2 market analyst  trend, VWAP, EMA20/50, ATR, relative volume, opening range
lib/engine/strategies  3 strategy engine orb · pullback · vwap → Setup (trigger, stop, 2R target, time stop)
lib/engine/risk.ts     4 risk manager    code only: size = $risk ÷ (stop distance + slippage), cash cap, daily loss, caps
lib/pipeline.ts        5 trade plan      setup + risk + explanation (lib/ai, or built-in rules)
app/page.tsx           6 YOU             approve / modify / reject (plans expire after 15 min)
lib/engine/broker.ts   7 paper execution stop-entry fills, stop-first, gap fills at open, slippage both ways
lib/store              8 journal         trades + notes in data/store.json
app/journal            9 analytics       stats by strategy / exit
lib/ai                10 review          Claude / Grok weekly review, rules fallback
```
`lib/pipeline.ts › sync()` runs on every refresh and processes each new closed candle exactly once: exits first, then working orders, then new setups.

## Agent Desk (`/desk`)
The 10 layers run as named agents (`lib/agents/roster.ts`). `lib/agents/telemetry.ts` keeps each agent's state, timings and a feed of messages in server memory; `lib/pipeline.ts` reports into it as it works. `GET /api/desk?since=<id>` runs one cycle (every call on demo, at most every 15 s on live), syncs the Alpaca bridge, and returns the snapshot. `components/swarm.tsx` draws the map (SVG, hand-offs animated along the links).

## Alpaca paper bridge (optional, off by default)
`lib/broker/alpaca-paper.ts` talks only to `https://paper-api.alpaca.markets` (hard-coded and checked on every request). `lib/broker/bridge.ts`: on approve, sends a bracket (stop entry, stop loss, take profit; `client_order_id = prosper-<planId>` so retries never double-send). If Alpaca refuses a stop entry, it sends a market bracket when the paper desk sees the trigger. Every ~8 s it reconciles: cancels the entry of an expired plan, closes the Alpaca shares when the paper desk is flat, records Alpaca's own stop or target exits. Kill switch: `POST /api/broker/flatten`. The internal paper desk stays the source of truth for the journal. Order building is a pure function in `lib/engine/bracket.ts`.

## AI check + Autopilot
Every pending plan gets an AI check before it can be taken (`ensureReview` in `lib/pipeline.ts` → `reviewPlan` in `lib/ai`): Claude (or Grok) answers `confirm`/`reject` with a one-line reason; with no key, a bad answer or an API error the built-in rules confirm instead (reason recorded). A reject sets the plan to `vetoed`; nobody can take it. A confirm approves nothing: you or Autopilot still decide, and `decide()` runs the Risk Manager again at that moment. The verdict is copied onto the position and trade, and shown in the Journal.

Autopilot (`lib/autopilot.ts`, off by default, `POST /api/autopilot` needs `confirm: "AUTOPILOT"`) takes confirmed plans during market hours on live data, one pass at a time. A Risk Manager refusal at take-time marks the plan `blocked` once.

## Cloud
`instrumentation.ts` starts `lib/runner.ts`: a full desk cycle every `DESK_INTERVAL_SEC` (default 30) with no browser open (`DESK_RUNNER=off` disables it). `middleware.ts` puts every page and API route behind `APP_PASSWORD` when it's set (cookie = SHA-256 of the password, never the password). `DATA_DIR` moves `store.json` and Settings-saved keys onto a persistent disk; keys not saved in Settings fall back to the host's environment variables. `Dockerfile` + `docs/deploy-cloud.md` (Railway, Render, Fly.io).

## Folders
```
app/            screens (page.tsx per route) + api/ routes (zod-validated, same-origin checked)
components/     ui.tsx (design primitives), shell.tsx, charts.tsx (SVG), data.tsx (shared state)
lib/engine/     pure trading logic, unit-tested, no I/O
lib/data/       market data (demo + Alpaca)
lib/ai/         Claude / Grok with rules fallback, keys never leave the server
lib/store/      Store interface + JsonFileStore (swap for Supabase: implement Store)
app/tokens.css  design tokens (colors, radius, motion). Change the look here.
data/           your saved state (git-ignored)
```

## Modes
- **Demo** (default): seeded synthetic sessions, demo clock (`POST /api/demo/advance`), seeded demo history (flagged `demo: true`, excluded from your paper equity).
- **Live data**: `ALPACA_KEY_ID` + `ALPACA_SECRET_KEY` (free IEX feed). Real ET clock; approvals only 9:30–16:00 ET.
- **AI**: `ANTHROPIC_API_KEY` or `XAI_API_KEY`. Explains only, never changes numbers. Max 3 calls per refresh, review route rate-limited.

## Security
- Binds to 127.0.0.1. Mutating API routes reject cross-site origins (CSRF).
- Keys saved to `.env.local` (mode 600), re-read per request, only masked hints reach the browser, redacted from logs.
- `scripts/package.sh` excludes node_modules/.next/.env*/data and fails on anything key-shaped.

Paper trading only. Not financial advice. Educational tool.
