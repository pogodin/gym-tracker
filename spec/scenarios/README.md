# Acceptance scenarios

Builders add scenarios, cases and steps together with their code, without asking. Removing or weakening one needs the label `gate:spec` and Sergey ([what counts as weakening](../../docs/testing/test-keeper.md)). A new scenario counts only when it was seen to fail on a planted break: change one line of the app, run it, undo.

Three kinds:
- **`rules/*.json`: tests-as-data** for business rules. Each file names its rule ID and lists input → expected cases. A Vitest suite in `src/domain/` must load every file here and run every case; CI fails if a file has no runner.
- **`flows/*.yaml`: Maestro end-to-end flows**, run on an Android emulator for PRs to `main` (an iOS simulator is planned). The app runs signed out (anonymous) against a Worker started for that run from the PR's own code, with `AI_MODE=recorded` (recorded model answers, no live LLM), so runs are repeatable.
- **`release/*.yaml`: the release check**, run on the exact APK people install, with real sign-in and sync to a second phone ([release/README.md](release/README.md)). It blocks every PR, and publishing.

Writing flows: Maestro matches `id` and visible text as a **full-match regex** (escape `(`, `)`, `+`). On Android the WebView's accessibility tree joins the texts of one line or one button into a single node, so a value that shares a line with other text needs a pattern such as `"(.* )?145( .*)?"`, or an `id`. Android also keeps the old `id` of an element that is already on screen when its `id` changes (rows that change places, a template renamed in place): restart the app (`stopApp`, `launchApp`) before looking for the new one. A label that is only spoken (`aria-label`) is not found on an element that appeared later: give the element an `id`.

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

| Rule | Covered by |
|---|---|
| WR-1..WR-6 | unit tests in `src/domain/workoutRules.test.ts` (exist) |
| WR-9, WR-10, WR-13, WR-19 | flows/workout-from-template.yaml |
| WR-1, WR-9 (sets of last time) | flows/previous-sets.yaml |
| WR-22 | flows/app-closed-while-typing.yaml |
| WR-12 | flows/template-change-prompt.yaml |
| WR-14 | rules/rest-timer.json |
| WR-15 | Gate 3 on real phones (locked-screen alert) |
| WR-16, AI-2, AI-8 | flows/ai-remove-rest-timer.yaml |
| WR-17 | rules/warmup.json, flows/warmup-and-plates.yaml |
| WR-18 | rules/plate-calculator.json, flows/warmup-and-plates.yaml |
| WR-20 | domain unit test with a fake clock |
| TP-2, TP-3 | flows/template-versions.yaml |
| TP-4, HI-4, HI-5 | flows/template-delete-keeps-history.yaml |
| HI-2, HI-3 | flows/edit-past-workout.yaml |
| HI-3 (timed exercise) | flows/restore-timed-version.yaml |
| TP-5 (type of a new exercise) | flows/template-exercise-types.yaml |
| AI-8 (undo takes back one change) | flows/ai-undo-one-change.yaml |
| AC-3 | rules/units.json, flows/units-switch.yaml |
| AI-4, AI-5 | flows/ai-unmet-request.yaml + Worker test (issue body has no personal data) |
| AI-7, AI-9 | Worker validator tests (ops touching data or locked blocks are rejected) |
| AC-1, AC-2, AC-6, PR-1 | release/ (AC-1 with email; Google's own window stays manual) |
| AI-10 | Worker quota test (21st request in a local day is refused) |
| Others (HI-1, PR-*, AC-1/2/4/5/6/8, AI-1/3/6) | flows added during the build, before Gate 3 |
