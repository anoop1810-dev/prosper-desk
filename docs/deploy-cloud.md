# Run your desk in the cloud (24/7, Autopilot)

> Paper trading only. The app can only reach Alpaca's **paper** address. Not financial advice.

Your desk needs one always-on server with a small disk. This guide uses **Railway** (about $5 a month on the Hobby plan). Render and Fly.io work the same way with the included `Dockerfile`: one web service, a disk mounted at `/app/data`, and the variables below.

Vercel is **not** a good fit: it can't keep a background loop running every 30 seconds.

## What runs in the cloud
- The app, behind your password (`APP_PASSWORD`).
- A background loop (`lib/runner.ts`) that runs the whole desk every 30 s, browser open or not: data → analyst → setups → Risk Manager → plan → AI check → Autopilot → Alpaca paper.
- Your state (`store.json`) and any keys you save in Settings, on the disk at `/app/data`, so they survive restarts and redeploys.

## 1. Put the project on GitHub (private)
1. Make a **private** repository on github.com (for example `prosper-desk`).
2. Upload this folder to it (or `git push`). `.env.local` and `data/` are git-ignored, so no keys or trades go up.

## 2. Create the service on Railway
1. Go to **railway.com** → **New Project** → **Deploy from GitHub repo** → pick your repository. Railway finds the `Dockerfile` and builds it (3–5 minutes).
2. Open the service → **Settings** → **Volumes** → **Add volume**, mount path **`/app/data`**.
3. **Variables** tab → add:

| Variable | Value | Needed? |
|---|---|---|
| `APP_PASSWORD` | a long password only you know | **Yes** (without it the desk is open to anyone with the link) |
| `ALPACA_KEY_ID` | your Alpaca **Paper** API Key ID (starts with PK) | Yes, for live data and paper orders |
| `ALPACA_SECRET_KEY` | your Alpaca Paper secret | Yes |
| `ANTHROPIC_API_KEY` | your Claude key | Optional: without it the built-in rules do the AI check |
| `DESK_INTERVAL_SEC` | `30` | Optional (minimum 15) |

4. **Settings** → **Networking** → **Generate Domain**. Open it, enter your password.

Keys set here never reach the browser. You can also paste keys in the app's Settings → Keys; those are saved on the volume and take priority.

## 3. Turn it on
1. **Settings → Keys**: press **Test** on Alpaca. It should say "Paper account PA… is active". Test Claude too.
2. Turn on **Send approved plans to my Alpaca paper account**.
3. **Desk** → **Autopilot off** → read the box → **Turn on Autopilot**.

From now on, during market hours (9:30 AM to 4:00 PM ET, market days) the desk takes plans that pass the Risk Manager **and** the AI check, without asking. Your risk rules (1% per trade, 2% daily loss, 3 trades a day, 2 open positions, no leverage) still decide everything. Open trades are closed by 3:55 PM ET.

## 4. Check on it
- **Desk**: the feed shows every cycle, every AI check and every Autopilot trade, from your phone.
- **Journal**: every closed trade with the AI check's one-line reason, plus plans it rejected.
- **app.alpaca.markets → Paper**: the same orders at the broker.

## Stop it
- **Desk → Autopilot on · turn off**: plans wait for you again.
- **Desk → Flatten Alpaca paper account**: cancels every Alpaca paper order and closes every position.
- Railway → service → **Settings → Pause** (or delete the service): stops everything.

## If something's wrong
| You see | Fix |
|---|---|
| "Log in first." | Open the site and enter `APP_PASSWORD`. Changing the variable logs everyone out. |
| Demo mode in the cloud | Alpaca variables missing or wrong. Check them, then Settings → Keys → Test. |
| AI: Built-in rules (orange) | Claude didn't answer (key, credits or outage). The built-in rules are doing the AI check meanwhile. |
| Trades lost after a redeploy | The volume isn't mounted at `/app/data`. |
| Nothing happens at night or weekends | Correct: Autopilot only trades 9:30 AM to 4:00 PM ET on market days. |
