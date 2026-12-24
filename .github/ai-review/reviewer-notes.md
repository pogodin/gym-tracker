
## This repository: gym-tracker
The app: workout tracker, React + TypeScript + Capacitor + SQLite, offline-first. Source of truth for
behaviour is `spec/` (features, scenarios). Business rules live in `src/domain/` with rule IDs `WR-n`
and unit tests. Architecture notes: `docs/architecture/`. Screen specs: `docs/screens/`.

In Step 1 also check:
- it implements what the referenced spec says; edge cases: offline, empty data, units, dates, migrations;
- every behaviour change has unit tests and keeps the `WR-n` rule IDs consistent;
- no secrets or API keys are shipped in the app; SQLite schema changes have a migration;
- `no diagram impact: <reason>` is a claim like `No spec impact`, and a diagram listed in
  docs/architecture/diagram-map.yaml is a spec item.

Tests (rules: docs/testing/test-keeper.md):
- A PR that adds or changes what a user sees or does must bring a flow in `spec/scenarios/flows/` (or a step in one)
  for each separate thing it promises; a calculation needs a unit test. Missing: a "major" finding. A refactor that
  changes no behaviour needs none.
- Each new or changed promise has a case in `spec/proof/` for every part that can break on its own (docs/testing/proof-map.md).
  A part without a case: "major". CI proves that the test notices its break; you judge whether the break is one a real change
  could make. A break so broad that any test would notice it, or a repaired break that became one: "major".
- A new flow reads the result back from another screen or after a restart, not from a message, and its expected
  value was not already on the screen. A flow whose first comment names a rule it does not check: "major".
- An edited flow must not have become easier to pass through a changed tap, input or added step. `spec-guard` sees only
  removed and changed checks. If it has: "major".
- Decisions and calculations inside a screen component, where no unit test reaches them: "minor".

In Step 2 also escalate when the PR:
- changes the backend, sync, analytics or the AI provider;
- changes what the user can do in a way the spec or screen specs do not already describe;
- changes what the product promises (`spec/` outside `spec/scenarios/`), weakens or removes a scenario, or changes
  permissions or privacy. Added scenarios and tests are not his decision.

For UI changes describe the screen as a user sees it ("Before: the Start button is at the bottom...").
