#!/usr/bin/env bash
# Starts the local Worker (recorded AI, fake GitHub) and the web app, then runs the AI end-to-end flows.
set -euo pipefail
cd "$(dirname "$0")/../.."
API_PORT=${API_PORT:-8787}; APP_PORT=${APP_PORT:-5174}
setsid npx tsx scripts/e2e-web/ai-server.ts "$API_PORT" & API=$!
VITE_AUTH_MODE=test VITE_AI_MODE=recorded VITE_API_URL="http://localhost:$API_PORT" setsid npx vite --port "$APP_PORT" --strictPort & APP=$!
trap 'kill -- -$API -$APP 2>/dev/null || true' EXIT  # each server runs in its own process group
for _ in $(seq 60); do curl -sf "http://localhost:$APP_PORT/" >/dev/null && curl -sf "http://localhost:$API_PORT/__github" >/dev/null && break; sleep 1; done
APP_URL="http://localhost:$APP_PORT/" API_URL="http://localhost:$API_PORT" node scripts/e2e-web/ai-flows.cjs
