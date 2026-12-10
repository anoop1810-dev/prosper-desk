# 📈 Prosper AI Day Trader · START HERE

> Paper trading only. Not financial advice. Educational tool.

## 1. What you're building + why it matters

An AI research team for day trading US stocks and ETFs. It reads 5-minute candles, finds setups from 3 strategies (opening range breakout, trend pullback, VWAP reclaim), sizes every trade with your risk rules, and writes a plan. **Nothing happens until you approve it.** Then it paper trades it with fake money and journals the result.

It doesn't make you money by itself. It builds the skill and the track record you need before real money is ever on the line, and it's a system you can upgrade into your own product (see UPGRADE-PROMPTS.md).

## 2. Open it in 3 steps

1. **Unzip** the folder and move it to **Documents** (not Downloads, and on Windows not inside OneDrive).
2. **Double-click the launcher.**
   - Mac: `Start (Mac).command`. The first time, macOS says it "could not verify" the file. Click **Done** (not Move to Trash), open **System Settings → Privacy & Security**, scroll to the bottom, click **Open Anyway**, enter your Mac password, then **Open Anyway** again. Only once.
   - Windows: `Start (Windows).bat`. Blue "Windows protected your PC" box? **More info** → **Run anyway**.
3. **It opens.** First time takes 1–3 minutes (it downloads what it needs). Your browser opens **http://localhost:3000** by itself.

You need **Node.js 20 or newer**. No Node? The launcher tells you. Get it at **https://nodejs.org** (the big LTS button), install it, restart your computer, double-click again.

Keep the black window open. It *is* the app. Close it to stop.

## 3. Tour (one line each)

- **Today**: trade plans waiting for you, with a chart, the reasons, and the exact risk. Approve, modify or reject.
- **Desk**: your trading desk as a live map of 10 agents. Watch messages move between them, tap one to see what it's doing, decide on plans, and see your Alpaca paper account.
- **Positions**: your open paper trades. Stops, targets and time stops are managed every 5 minutes.
- **Journal**: every closed trade, stats by strategy, notes, and an AI review with one thing to change.
- **Backtest**: replay past sessions through the same rules to see how a strategy behaves.
- **Settings**: your risk rules, strategies, watchlist and keys.

It starts in **demo mode**: made-up candles and a demo clock. Click **Next candle** on Today to move time forward 5 minutes and watch orders fill and exit.

## 4. Go live (add your keys)

You don't need keys to learn. When you're ready, open **Settings → Keys**:

| What | Where to get it | Paste it into | Cost |
|---|---|---|---|
| Live market data + your Alpaca paper account | https://app.alpaca.markets/signup → Paper Trading → API Keys → Generate | **Alpaca (paper account)**: API Key ID + Secret Key → **Save** → **Test** | $0 (free IEX data, paper account) |
| AI explanations (pick one) | Claude: https://console.anthropic.com/settings/keys · Grok: https://console.x.ai | **Claude** or **Grok** → **Save** → **Test** | usually cents a day |

With Alpaca keys, the top pill turns green ("Live data · Alpaca") and the clock is real New York time. Plans can only be approved 9:30 AM to 4:00 PM ET on market days. **Orders are still paper.** This app has no code that can place a real trade.

### Connect your Alpaca paper account (optional)

1. Save your Alpaca **Paper** keys as above. **Test** should say "Paper account PA… is active".
2. Turn on **Send approved plans to my Alpaca paper account** (under the keys, or in the Alpaca panel on **Desk**).
3. Approve a plan during market hours. It goes to Alpaca as one bracket order: entry at the trigger, stop loss and take profit, same share size.
4. Watch it on **Desk** (Alpaca Bridge agent + Alpaca panel) and on app.alpaca.markets → Paper.

The app only ever talks to Alpaca's paper address (`paper-api.alpaca.markets`), hard-coded. If a plan expires, its Alpaca order is cancelled. If the app's paper desk closes a trade (time stop, end of day, by hand), the Alpaca shares are closed too. **Flatten Alpaca paper account** on Desk cancels and closes everything there.

### Let it trade for you, in the cloud (optional)
- **AI check**: with a Claude key saved, Claude reads every plan and confirms or rejects it in one line before it can be taken. A reject means nobody can take it. The reason shows on the plan and in your **Journal**. No key, or Claude down? The built-in rules do the check and the header shows **AI: Built-in rules**.
- **Autopilot** (Desk → **Autopilot off** → confirm): plans that pass your risk rules **and** the AI check are taken without asking. Paper only. Your risk rules still decide everything.
- **24/7 in the cloud**: follow **docs/deploy-cloud.md** (about 15 minutes, about $5 a month). Always set a password.

## 5. How to test it's working

1. Today shows at least one plan marked **Waiting for you**.
2. Click **Approve plan**. You see "Approved. Paper order working…".
3. Click **Next candle** a few times. The plan turns **Filled** and the trade shows on **Positions**.
4. Keep clicking until it hits the stop or target. It lands in **Journal** with its R.
5. **Backtest** → **Run backtest** shows stats and an equity curve.
6. **Desk** → **Play session**: dots move between the agents, the feed fills up, and it pauses when a new plan needs you.

## 6. Common errors → fixes

| You see | Fix |
|---|---|
| "Node.js isn't installed" | Install the LTS version from https://nodejs.org, restart your computer, double-click again. |
| Mac: "Apple could not verify…" / "Not Opened" | Click **Done**. System Settings → Privacy & Security → scroll down → **Open Anyway** → password → **Open Anyway**. |
| Mac: "permission denied" | Open Terminal, type `chmod +x ` (with a space), drag `Start (Mac).command` in, press Enter. |
| "npm install failed" | Check your internet (school/work wifi often blocks it, try a hotspot). Delete the `node_modules` folder and try again. |
| "Port 3000 is already in use" | The app is already open in another black window. Close that one first. |
| Browser shows "can't be reached" | The black window was closed. Double-click the launcher again. |
| "Alpaca rejected your keys" | Paste both keys again, no spaces. Use keys from the **Paper** account. |
| "Claude rejected the API key" / "rate limit or no credits" | Paste the key again. Check billing on the provider's site. The app keeps working with the built-in rules. |
| "Market's closed" on Approve | Live mode only approves 9:30 AM to 4:00 PM ET. Remove the Alpaca keys to use the demo any time. |

More in **TROUBLESHOOTING.md**.

## 7. ✅ You're done when

- [ ] Today shows a plan with a chart and the buttons **Approve plan / Modify / Reject**
- [ ] You approved a plan, it filled, and the closed trade is in your **Journal** with an R value
- [ ] You ran one **Backtest**
- [ ] (optional) **Settings → Keys** shows a green "Saved" pill and **Test** says the key works

## 8. Next: open UPGRADE-PROMPTS.md

10 copy-paste prompts for Claude Code, from "make it yours" to "run it for a client".

Paper trade first. Not financial advice. Educational tool.
