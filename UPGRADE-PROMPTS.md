# ⚡ Upgrade prompts

10 prompts you paste into **Claude Code** to level up your Day Trader. Do them in order, one at a time.

**Before every upgrade**
1. Stop the app (click the black window, press Ctrl + C).
2. Make a backup: copy the whole folder, rename the copy `day-trader-backup`.
3. Open Terminal (Mac) or PowerShell (Windows) in the app folder and type `claude`.
4. Paste ONE prompt. When it's done, double-click the launcher and check "how to tell it worked".

Every prompt starts with the same safety block. Don't delete it: it's what stops Claude Code from breaking the design or your risk rules.

```
SAFETY BLOCK (keep this at the top of every upgrade prompt)
Read CLAUDE.md first. Keep the existing design system: colors and spacing from app/tokens.css, buttons/cards/pills from components/ui.tsx, Lucide icons only, no emoji in the UI. Paper trading only. Don't loosen any limit in lib/engine/risk.ts. Keys stay server-side. When done, run `npm run typecheck` and `npm test` and fix anything that fails. Then tell me in 5 lines what changed and how to undo it.
```

---

## LEVEL 1 · make it yours

### 1. Rebrand it
**What it does:** your name, your logo letter, your accent color, in every screen.
```
[SAFETY BLOCK]

Rebrand the app:
- App name: [YOUR NAME] Day Trader (sidebar logo, browser tab title in app/layout.tsx, START-HERE.md title)
- Accent color: [#HEX] as the new --accent and a lighter shade as --accent-2 in app/tokens.css. Also update --accent-grad, --accent-soft and --accent-line to match. Don't change any other color.
- Keep the logo shape in components/shell.tsx, just use the new accent.
Check the 5 screens still have enough contrast (text on the accent button must be readable).
```
**How to tell it worked:** the sidebar shows your name, the Approve button is your color, the browser tab says your name.

### 2. Change the niche
**What it does:** turns it into a scanner for a specific group, like semiconductor stocks or index ETFs, with watchlist presets.
```
[SAFETY BLOCK]

Add watchlist presets to Settings → Watchlist: "Index ETFs" (SPY, QQQ, IWM, DIA), "Mega caps" (AAPL, MSFT, NVDA, AMZN, META, GOOGL), "Semis" (NVDA, AMD, AVGO, TSM, MU) and "[MY PRESET NAME]" ([MY TICKERS]).
Clicking a preset replaces the watchlist in the form (it still needs Save changes). Use the Segmented component from components/ui.tsx. Max 12 tickers still applies.
Add demo profiles for any new tickers in lib/data/demo.ts PROFILE (realistic base price, daily volatility %, typical 5-min volume).
```
**How to tell it worked:** Settings shows the preset buttons, saving one changes the Today watchlist, demo plans appear for the new tickers.

### 3. Edit the AI's instructions
**What it does:** changes how Claude/Grok explains plans and reviews your journal (more strict, more teaching, your voice).
```
[SAFETY BLOCK]

In lib/ai/index.ts, change the SYSTEM prompt and the review prompt so the AI talks like [DESCRIBE: e.g. "a strict trading coach who keeps every answer under 60 words and always ends with one question for me"].
Keep these rules exactly: never predict price, never give financial advice, never change or invent numbers, paper trading only.
Also update rulesExplanation() so the no-key version matches the new tone.
```
**How to tell it worked:** with a key saved, new plans and Journal → Run AI review use the new style. Without a key, the built-in text matches it too.

---

## LEVEL 2 · power it up

### 4. Add your own strategy
**What it does:** adds a 4th strategy (example: break of yesterday's high/low) to the scanner, the backtester and Settings.
```
[SAFETY BLOCK]

Add a strategy "prevday" (name: "Yesterday's high/low break") in lib/engine/strategies.ts, following the same pattern as orb():
- Long: after 10:00 ET, the first 5-min close above the previous session's high, with volume above the 20-candle average. Stop: low of the breakout candle minus $0.01. Target: 2R. Time stop: 3:55 PM ET.
- Short: the mirror below the previous session's low (only if allowShorts).
- Max 1 per ticker per day (DAILY_LIMIT).
Add it to StrategyId, STRATEGY_NAMES, STRATEGIES, DEFAULT_SETTINGS.strategies, the settings zod schema, the Settings toggles and the Backtest strategy picker.
Add a unit test in tests/engine.test.ts that builds candles where it must trigger, and one where it must not.
```
**How to tell it worked:** Settings has a 4th toggle, Backtest has a 4th option and returns trades for it, all tests pass.

### 5. Skip trades around big news (real data source)
**What it does:** pulls the US economic calendar and blocks new plans 15 minutes before and after CPI, jobs reports and Fed decisions.
```
[SAFETY BLOCK]

Add an economic calendar guard:
- New file lib/data/calendar.ts that fetches high-impact USD events for today from a free source (use the Forex Factory weekly JSON at https://nfs.faireconomy.media/ff_calendar_thisweek.json, filter country "USD" and impact "High"). Cache it for 1 hour. If the fetch fails, don't block anything and show a small warning.
- In lib/engine/risk.ts add an optional "newsWindow" check: if a high-impact event is within 15 minutes of now, add the blocker "High-impact news at [TIME] ET ([EVENT]). Sitting this one out."
- Show today's events in a small card on Today under the watchlist (time, event name), using the Card and Pill components.
- Demo mode: use a fake event at 10:30 AM ET labeled "Demo event" so it can be seen.
```
**How to tell it worked:** in demo, plans found between 10:15 and 10:45 AM show the news blocker, and Today lists the event.

### 6. Export to CSV and Google Sheets
**What it does:** one click downloads your trades, or sends them to a Google Sheet.
```
[SAFETY BLOCK]

Add "Export CSV" to the Journal header (secondary button, Download icon from lucide-react): a GET route app/api/export/route.ts that returns all trades as CSV (date, ticker, strategy, side, shares, entry, exit, exit reason, R, P&L, note, demo yes/no) with a filename like day-trader-trades-YYYY-MM-DD.csv.
Then add an optional Google Sheets push: a GOOGLE_SHEETS_WEBHOOK_URL key in Settings → Keys (saved like the other keys) and an Apps Script snippet in docs/google-sheets.md that appends rows. Button "Send to Sheet" only shows when the key is saved.
```
**How to tell it worked:** clicking Export CSV downloads a file that opens in Excel/Sheets with every trade.

### 7. Email alerts
**What it does:** emails you when a new plan is waiting, and a daily recap at 4:05 PM ET.
```
[SAFETY BLOCK]

Add email alerts with Resend (https://resend.com, free tier):
- Keys in Settings → Keys: RESEND_API_KEY and ALERT_EMAIL (saved to .env.local like the others, never sent to the browser).
- In lib/pipeline.ts, after new plans are created, send one email listing them (ticker, strategy, side, entry, stop, target, max loss, expires at). Max 1 email per 5 minutes.
- Daily recap once per session after 4:00 PM ET: trades, total R, P&L, best and worst trade.
- Settings toggle "Email alerts" (off by default). If sending fails, log it and keep going.
- Emails say "Paper trading. Not financial advice." at the bottom.
```
**How to tell it worked:** with the toggle on, moving the demo clock to a new plan sends you an email within a minute.

---

## LEVEL 3 · make it a product

### 8. Put it online, privately
**What it does:** runs your Day Trader on Vercel so you can check it from your phone, behind a password, with a real database.
```
[SAFETY BLOCK]

Make the app deployable to Vercel, privately:
1. Swap the storage: add lib/store/supabase-store.ts that implements the Store interface in lib/store/types.ts with a single "state" row (jsonb) in Supabase. Use SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY env vars. Keep JsonFileStore as the default when those are missing.
2. Add a password gate: middleware.ts that requires an APP_PASSWORD cookie (login page in the same design) for every page and API route.
3. On Vercel the Settings → Keys form can't write .env.local, so show "Set keys in Vercel → Project → Settings → Environment Variables" there instead when process.env.VERCEL is set.
4. Write docs/deploy.md with exact click-by-click steps (Supabase project + table SQL, Vercel import from GitHub, env vars).
```
**How to tell it worked:** the Vercel URL asks for your password, then shows the same app, and data survives a redeploy.

### 9. White-label it for a trading coach
**What it does:** turns the journal + backtester into software a trading coach can give their students under their own brand, with a monthly subscription.
```
[SAFETY BLOCK]

Create a white-label build for a client:
- config/brand.ts with name, logo letter, accent color, support email, and which screens are on. Read it everywhere instead of hard-coded names.
- A "Student mode" setting that hides Today's approve buttons and turns the app into a journal + backtester + rules trainer (no trade plans). This keeps it education software, not signals.
- Auth with Supabase (email magic link) and Stripe Checkout for a monthly plan (STRIPE_SECRET_KEY, STRIPE_PRICE_ID, webhook at app/api/stripe/webhook/route.ts that turns access on/off).
- docs/white-label.md: how to set up a new client in under 30 minutes.
Don't add any feature that sends buy/sell signals to other people.
```
**How to tell it worked:** changing config/brand.ts rebrands everything, a test Stripe checkout unlocks the app, cancelling locks it.
⚠️ Selling trade signals or advice to other people can need licenses where you live. Sell the software and the education, not picks. Check with a professional.

### 10. Send approved plans to Alpaca's paper trading account
> ✅ **Already built** (Settings → Keys, and the Alpaca panel on Desk). Keep this prompt as a reference for how it works.

**What it does:** when you approve a plan, it's also sent as a real order to your Alpaca **paper** account (Alpaca's practice sandbox), so you see broker-grade fills.
```
[SAFETY BLOCK]

Add an optional broker connection to Alpaca PAPER trading only:
- lib/broker/alpaca-paper.ts using ONLY https://paper-api.alpaca.markets (hard-code this URL, never read it from settings).
- On approve: submit a bracket order (stop entry at the trigger, stop loss, take profit) with the plan's share size. Store the Alpaca order id on the plan. Poll order status on each refresh and show "Sent to Alpaca paper" on the plan.
- Settings toggle "Send approved plans to my Alpaca paper account" (off by default) with the text: "Practice account only. No real money."
- If any Alpaca call fails, keep the internal paper trade going and show the error.
Do NOT add any live-money trading. Do not add a setting for the live API URL.
```
**How to tell it worked:** approving a plan shows a new order in your Alpaca paper dashboard (app.alpaca.markets → Paper).

⚠️ **About live trading.** This course doesn't add real-money trading, on purpose. If you ever go live, it's your own decision outside this app: start tiny (0.25% risk), only after 2+ months of paper results you've reviewed, with money you can afford to lose completely. Most day traders lose money.

---

Paper trade first. Not financial advice. Educational tool.
