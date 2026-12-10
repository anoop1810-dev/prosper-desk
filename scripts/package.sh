#!/bin/bash
# Builds dist/Prosper-AI-Day-Trader.zip for members.
# Excludes everything personal or generated, then refuses to ship anything that looks like a key.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="Prosper-AI-Day-Trader"
STAGE="$(mktemp -d)/$NAME"
mkdir -p "$STAGE" dist

# copy the project, minus junk and personal data
tar --exclude='./node_modules' --exclude='./.next' --exclude='./dist' --exclude='./.git' \
    --exclude='./.env' --exclude='./.env.local' --exclude='./.env.*.local' --exclude='./data/*.json' --exclude='./data/*.tmp' --exclude='./data/*.broken-*' \
    --exclude='./docs/screenshots' --exclude='*.log' --exclude='.DS_Store' --exclude='Thumbs.db' \
    --exclude='./tsconfig.tsbuildinfo' --exclude='./next-env.d.ts' -cf - . | tar -xf - -C "$STAGE"
mkdir -p "$STAGE/data" && touch "$STAGE/data/.gitkeep"
chmod +x "$STAGE/Start (Mac).command" "$STAGE/scripts/package.sh"

# secret scan: fail the build on anything key-shaped (test fixtures are allowed)
if grep -rInE "(sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|xai-[A-Za-z0-9]{20,}|PK[A-Z0-9]{16,}|Bearer [A-Za-z0-9._-]{20,}|BEGIN (RSA|OPENSSH) PRIVATE KEY)" "$STAGE" --exclude-dir=tests; then
  echo "✗ Found something that looks like a real key (above). Not packaging." >&2; exit 1
fi
for f in .env .env.local; do [ -e "$STAGE/$f" ] && { echo "✗ $f must not ship" >&2; exit 1; }; done
[ -d "$STAGE/node_modules" ] && { echo "✗ node_modules must not ship" >&2; exit 1; }
grep -rIl --exclude=package.sh "sebastiandziura\|/Users/\|/home/claude" "$STAGE" && { echo "✗ personal path or email found (above)" >&2; exit 1; }

rm -f "dist/$NAME.zip"
(cd "$(dirname "$STAGE")" && zip -qrX -9 "$OLDPWD/dist/$NAME.zip" "$NAME")
echo "✓ dist/$NAME.zip ($(du -h "dist/$NAME.zip" | cut -f1), $(unzip -l "dist/$NAME.zip" | tail -1 | awk '{print $2}') files). No keys, no node_modules."
