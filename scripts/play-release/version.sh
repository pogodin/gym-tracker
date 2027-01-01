#!/usr/bin/env bash
# The released version: the top entry of CHANGELOG.md, 0.0.0 before the first release. With `notes`: what it says.
# Whether an entry is a legal release is checked on its pull request (.github/workflows/release.yml).
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ "${1:-}" = notes ]; then awk '/^## /{n++; next} n==1' CHANGELOG.md; exit; fi
V=$(sed -nE 's/^## ([0-9]+\.[0-9]+\.[0-9]+) \(.*/\1/p' CHANGELOG.md | sed -n 1p)
echo "${V:-0.0.0}"
