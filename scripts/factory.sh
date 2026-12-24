#!/usr/bin/env bash
# Fetches the factory's shared testing tools, so that no copy lives here: https://github.com/pogodin/dim-forge/blob/main/factory/testing.md
# They land inside node_modules, where they find this app's own yaml and playwright. FACTORY_REF tries another branch of dim-forge.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=node_modules/.cache/dim-forge
git init -q "$DIR"
if git -C "$DIR" fetch -q --depth 1 https://github.com/pogodin/dim-forge "${FACTORY_REF:-claude/project-thread-5e17ft}"; then git -C "$DIR" checkout -qf FETCH_HEAD
elif [ -e "$DIR/factory/testing/proof.mjs" ]; then echo "warning: dim-forge can't be reached, using the tools fetched earlier" >&2
else echo "error: can't fetch the testing tools from github.com/pogodin/dim-forge" >&2; exit 1; fi
