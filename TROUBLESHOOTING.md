# 🛠️ Troubleshooting

Find what you see, do the fix. Still stuck? Copy **everything** in the black window and paste it into Claude with: "This is my Prosper AI Day Trader. It's a Next.js app I start with a launcher. Here's what the window says. What's wrong and what exactly do I do?" (Delete any line that has a key in it first.)

## Starting the app

| You see | Why | Fix |
|---|---|---|
| "Node.js isn't installed" / "node: command not found" | Node isn't on your computer | Install the **LTS** version from https://nodejs.org. Restart your computer. Double-click the launcher again. |
| "Node.js 18 is too old" | You need 20 or newer | Install the LTS version from https://nodejs.org (it replaces the old one). |
| Mac: "Apple could not verify… is free of malware" / "Not Opened" | macOS blocks downloaded scripts | Click **Done** (never Move to Trash). System Settings → **Privacy & Security** → scroll to the bottom → **Open Anyway** → your Mac password → **Open Anyway**. Only needed once. (Older macOS: right-click the file → Open → Open.) |
| Mac: "permission denied" | The zip lost the "can run" flag | Open Terminal, type `chmod +x ` (with a space), drag the launcher into the window, press Enter. |
| Windows: "Windows protected your PC" | SmartScreen warning for new files | Click **More info** → **Run anyway**. |
| Windows: window flashes and closes | Usually Node missing | Open PowerShell in the folder and run `.\"Start (Windows).bat"` to read the message. |
| "npm install failed" / ETIMEDOUT / ECONNRESET | Network blocked downloads | Try another network (phone hotspot). Delete the `node_modules` folder. Run the launcher again. |
| "EACCES" / "operation not permitted" | Folder is protected | Move the folder to Documents (Windows: out of OneDrive). |
| "Port 3000 is already in use" | The app (or another app) is already running | Close the other black window. Or restart your computer. |
| Stuck on "Starting…" for over 3 minutes | First run compiles everything | Wait one more minute. Then press Ctrl + C, close the window, double-click again. |

## Using the app

| You see | Fix |
|---|---|
| Browser says "This site can't be reached" | The black window was closed. Double-click the launcher again. |
| "Can't reach the app. Is the black window still open?" | Same as above. |
| No plans on Today | Normal: waiting is part of the job. In demo, click **Next candle**. |
| Approve button is grey | Live mode only allows approvals 9:30 AM to 4:00 PM ET on market days. |
| "Too late: this plan expired" | Plans expire 15 minutes after the setup. Decide faster or wait for the next one. |
| "Sized by your cash, not your risk" | Not an error. With no leverage, your cash limits the size. Your loss is smaller than your limit. |
| "Daily loss limit hit" | Working as designed. No new trades until tomorrow. |
| "The demo session is over" | Settings → Reset → **Replay the demo session**. |
| Numbers look weird after editing files | Settings → Reset → **Reset paper account**. Still weird: delete `data/store.json` with the app stopped. |

## Keys

| You see | Fix |
|---|---|
| "Alpaca rejected your keys" | Use the keys from the **Paper** account. Paste both again with no spaces. |
| "Alpaca returned no candles" | Check the tickers in Settings are real US tickers (SPY not S&P). |
| "Claude/Grok rejected the API key" | Paste it again. Make sure billing/credits are set up on the provider site. |
| "doesn't know the model" | Clear the model field in Settings → Keys to use the default. |
| "rate limit or no credits left" | Add credits on the provider site. The app keeps working with the built-in rules. |

## Start completely fresh
Stop the app, delete the `data` folder and the `.env.local` file, double-click the launcher. Everything is back to first launch (your keys are gone too).
