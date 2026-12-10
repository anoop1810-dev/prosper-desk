#!/bin/bash
# Prosper AI Day Trader · Mac launcher. Double-click me.
# First time macOS blocks it? Click Done, then System Settings → Privacy & Security
# → scroll down → Open Anyway → enter your password → Open Anyway.
cd "$(dirname "$0")" || exit 1
export NEXT_TELEMETRY_DISABLED=1
export NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false

echo ""
echo "  ================================================"
echo "   PROSPER AI DAY TRADER   (paper trading only)"
echo "  ================================================"
echo ""

fail() { echo ""; echo "  $1"; echo ""; read -r -p "  Press Enter to close this window..." _; exit 1; }

# 1. Node.js 20+
if ! command -v node >/dev/null 2>&1; then
  fail "Node.js isn't installed. Get the LTS version from https://nodejs.org (the big button), install it, restart your Mac, then double-click this file again."
fi
MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$MAJOR" -lt 20 ]; then
  fail "Node.js $(node -v) is too old. Install the LTS version from https://nodejs.org (20 or newer), then double-click this file again."
fi
echo "  Using Node $(node -v)"

# 2. install what the app needs (first run, or after an update)
if node scripts/needs-install.mjs; then
  echo "  Installing what the app needs (first run only, 1-3 minutes)..."
  if [ -f package-lock.json ]; then npm ci --no-audit --no-fund --loglevel=error; else npm install --no-audit --no-fund --loglevel=error; fi \
    || fail "npm install failed. Check your internet (school/work wifi often blocks it, try a phone hotspot), delete the node_modules folder, and try again. See TROUBLESHOOTING.md."
  node scripts/needs-install.mjs --mark
fi

# 3. port check
node scripts/port-free.mjs 3000 || fail "Port 3000 is already in use. The app is probably open in another window: close that one first (or restart your Mac)."

# 4. start (on this computer only) and open the browser when ready
echo "  Starting... keep this window open. It IS the app. Press Ctrl + C to stop."
node scripts/wait-and-open.mjs &
npx next dev -H 127.0.0.1 -p 3000
CODE=$?
[ $CODE -ne 0 ] && [ $CODE -ne 130 ] && fail "The app stopped with an error (code $CODE). Read the lines above, or see TROUBLESHOOTING.md."
exit 0
