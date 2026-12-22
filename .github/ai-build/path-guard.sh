#!/usr/bin/env bash
# Fails if the AI builder changed anything outside what a new block may touch.
# Usage: path-guard.sh <base-ref>   (compares the working tree, including new files, to <base-ref>)
set -euo pipefail
BASE=${1:-HEAD}
git add -A -N .
CHANGED=$(git diff --name-only "$BASE")
[ -n "$CHANGED" ] || { echo "::error::The builder changed nothing"; exit 1; }
ALLOWED='^(src/ui/blocks/[A-Za-z0-9._/-]+|src/ui/[A-Za-z0-9._/-]+\.test\.tsx?|worker/src/recorded\.ts|worker/test/[A-Za-z0-9._/-]+|scripts/e2e-web/ai-flows\.cjs)$'
BAD=$(echo "$CHANGED" | grep -Ev "$ALLOWED" || true)
if [ -n "$BAD" ]; then echo "::error::Changed outside the allowed paths:"; echo "$BAD"; exit 1; fi
# The catalog is append-only: layouts saved with older blocks must keep working.
if git diff -U0 "$BASE" -- src/ui/blocks/catalog.ts | grep -E '^-[^-]' ; then
  echo "::error::src/ui/blocks/catalog.ts may only gain entries"; exit 1
fi
# No new dependencies, network calls or dynamic code in generated blocks.
if git diff "$BASE" -- src/ui/blocks | grep -E '^\+.*(fetch\(|XMLHttpRequest|WebSocket|eval\(|new Function|import\(|dangerouslySetInnerHTML|localStorage|from .(https?:|node:))'; then
  echo "::error::Generated blocks may not use network, dynamic code or raw HTML"; exit 1
fi
echo "path-guard: ok"; echo "$CHANGED"
