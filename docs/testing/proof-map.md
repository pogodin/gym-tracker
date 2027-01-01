<!-- spec: covers=scripts/proof/**,scripts/factory.sh,vitest.config.ts,.github/workflows/proof.yml -->
# Proof map

`spec/proof/*.yaml` says for each rule of `spec/features` which cases it has, which test proves each case, and **a planted break that this test must notice**. A test that merely mentions a rule counts for nothing. Accepted by the developer on 2026-12-23 ([design](https://github.com/pogodin/dim-forge/blob/main/docs/design/product-testing-framework.md)).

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

The levels, how to add or repair a case, and what makes a good break: [the factory's testing tools](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md). The program that plants the breaks lives there too; `scripts/factory.sh` fetches it before each run.

## What is checked, and when

- **`npm test`**: every Must rule has a case, every case has a test that exists, every flow proves something, no test names an unknown rule, every flow uses only steps the browser player knows.
- **On a pull request** (`proof` workflow): the breaks of the cases it adds or edits, and of cases whose test file it touches.
- **Every night**: all breaks, shared out over four machines (`PROOF_PART=2/4` runs the second part). A failure opens an issue labelled `proof-map`. Usually a refactor moved the line that the break replaces.
- **Coverage floors**: `npm test` fails when the unit tests run less of the logic than `scripts/proof/coverage-floors.json` says. Screens have no floor: flows cover them.

```bash
npm run proof -- WR-7 HI-4             # the breaks of these rules
npm run proof -- --changed origin/main # what the pull request will run
npm run proof                          # all
```

Set `PW_CHROMIUM` to use a preinstalled Chromium. Breaks are planted in a temporary copy, never in your working tree.

## Who decides

Free: adding cases, closing a gap, repairing a break, raising a floor. The developer decides (`spec-guard`): removing or rewording a case, a lower level, a new gap or manual check, a lower floor.
