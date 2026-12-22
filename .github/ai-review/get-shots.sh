#!/usr/bin/env bash
# Fetches the before/after pictures of this pull request for the reviewer, so that it describes what
# Sergey will see and not what the diff suggests. Called by ai-review.yml, runs from main.
# Usage: get-shots.sh <dir>. Leaves <dir> absent when there are no pictures; never fails the review.
set -uo pipefail
dir="$1"
: "${REPO:?}" "${PR:?}" "${HEAD_SHA:?}"
at="repos/$REPO/contents/pr-$PR/$HEAD_SHA"
raw() { gh api -H 'Accept: application/vnd.github.raw' "$1?ref=ui-shots" 2>/dev/null; }

deadline=$(( $(date +%s) + ${SHOTS_WAIT:-480} ))
until list=$(gh api "$at?ref=ui-shots" --jq '.[].name' 2>/dev/null); do
  # The ui-shots workflow is over and left nothing: no screen can change, or it failed (that blocks the merge by itself).
  over=$(gh api "repos/$REPO/commits/$HEAD_SHA/check-runs?per_page=100" \
    --jq '[.check_runs[] | select(.name == "publish" and .status == "completed")] | length' 2>/dev/null || echo 0)
  if [ "$over" != 0 ]; then
    list=$(gh api "$at?ref=ui-shots" --jq '.[].name' 2>/dev/null) && break  # published between the two calls
    echo "No pictures for this commit."; exit 0
  fi
  if [ "$(date +%s)" -gt "$deadline" ]; then echo "::warning::The pictures did not arrive in time; reviewing without them."; exit 0; fi
  sleep 15
done

mkdir -p "$dir"
raw "$at/manifest.json" > "$dir/manifest.json"
# File names come from a job that ran the pull request's code: take only the expected form.
grep -E '^[a-z0-9-]+-pair\.png$' <<<"$list" | head -20 | while read -r name; do raw "$at/$name" > "$dir/$name"; done
echo "Pictures: $(find "$dir" -name '*-pair.png' | wc -l)"
exit 0
