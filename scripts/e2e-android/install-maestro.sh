#!/usr/bin/env bash
# Installs one exact release of Maestro, checked against its hash, for CI jobs with an Android emulator.
# To update: change both values; the hash is in checksums_sha256.txt of the release on GitHub.
set -euo pipefail
VERSION=2.14.0
SHA256=8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500

zip=$(mktemp)
trap 'rm -f "$zip"' EXIT
curl -fsSL --retry 5 --retry-all-errors -o "$zip" "https://github.com/mobile-dev-inc/maestro/releases/download/cli-$VERSION/maestro.zip"
echo "$SHA256  $zip" | sha256sum --check --quiet
rm -rf "$HOME/.maestro/maestro"; mkdir -p "$HOME/.maestro"
unzip -q "$zip" -d "$HOME/.maestro"
export MAESTRO_CLI_NO_ANALYTICS=1
"$HOME/.maestro/maestro/bin/maestro" --version
if [ -n "${GITHUB_PATH:-}" ]; then
  echo "$HOME/.maestro/maestro/bin" >> "$GITHUB_PATH"
  echo "MAESTRO_CLI_NO_ANALYTICS=1" >> "$GITHUB_ENV"
fi
