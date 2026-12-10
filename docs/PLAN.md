# Plan · Prosper AI Day Trader

**One sentence:** a decision-support system for US stocks and ETFs. It reads 5-minute candles, finds setups from 3 rule-based strategies, sizes them with your risk rules, writes a trade plan, and waits for YOU to approve it before paper trading it.

Pipeline (same 10 layers as the course): market data → analyst → strategy engine → risk manager → trade plan → **you approve / reject / modify** → paper execution → journal → analytics → review.

## Screens (one job, one primary action each)
| Screen | Job | Primary action |
|---|---|---|
| Today `/` | review today's trade plans | Approve plan |
| Positions `/positions` | watch open paper trades | Close position |
| Journal `/journal` | learn from closed trades | Run AI review |
| Backtest `/backtest` | test a strategy on past sessions | Run backtest |
| Settings `/settings` | risk rules, watchlist, keys | Save changes |

## Data model (data/store.json, behind lib/store/Store)
settings · account (cash, start) · plans · orders/positions · trades (closed) · notes · reviews · demo clock

## Modes
- Demo (no keys): seeded synthetic 5-min sessions, a demo clock you advance 15 min at a time, seeded demo trade history.
- Live data: Alpaca market data keys (free account, IEX feed).
- AI: Anthropic Claude or xAI Grok key. Without one, the built-in rules write every explanation.
- Paper only. There is no live order code.

## Design tokens
app/tokens.css: bg #0A0A0B, surfaces #111113 / #17171A, hairlines rgba(255,255,255,.06–.08), accent #FF7028 → #FF9D5C, Geist Sans / Geist Mono / Instrument Serif, 4px scale, radius 10–12px, 150–250ms ease-out.
