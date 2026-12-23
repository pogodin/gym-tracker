<!-- spec: covers=scripts/proof/**,vitest.config.ts,.github/workflows/proof.yml -->
# Proof map

`spec/proof/*.yaml` says for each rule of `spec/features` which cases it has, which test proves each case, and **a planted break that this test must notice**. A test that merely mentions a rule counts for nothing. Accepted by Sergey on 2026-12-23 ([design](https://github.com/pogodin/dim-forge/blob/main/docs/design/product-testing-framework.md)).

```yaml
HI-4:
  - case: "A deleted workout leaves the journal."
    level: flow
    check: spec/scenarios/flows/deleted-workout-restored-or-gone.yaml
    break:
      file: src/ui/screens/History.tsx
      find: "await run((ctx) => trashWorkout(ctx, w.id));"
      replace: "void trashWorkout;"
```

| Level | Proven by | Break |
|---|---|---|
| `unit` | a Vitest test: `check` is its file, `test` a part of its name. For a rule table, `check` is the JSON file and `test` the name of the case | yes |
| `flow` | a scenario, played in the browser | yes |
| `device`, `release` | a scenario on the Android emulator, or the check of the APK people install | no: 18 minutes for each break |
| `manual` | a person; `reason` says why a machine cannot | no |
| `gap` | nothing yet; `reason` says why | no |

## What is checked, and when

- **`npm test`**: every Must rule has a case, every case has a test that exists, every flow proves something, no test names an unknown rule.
- **On a pull request** (`proof` workflow): the breaks of the cases it adds or edits, and of cases whose test file it touches.
- **Every night**: all breaks, shared out over four machines (`PROOF_PART=2/4` runs the second part). A failure opens an issue labelled `proof-map`. Usually a refactor moved the line that the break replaces.
- **Coverage floors**: `npm test` fails when the unit tests run less of the logic than `scripts/proof/coverage-floors.json` says. Screens have no floor: flows cover them.

```bash
npm run proof -- WR-7 HI-4             # the breaks of these rules
npm run proof -- --changed origin/main # what the pull request will run
npm run proof                          # all
```

Set `PW_CHROMIUM` to use a preinstalled Chromium. Breaks are planted in a temporary copy, never in your working tree.

## Adding or repairing a case

1. One case for each part of the rule that can break on its own. Write it as a statement about the app.
2. Choose a break that a real change could make and that leaves the rest of the app working. `find` must occur exactly once in the file. A break that stops the app from starting is refused. So is one that makes the code loop forever: a run is stopped after 5 minutes.
3. Run it. `NOT PROVEN ... still passes` means that the test is too weak, or that the break changes nothing a user could notice. Find out which before changing either.

Free: adding cases, closing a gap, repairing a break, raising a floor. Sergey decides (`spec-guard`): removing or rewording a case, a lower level, a new gap or manual check, a lower floor.
