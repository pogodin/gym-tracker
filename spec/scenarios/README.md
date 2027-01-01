# Acceptance scenarios

Builders add scenarios, cases and steps together with their code, without asking. Removing or weakening one needs the label `gate:spec` and the developer ([what counts as weakening](../../docs/testing/test-keeper.md)). A new scenario counts only when it was seen to fail on a planted break; the break goes into the [proof map](../proof) and CI plants it.

Three kinds:
- **`rules/*.json`: tests-as-data** for business rules. Each file names its rule ID and lists input → expected cases. A Vitest suite in `src/domain/` must load every file here and run every case; CI fails if a file has no runner.
- **`flows/*.yaml`: Maestro end-to-end flows**, run on an Android emulator for PRs to `main` (an iOS simulator is planned). The app runs signed out (anonymous) against a Worker started for that run from the PR's own code, with `AI_MODE=recorded` (recorded model answers, no live LLM), so runs are repeatable.
- **`release/*.yaml`: the release check**, run on the exact APK people install, with real sign-in and sync to a second phone ([release/README.md](release/README.md)). It blocks every PR, and publishing.

Writing flows: Maestro matches `id` and visible text as a **full-match regex** (escape `(`, `)`, `+`). On Android the WebView's accessibility tree joins the texts of one line or one button into a single node, so a value that shares a line with other text needs a pattern such as `"(.* )?145( .*)?"`, or an `id`. Android also keeps the old `id` of an element that is already on screen when its `id` changes (rows that change places, a template renamed in place): restart the app (`stopApp`, `launchApp`) before looking for the new one. A label that is only spoken (`aria-label`) is not found on an element that appeared later: give the element an `id`. A step takes up to several seconds on the emulator, so a check of a running timer leaves at least a minute to look.

Sync across devices (AC-2) is checked by Worker and data-layer tests (two simulated devices) and by the release check (a second, empty phone). Migrations are checked by data-layer tests on fixture DBs.

## testID convention

Every interactive block exposes stable ids. Indexes are 0-based positions on the screen.

| id | element |
|---|---|
| `start-workout` | central "+" button |
| `template-item-{name}`, `template-start-{name}`, `template-menu-{name}` | template row, its start button, its menu |
| `exercise-{i}` / `exercise-{i}-name` | exercise card / its title |
| `set-{i}-{j}-weight`, `set-{i}-{j}-reps`, `set-{i}-{j}-done`, `set-{i}-{j}-previous`, `set-{i}-{j}-plates` | set row fields; `-done` is a check mark that exists only once reps are entered |
| `add-set-{i}`, `add-exercise`, `add-warmup-{i}` | add buttons |
| `rest-timer`, `rest-timer-plus`, `rest-timer-minus`, `rest-timer-value` | rest timer block |
| `plate-calculator`, `plate-calculator-per-side` | plate calculator sheet |
| `finish-workout`, `cancel-workout`, `elapsed-time` | workout header/footer |
| `journal-list`, `journal-item-{i}`, `workout-edit`, `workout-versions`, `edited-badge` | history |
| `profile`, `settings-units`, `trash`, `trash-item-{i}`, `trash-restore-{i}` | profile and trash |
| `assistant-open`, `assistant-input`, `assistant-send`, `assistant-reply`, `layout-undo`, `layout-reset` | AI assistant |

## Coverage

Which scenario or test proves which rule: [the proof map](../proof), explained in [docs/testing/proof-map.md](../../docs/testing/proof-map.md). A new scenario needs a case there.
