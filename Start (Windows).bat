@echo off
REM Prosper AI Day Trader - Windows launcher. Double-click me.
setlocal
cd /d "%~dp0"
title Prosper AI Day Trader
set "NEXT_TELEMETRY_DISABLED=1"
set "NPM_CONFIG_UPDATE_NOTIFIER=false"
set "NPM_CONFIG_FUND=false"
set "NPM_CONFIG_AUDIT=false"

echo.
echo   ================================================
echo    PROSPER AI DAY TRADER   (paper trading only)
echo   ================================================
echo.

REM 1. Node.js 20+
where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 goto oldnode
for /f "delims=" %%v in ('node -v') do echo   Using Node %%v

REM 2. install what the app needs - first run, or after an update
node scripts\needs-install.mjs
if errorlevel 1 goto installed
echo   Installing what the app needs - first run only, 1-3 minutes...
if exist package-lock.json (
  call npm ci --no-audit --no-fund --loglevel=error
) else (
  call npm install --no-audit --no-fund --loglevel=error
)
if errorlevel 1 goto installfail
node scripts\needs-install.mjs --mark
:installed

REM 3. port check
node scripts\port-free.mjs 3000
if errorlevel 1 goto portbusy

REM 4. start - on this computer only - and open the browser when ready
echo   Starting... keep this window open. It IS the app. Press Ctrl + C to stop.
start "" /b node scripts\wait-and-open.mjs
call npx next dev -H 127.0.0.1 -p 3000
exit /b 0

:nonode
echo   Node.js is not installed.
echo   1. Go to https://nodejs.org and download the LTS version - the big button.
echo   2. Install it with the default options.
echo   3. Restart your computer, then double-click this file again.
goto fail

:oldnode
echo   Your Node.js is too old. Install the LTS version from https://nodejs.org - version 20 or newer.
goto fail

:installfail
echo.
echo   npm install failed. Check your internet - school or work wifi often blocks it, try a phone hotspot.
echo   Then delete the node_modules folder and double-click this file again. See TROUBLESHOOTING.md.
goto fail

:portbusy
echo   Port 3000 is already in use. The app is probably open in another window. Close that one first.
goto fail

:fail
echo.
pause
exit /b 1
