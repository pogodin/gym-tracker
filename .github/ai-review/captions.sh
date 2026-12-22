#!/usr/bin/env bash
# Every changed screen on a card must say what changed (Sergey, 2026-12-22). The reviewer sometimes leaves that out
# (gym-tracker#79), so ai-review.yml checks it, asks once more for the missing words only, and otherwise shows no card.
# Env: RESULT (the reviewer's JSON), SCREENS (names, space separated), ROUNDS, MAX_REVIEW_ROUNDS, EXTRA (JSON with the
# words from the second question, if it was asked).
# Outputs: missing (names without words), result (RESULT with the words from EXTRA added).
set -euo pipefail
out="${GITHUB_OUTPUT:-/dev/stdout}"
[ -n "${RESULT:-}" ] || { echo "No review to check."; exit 0; }
# "changes" goes back to the author without a card, unless the round limit turns it into one.
if [ "$(jq -r '.verdict == "changes" or .missing_pictures == true' <<<"$RESULT")" = true ] &&
   [ "${ROUNDS:-0}" -lt "${MAX_REVIEW_ROUNDS:-3}" ]; then echo "No card, no words needed."; exit 0; fi
result=$(jq -c --argjson extra "${EXTRA:-null}" '
  def ok: (.text // "" | test("\\S")) and (.text_ru // "" | test("\\S"));
  ([.decision.ui_changes[]? | select(ok)]) as $have
  | ($have + [$extra.ui_changes[]? | select(ok) | select(.screen as $s | all($have[]; .screen != $s))]) as $all
  | if ($all | length) > 0 then .decision = ((.decision // {}) + {ui_changes: $all}) else . end' <<<"$RESULT")
missing=$(jq -r --arg screens "${SCREENS:-}" '
  [.decision.ui_changes[]?.screen] as $have | $screens | split(" ") | map(select(. != "" and (IN($have[]) | not))) | join(" ")' <<<"$result")
echo "result=$result" >> "$out"
echo "missing=$missing" >> "$out"
if [ -n "$missing" ]; then echo "No words for: $missing"; else echo "Every changed screen has its words."; fi
