#!/usr/bin/env bash
# Builds the signed bundle for Google Play: gym-tracker.aab in the current folder (the root of the repository).
# Usage: UPLOAD_KEYSTORE=<file> UPLOAD_PASSWORD=<password> scripts/play-release/build.sh
# TRIAL=1: a pull request proves the build with a throwaway key; the parts only Sergey can make are not required.
set -euo pipefail
FIREBASE=android/app/src/release/google-services.json
WANTED=$(sed -n '/^\[env.prod\]/,/^\[env/ s/.*FIREBASE_PROJECT_ID = "\([^"]*\)".*/\1/p' worker/wrangler.toml)
stop() { echo "::error::$1"; exit 1; }

export UPLOAD_KEYSTORE UPLOAD_PASSWORD
UPLOAD_KEYSTORE=$(realpath "${UPLOAD_KEYSTORE:?the file with the upload key}")
[ -n "${UPLOAD_PASSWORD:-}" ] || stop "UPLOAD_PASSWORD is empty"
[ -n "$WANTED" ] || stop "worker/wrangler.toml names no Firebase project for prod"

VITE_APP_VERSION=$(scripts/play-release/version.sh)   # shown in Profile; Gradle reads the same entry itself
export VITE_APP_VERSION
if [ "${TRIAL:-}" != 1 ]; then
  [ "$VITE_APP_VERSION" != 0.0.0 ] || stop "CHANGELOG.md has no released version"
  # Without this file Gradle would silently take the one of the test project.
  [ -f "$FIREBASE" ] || stop "$FIREBASE is missing: the app would sign in with the test project"
  HAS=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).project_info.project_id' "$FIREBASE")
  [ "$HAS" = "$WANTED" ] || stop "$FIREBASE belongs to $HAS, the server accepts sign-ins of $WANTED"
  URL=$(sed -n 's/^VITE_API_URL=//p' .env.play)
  curl -fsS --retry 5 --retry-all-errors --max-time 10 "$URL/health" || stop "$URL does not answer: the server for real users must be deployed before the app (release.yml)"
fi

npx tsc -b
npx vite build --mode play
grep -rqF "$(sed -n 's/^VITE_API_URL=//p' .env.play)" dist/assets || stop "the build does not point to the server for real users"
npx cap sync android
(cd android && ./gradlew bundleRelease --no-daemon)
cp android/app/build/outputs/bundle/release/app-release.aab gym-tracker.aab

SIGNER=$(keytool -printcert -jarfile gym-tracker.aab 2>/dev/null | sed -n 's/^.*SHA256: //p' | head -1)
KEY=$(keytool -list -v -keystore "$UPLOAD_KEYSTORE" -storepass:env UPLOAD_PASSWORD -alias upload 2>/dev/null | sed -n 's/^.*SHA256: //p' | head -1)
[ -n "$KEY" ] && [ "$SIGNER" = "$KEY" ] || stop "gym-tracker.aab is not signed with the upload key"
echo "gym-tracker.aab is signed with the upload key (SHA-256 $KEY)" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
