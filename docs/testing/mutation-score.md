<!-- spec: covers=stryker.config.json,vitest.stryker.config.ts,.github/workflows/mutation.yml -->
# Mutation score of the logic

Every Friday `mutation.yml` lets a tool (Stryker) make small changes in the logic, one at a time: a `<` becomes `<=`, a condition is always true, a line disappears. The score is the share of changes that some test notices. The report is an issue labelled `mutation`; the files with the most gaps come first.

- **What is measured:** the domain rules, the sync engine on the phone and on the server, and the data code for workouts, history and import (`mutate` in `stryker.config.json`). Screens are left out: there the tool mostly changes styling. They have [flows and planted breaks](proof-map.md).
- **The floor** is in `mutation.yml`. Below it the report is also a `problem`. Raise it when the score has risen; lowering it is the developer's decision.
- **By hand:** `npm run test:mutation`, about 17 minutes. For one file: `npm run test:mutation -- --mutate src/sync/engine.ts`.
- A change that no test notices is not always a gap: some make no difference. Look at the ones in sync and import first, because there a gap loses data.

How it works for all products: [the factory's testing tools](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md#mutation-score).
