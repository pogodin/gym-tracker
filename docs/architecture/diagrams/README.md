# Architecture diagrams

The fixed set of views of gym-tracker. Format: Mermaid in Markdown (decided 2026-12-21, see [app-next-steps](../../plans/app-next-steps.md), section 6). GitHub renders them as pictures.

| # | View | Answers | File | How it is kept current |
|---|---|---|---|---|
| 1 | System | What runs where, who talks to whom | [system.md](system.md) | by hand, with the code change |
| 2 | Modules | Code areas and who imports whom | [modules.md](modules.md) | **generated** from imports |
| 3 | Data model | Tables and relations | [data-model.md](data-model.md) | **generated** from migrations |
| 4 | Key flows | Sync, assistant request, workout lifecycle | [flows.md](flows.md) | by hand, with the code change |
| 5 | Screen map | Screens, slots and blocks | planned | to be generated from the block catalog |
| 6 | Spec map | Rules and their checks | [spec-trace.md](../../spec-trace.md) | **generated** from spec and tests |

## Rules

- **Generated views** are rebuilt with `npm run diagrams` (views 2, 3) and `npm run spec:trace` (view 6). `npm test` fails if a committed file differs from what the code produces, so they cannot go stale.
- **Hand-written views** change in the same pull request as the code they describe. [diagram-map.yaml](diagram-map.yaml) lists which code paths each one describes. A pull request touching those paths either updates the diagram or says "no diagram impact: reason" in its description.
- One diagram answers one question. If a picture needs a legend longer than the picture, split it.
- Text in diagrams is English and plain: name things the way the code does.
