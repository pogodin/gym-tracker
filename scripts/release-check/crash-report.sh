#!/usr/bin/env bash
# Crash reports of the APK people install really leave the phone: one JavaScript error and one crash of the Android part.
# Firebase has no way to ask what arrived, so this reads what the SDK says in the phone's log.
# Usage: scripts/release-check/crash-report.sh   (the app is installed, an emulator is running)
set -uo pipefail
APP=com.gymtracker.app
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
cd "$(dirname "$0")"

seen() { # seen <pattern> <seconds>: waits for a line of the SDK
  for _ in $(seq "$2"); do adb logcat -d | grep -E "$1" | tail -1 | grep . && return 0; sleep 1; done
  echo "::error::Crash reports: nothing in the phone's log matches: $1"
  adb logcat -d | grep -iE "crashlytics|TRuntime|AndroidRuntime" | tail -60
  echo "- crash reports: **failed**" >> "$SUMMARY"
  exit 1
}
start() { adb shell am start -W -n "$APP/.MainActivity" >/dev/null; sleep 15; }

adb shell setprop log.tag.FirebaseCrashlytics DEBUG
adb shell setprop log.tag.TRuntime.CctTransportBackend DEBUG
adb shell am force-stop "$APP"; adb logcat -c
start
node webview.mjs 'setTimeout(() => { throw new Error("release check: JavaScript error") }, 0)' || exit 1
seen 'FirebaseCrashlytics.*non-fatal' 30
# By process id: the package name can also mean the WebView's helper process, which has no Crashlytics in it.
adb shell am crash "$(adb shell pidof "$APP" | tr -d '\r' | cut -d' ' -f1)"
seen 'FirebaseCrashlytics.*Handling uncaught exception' 30
sleep 3
adb logcat -c
start   # reports leave the phone at the next start
seen 'FirebaseCrashlytics.*report successfully enqueued' 60
seen 'CctTransportBackend.*Status Code: 200' 90
echo "- crash reports: a JavaScript error and a crash were sent" >> "$SUMMARY"
adb shell am force-stop "$APP"
