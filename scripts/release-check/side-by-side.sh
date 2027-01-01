#!/usr/bin/env bash
# Proves that the development app and the one from Google Play live on one phone: both install, both run at the same
# time, and the development app keeps its data. Run it after run.sh, which leaves the development app installed.
# Usage: scripts/release-check/side-by-side.sh <apk with the store's package>
set -uo pipefail
STORE=ai.pogodin.gymtracker DEV=ai.pogodin.gymtracker.dev
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
fail() { echo "::error::Side by side: $1"; echo "**Side by side: $1**" >> "$SUMMARY"; exit 1; }
# Not `grep -q`: it stops reading at the match, and pipefail then reports the cut-off adb as "not installed".
installed() { [ "$(adb shell pm list packages | tr -d '\r' | grep -cx "package:$1")" = 1 ]; }
running() { [ -n "$(adb shell pidof "$1" | tr -d '\r')" ]; }
first_install() { adb shell dumpsys package "$1" | tr -d '\r' | sed -n 's/^ *firstInstallTime=//p' | head -1; }

installed "$DEV" || fail "the development app is not installed"
! installed "$STORE" || fail "the development build still has the store's package name"
before=$(first_install "$DEV")
adb install "${1:?usage: side-by-side.sh <apk>}" || fail "the store's build does not install beside the development app"
installed "$STORE" && installed "$DEV" || fail "one app replaced the other"
[ -n "$before" ] && [ "$(first_install "$DEV")" = "$before" ] || fail "the development app was installed anew"

for app in "$DEV" "$STORE"; do adb shell am start -W -n "$app/$STORE.MainActivity" >/dev/null; sleep "${SETTLE_S:-10}"; done
running "$DEV" && running "$STORE" || fail "the two apps do not run together"
echo "- The development app and the store's build are installed and run together." >> "$SUMMARY"
adb uninstall "$STORE" >/dev/null
