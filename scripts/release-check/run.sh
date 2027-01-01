#!/usr/bin/env bash
# Release check: runs spec/scenarios/release on the given APK. Needs a running emulator and Maestro.
# Usage: scripts/release-check/run.sh <apk> [output folder]
set -uo pipefail
APK=${1:?usage: run.sh <apk> [output folder]}; OUT=${2:-release-check}
# The flows name the app as the store knows it; the build under test is the development app.
FLOWS=$(mktemp -d)
cp "$(dirname "$0")"/../../spec/scenarios/release/*.yaml "$FLOWS/"
sed -i 's/^appId: ai\.pogodin\.gymtracker$/&.dev/' "$FLOWS"/*.yaml
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
mkdir -p "$OUT"

adb install -r "$APK" || exit 1
# A cold emulator can raise "Pixel Launcher isn't responding" over the app.
adb shell settings put global hide_error_dialogs 1
adb shell am force-stop com.google.android.apps.nexuslauncher || true
sleep 15
# The first launch after a cold boot is slow enough to lose the first tap of the first flow. Take that launch
# here, outside any flow; every flow starts the app again from an empty state.
adb shell am start -W -n ai.pogodin.gymtracker.dev/ai.pogodin.gymtracker.MainActivity
sleep 20
adb shell am force-stop ai.pogodin.gymtracker.dev

flow() { # flow <name> <attempt>
  maestro test -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" --debug-output "$OUT/$1-$2" --flatten-debug-output "$FLOWS/$1.yaml"
}

attempt() { # Flows 1 and 2 belong together: the second phone needs the first phone's account.
  EMAIL="release-check-${GITHUB_RUN_ID:-local}-$RANDOM-$1@example.com"
  PASSWORD="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  local result=0
  for f in 1-workout-and-sign-in 2-second-phone; do
    flow "$f" "$1" || { echo "::warning::Release check: $f failed on attempt $1"; echo "- $f: failed on attempt $1" >> "$SUMMARY"; result=1; break; }
  done
  # Delete the throwaway account in every case; on a good run a failure here is a failure (AC-6).
  flow 3-delete-account "$1" || { [ "$result" = 1 ] || { echo "- 3-delete-account: failed on attempt $1" >> "$SUMMARY"; result=1; }; }
  return $result
}

echo "### Release check (the APK people install, on an emulator)" >> "$SUMMARY"
if attempt 1; then echo "Passed." >> "$SUMMARY"; exit 0; fi
if attempt 2; then
  echo "::warning::Release check passed only on the second attempt: flaky"
  echo "Passed on the second attempt: **flaky**, see the failures above." >> "$SUMMARY"
  exit 0
fi
adb logcat -d | grep -E "Capacitor/Console" | tail -100 > "$OUT/console.txt"
echo "**Failed twice.** Screenshots are in the release-check artifact." >> "$SUMMARY"
exit 1
