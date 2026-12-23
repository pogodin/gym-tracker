# Architecture diagrams

The fixed set of views of gym-tracker. Format: Mermaid in Markdown (decided 2026-12-21, see [app-next-steps](../../plans/app-next-steps.md), section 6). GitHub renders them as pictures.

| # | View | Answers | File | How it is kept current |
|---|---|---|---|---|
| 1 | System | What runs where, who talks to whom | [system.md](system.md) | by hand, with the code change |
| 2 | Modules | Code areas and who imports whom | [modules.md](modules.md) | **generated** from imports |
| 3 | Data model | Tables and relations | [data-model.md](data-model.md) | **generated** from migrations |
| 4 | Key flows | Sync, assistant request, workout lifecycle | [flows.md](flows.md) | by hand, with the code change |
| 5 | Screen map | Screens, slots and blocks | planned | to be generated from the block catalog |
| 6 | Spec map | Rules, their cases and the tests that prove them | [spec/proof](../../../spec/proof), see [proof map](../../testing/proof-map.md) | by hand, with the code change; checked in CI |

## Rules

- **Generated views** are rebuilt with `npm run diagrams` (views 2, 3). `npm test` fails if a committed file differs from what the code produces, so they cannot go stale.
- **Hand-written views** change in the same pull request as the code they describe. Each one carries a marker naming that code:

  ```
  <!-- spec: covers=src/sync/**,worker/src/sync.ts -->
  ## 1. A sync round
  ```

  A pull request that touches the named code either updates the item or has a line `No spec impact: <reason>` in its description, which the reviewer checks against the diff. `scripts/spec-sync.mjs` checks this on every pull request (workflow `spec-sync`); a marker that points at code that is gone also fails `npm test`.
- **The same marker links every hand-written description**, not only diagrams: the sections of [the architecture](../README.md), [adaptive-ui.md](../adaptive-ui.md), [data-model.md](../data-model.md), the [screen pages](../../screens/README.md) and the [test plans](../../testing/ai-assistant-e2e.md). A marker before a heading owns the section (before the title: the whole document), before a code fence it owns that block, otherwise the paragraph or table. This is the factory-wide contract: [dim-forge factory/spec-sync.md](https://github.com/pogodin/dim-forge/blob/main/factory/spec-sync.md). Rules in `spec/` are linked the other way round, by the [proof map](../../testing/proof-map.md).
- One diagram answers one question. If a picture needs a legend longer than the picture, split it.
- Text in diagrams is English and plain: name things the way the code does.
