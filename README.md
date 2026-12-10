# Prosper AI Day Trader · technical overview

> Beginners: open **START-HERE.md** instead. This file is for builders.

AI-assisted day-trading research + **paper** trading for US stocks/ETFs. Next.js 15 (App Router) + TypeScript + Tailwind 4. No database: state lives in `data/store.json` behind a `Store` interface. Paper only: there is no code path that places a real order.

## Run it
```bash
npm install
npm run dev        # http://localhost:3000  (launchers bind 127.0.0.1 only)
npm test           # 18 engine tests (vitest)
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
