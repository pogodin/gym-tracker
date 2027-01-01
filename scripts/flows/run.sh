#!/usr/bin/env bash
# Plays spec/scenarios/flows in Chromium: web build + a Worker started for this run (recorded AI answers).
# Usage: npm run test:e2e:flows [-- flow name...]   (fetches the player first; set PW_CHROMIUM to use a preinstalled Chromium)
# RECORD=NAME OUT=FILE.mp4 [CAPTIONS=FILE.json] records docs/demos/NAME.yaml as a video instead (npm run demo).
set -euo pipefail
cd "$(dirname "$0")/../.."
API_PORT=${FLOW_API_PORT:-8789}; APP_PORT=${FLOW_APP_PORT:-5175}
WORK=$(mktemp -d); PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null || true; rm -rf "$WORK"' EXIT

VITE_AUTH_MODE=test VITE_AI_MODE=recorded VITE_API_URL="http://localhost:$API_PORT" \
  node node_modules/vite/bin/vite.js build --outDir "$WORK/dist" --emptyOutDir --logLevel warn
# The browser stand-in for the phone's database looks for its engine next to the scripts.
cp node_modules/sql.js/dist/sql-wasm.wasm "$WORK/dist/assets/"

# No npx wrappers, so that the trap really stops both.
node --import tsx scripts/e2e-web/ai-server.ts "$API_PORT" > "$WORK/api.log" 2>&1 & PIDS+=($!)
node node_modules/vite/bin/vite.js preview --outDir "$WORK/dist" --port "$APP_PORT" --strictPort > "$WORK/app.log" 2>&1 & PIDS+=($!)
for u in "http://localhost:$API_PORT/health" "http://localhost:$APP_PORT/"; do
  curl -fsS --retry 30 --retry-delay 1 --retry-all-errors "$u" >/dev/null || { echo "::error::$u did not start (not an app bug)"; cat "$WORK"/*.log; exit 1; }
done
for p in "${PIDS[@]}"; do kill -0 "$p" || { echo "::error::A server stopped: is its port taken?"; cat "$WORK"/*.log; exit 1; }; done

export FLOW_READY_ID='start-workout|finish-workout'
TOOLS=node_modules/.cache/dim-forge/factory/testing
if [ -n "${RECORD:-}" ]; then
  node "$TOOLS/record.mjs" --url "http://localhost:$APP_PORT/" --out "${OUT:?the video file to write}" ${CAPTIONS:+--captions "$CAPTIONS"} "docs/demos/$RECORD.yaml"
  exit
fi

if [ $# -gt 0 ]; then FLOWS=("${@/#/spec/scenarios/flows/}"); FLOWS=("${FLOWS[@]/%/.yaml}")
else # every flow, except those that need a real phone (scripts/flows/device-only.json)
  mapfile -t FLOWS < <(node -p "const skip = require('./scripts/flows/device-only.json'); require('fs').readdirSync('spec/scenarios/flows').filter((f) => f.endsWith('.yaml') && !f.startsWith('_') && !(f.slice(0, -5) in skip)).map((f) => 'spec/scenarios/flows/' + f).join('\n')")
fi
node "$TOOLS/play.mjs" --url "http://localhost:$APP_PORT/" "${FLOWS[@]}"
