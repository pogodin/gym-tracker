#!/usr/bin/env bash
# Runs the acceptance flows (spec/scenarios/flows) with Maestro on a running emulator, against a
# Worker started for this run (recorded AI answers, a stand-in for GitHub). Flows that fail run once more; one that
# passes only then is reported as flaky. Usage: [SHARD=2/4] scripts/e2e-android/run.sh <apk>
# SHARD=2/4 runs the second of four parts of the flows; without it all flows run.
set -uo pipefail
APK=${1:?usage: run.sh <apk>}
cd "$(dirname "$0")/../.."
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
PORT=8787
FLOWS=/tmp/flows

# One process (no npx wrapper), so the trap really stops it. If something else already holds the port, our
# Worker exits: check that it is alive, or the flows would test whatever answers there.
node --import tsx scripts/e2e-web/ai-server.ts "$PORT" > worker.log 2>&1 &
WORKER=$!
trap 'kill "$WORKER" 2>/dev/null || true' EXIT
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors "http://localhost:$PORT/health" >/dev/null && sleep 2 && kill -0 "$WORKER" || {
  echo "::error::The local Worker did not start (not an app bug)"; cat worker.log; exit 1; }

# The flows stay as written. Maestro reads the WebView through Chrome DevTools, because Android leaves
# nodes added later out of the accessibility tree, and waits for the first screen after a cold launch.
rm -rf "$FLOWS"; mkdir -p "$FLOWS"
cp spec/scenarios/flows/*.yaml .github/e2e-diag/_ready.yaml "$FLOWS/"
sed -i '1i androidWebViewHierarchy: devtools' "$FLOWS"/*.yaml
# The flows name the app as the store knows it; the build under test is the development app.
sed -i 's/^appId: ai\.pogodin\.gymtracker$/&.dev/' "$FLOWS"/*.yaml
sed -i -E 's/^- launchApp: \{ clearState: true \}$/&\n- runFlow: _ready.yaml/' "$FLOWS"/*.yaml

adb reverse "tcp:$PORT" "tcp:$PORT"   # localhost on the phone is this machine
adb install -r "$APK" || exit 1
adb shell settings put global hide_error_dialogs 1
adb shell am force-stop com.google.android.apps.nexuslauncher || true
sleep 20
# The first launch after a cold boot is slow enough to lose the first tap of the first flow. Take that launch
# here, outside any flow; every flow starts the app again from an empty state.
adb shell am start -W -n ai.pogodin.gymtracker.dev/ai.pogodin.gymtracker.MainActivity
sleep 20
adb shell am force-stop ai.pogodin.gymtracker.dev

failed() { # names of the failed flows in a JUnit report
  python3 -c "import sys, xml.etree.ElementTree as E; print(' '.join(t.get('name') for t in E.parse(sys.argv[1]).iter('testcase') if t.find('failure') is not None or t.find('error') is not None))" "$1"
}

SHARD=${SHARD:-1/1}
ALL=$(ls "$FLOWS"/*.yaml | grep -v '/_' | awk -v i="${SHARD%/*}" -v n="${SHARD#*/}" 'NR % n == i % n')
[ -n "$ALL" ] || { echo "::error::No flows in part $SHARD"; exit 1; }
echo "### Acceptance flows on the Android emulator, part $SHARD" >> "$SUMMARY"
if maestro test --format junit --output maestro-report.xml --debug-output maestro-debug $ALL; then
  echo "All $(echo "$ALL" | wc -l) flows passed." >> "$SUMMARY"; exit 0
fi
FIRST=$(failed maestro-report.xml)
[ -n "$FIRST" ] || { echo "::error::Maestro failed without naming a flow"; exit 1; }
if maestro test --format junit --output maestro-report-retry.xml --debug-output maestro-debug $(printf "$FLOWS/%s.yaml " $FIRST); then
  echo "::warning::Flaky flows, passed only on the second attempt: $FIRST"
  echo "**Flaky**, passed only on the second attempt: $FIRST" >> "$SUMMARY"
  exit 0
fi
SECOND=$(failed maestro-report-retry.xml)
echo "::error::Flows failed twice: $SECOND"
echo "**Failed twice:** $SECOND. Screenshots are in the maestro-results artifact." >> "$SUMMARY"
# Agents read job logs but cannot download artifacts, so the failure screenshots go into the log too.
find maestro-debug -name "*.png" | head -10 | while read -r f; do echo "FAILSHOT $f"; base64 -w0 "$f"; echo; done
# What Maestro believed was on the screen, which can differ from the picture (old ids, joined texts).
python3 - <<'PY' || true
import glob, json
def nodes(n):
    a = n.get('attributes') or {}
    if a.get('text') or a.get('resource-id'): yield {k: a[k] for k in ('resource-id', 'text', 'bounds') if a.get(k)}
    for c in n.get('children') or []: yield from nodes(c)
def trees(x):
    if isinstance(x, dict):
        if isinstance(x.get('hierarchyRoot'), dict): yield x['hierarchyRoot']
        for v in x.values(): yield from trees(v)
    elif isinstance(x, list):
        for v in x: yield from trees(v)
files = [f for f in glob.glob('maestro-debug/**/*', recursive=True, include_hidden=True) if not f.endswith('.png')]
print('REPORT FILES', *files, sep='\n  ')
for f in files:
    if not f.endswith('.json'): continue
    for t in trees(json.load(open(f))):
        print('SCREEN', f)
        for n in nodes(t): print('  ', json.dumps(n, ensure_ascii=False))
PY
adb logcat -d | grep -E "Capacitor/Console" | grep -iE "error|uncaught|warn" | tail -60
exit 1
