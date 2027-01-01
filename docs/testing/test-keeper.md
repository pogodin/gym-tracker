<!-- spec: covers=.github/spec-guard/**,.github/workflows/test-keeper.yml -->
# Keeping the scenarios in step with the app

Accepted by the developer on 2026-12-23, after 32 of 35 planted breaks went unnoticed. Two parts.

```mermaid
flowchart LR
  PR["Pull request"] --> G{"spec-guard:<br/>was something promised<br/>or checked weakened?"}
  G -->|"no: scenarios only added"| R["AI review, merges by itself"]
  G -->|"yes"| S["Label gate:spec:<br/>the developer decides"]
  K["Test keeper, weekly"] --> B["Breaks a copy of the app<br/>in 15 new ways"] --> N["Issue: how many<br/>the tests noticed"]
  B --> T["Pull request with<br/>the missing tests"] --> G
```

## Adding is free, weakening is the developer's

`spec-guard` (`.github/spec-guard/guard.py`, run from the base commit) lets anyone add scenarios, cases and steps. These need the label `gate:spec`, which leads to the developer:

- anything in `spec/` outside `spec/scenarios/` and `spec/proof/`;
- in the [proof map](proof-map.md): a case removed, reworded, proven on a lower level or left without a test; a coverage floor lowered;
- a scenario or case removed or renamed;
- a check in a flow removed, changed, moved or made optional. Restarting the app counts as a check;
- a flow added to `scripts/flows/device-only.json`, the list that the browser skips.

The guard does not see a tap or an input that was changed, or an added step that makes a later check easy. The reviewer looks at those.

## The weekly keeper

`test-keeper.yml` runs on Wednesdays or by hand. The job, its instructions and its guard live in the factory and are the same for every product ([how](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md)); here is only when it runs and which folders it may break. It publishes one issue labelled `test-keeper` with the share of new breaks that were noticed, and one pull request with new tests, reviewed like any other. If it could not run, the issue says so and is labelled `problem`.

- The agent has no write access. A guard rejects everything but added tests, before and after the change leaves the job.
- It runs on the developer's subscription, like the other agents. `FACTORY_AGENTS=off` stops it.
