#!/usr/bin/env bash
# Fails if the test keeper changed anything but tests, or weakened one.
# Usage: path-guard.sh   (compares the working tree, including new files, with HEAD)
set -euo pipefail
git add -A -N .
CHANGED=$(git diff --name-only --no-renames HEAD)
[ -n "$CHANGED" ] || { echo "No tests added"; exit 0; }
BAD=$(grep -Ev '^(spec/proof/[a-z-]+\.yaml|spec/scenarios/(flows|rules)/[A-Za-z0-9._-]+\.(yaml|json)|spec/scenarios/README\.md|(src|worker/test)/[A-Za-z0-9._/-]+\.test\.tsx?)$' <<<"$CHANGED" || true)
if [ -n "$BAD" ]; then echo "::error::Changed outside the tests:"; echo "$BAD"; exit 1; fi
GONE=$(git diff --name-only --no-renames --diff-filter=D HEAD)
if [ -n "$GONE" ]; then echo "::error::Tests removed:"; echo "$GONE"; exit 1; fi
if git diff HEAD | grep -E '^\+.*\b(it|test|describe)\.(skip|only|todo|fails)\b'; then echo "::error::Tests may not be switched off"; exit 1; fi
if git diff HEAD | grep -qE '(sk-ant|gh[pos]_|github_pat_|cfut_|AKIA)[A-Za-z0-9_-]{8,}'; then echo "::error::Something looks like a key"; exit 1; fi
echo "path-guard: ok"; echo "$CHANGED"
