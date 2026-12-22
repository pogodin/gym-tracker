#!/usr/bin/env bash
# Fetches the before/after pictures of this pull request for the reviewer, so that it describes what
# Sergey will see and not what the diff suggests. Called by ai-review.yml, runs from main.
# Sergey, 2026-12-22: an interface change without both pictures does not go forward. So this ends one of three ways:
#   - the pictures are in <dir>;
#   - no pictures are needed: the ui-shots check passed and says nothing here can change a screen;
#   - `blocked=<reason>` in $GITHUB_OUTPUT: there is no review and no decision card (act.sh says so on the PR).
# Usage: get-shots.sh <dir>
set -uo pipefail
dir="$1"
: "${REPO:?}" "${PR:?}" "${HEAD_SHA:?}"
at="repos/$REPO/contents/pr-$PR/$HEAD_SHA"
raw() { gh api -H 'Accept: application/vnd.github.raw' "$1?ref=ui-shots" 2>/dev/null; }
blocked() { echo "::error::No pictures: $1"; echo "blocked=$1" >> "${GITHUB_OUTPUT:-/dev/stdout}"; exit 0; }

# The check itself takes at most 15 + 5 minutes; the rest is waiting for a runner.
deadline=$(( $(date +%s) + ${SHOTS_WAIT:-1500} ))
while :; do
  # "<shoot> <publish>" of the latest run: a conclusion, "running", or "" when there is none (yet).
  # Both from one check suite, because other workflows have a `publish` job too.
  jobs=$(gh api "repos/$REPO/commits/$HEAD_SHA/check-runs?per_page=100" --jq '
    def state: if . == null then "" elif .status != "completed" then "running" else .conclusion end;
    [.check_runs[] | select(.app.slug == "github-actions")] as $r
    | ([$r[] | select(.name == "shoot")] | max_by(.id)) as $shoot
    | ([$r[] | select(.name == "publish" and .check_suite.id == $shoot.check_suite.id)] | max_by(.id)) as $publish
    | "\($shoot | state) \($publish | state)"' 2>/dev/null) || jobs=""
  case "$jobs" in
    "success success")
      list=$(gh api "$at?ref=ui-shots" --jq '.[].name' 2>/dev/null) && break ;;   # else: not readable yet
    "success skipped") echo "Nothing here can change a screen: no pictures needed."; exit 0 ;;
    success\ failure|success\ cancelled|success\ timed_out) blocked "the ui-shots check took the pictures but could not store them" ;;
    failure*|cancelled*|timed_out*) blocked "the ui-shots check did not pass, see its log" ;;
  esac
  if [ "$(date +%s)" -gt "$deadline" ]; then
    blocked "the ui-shots check gave no result in time (it does not start while the branch conflicts with main)"
  fi
  sleep 15
done

mkdir -p "$dir"
raw "$at/manifest.json" > "$dir/manifest.json"
# File names come from a job that ran the pull request's code: take only the expected form.
grep -E '^[a-z0-9-]+-pair\.png$' <<<"$list" | head -60 | while read -r name; do raw "$at/$name" > "$dir/$name"; done
names=$(jq -r '.screens[].name' "$dir/manifest.json" 2>/dev/null) || blocked "the list of changed screens is not readable"
while read -r name; do
  [ -z "$name" ] && continue
  [[ "$name" =~ ^[a-z0-9-]+$ ]] && [ -s "$dir/$name-pair.png" ] || blocked "a changed screen has no before/after picture"
done <<<"$names"
# A person confirms every interface change: act.sh sends the pull request to Sergey when this is not 0.
echo "changed=$(grep -c . <<<"$names")" >> "${GITHUB_OUTPUT:-/dev/stdout}"
# The screens that need words: a dark one only when its light twin did not change.
need=""
for name in $names; do
  if [[ "$name" == *-dark ]] && grep -qx "${name%-dark}" <<<"$names"; then continue; fi
  need="$need $name"
done
echo "screens=${need# }" >> "${GITHUB_OUTPUT:-/dev/stdout}"
echo "Pictures: $(find "$dir" -name '*-pair.png' | wc -l)"
