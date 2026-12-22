# Decisions

App-level decisions for gym-tracker, one file each, numbered. Factory-wide decisions live in [dim-forge](https://github.com/pogodin/dim-forge/tree/main/docs/decisions).

Every record has a **picture**: before and after. The same picture is shown to Sergey **before** he decides, on the decision card. Choose it by decision type:

| Decision type | Picture |
|---|---|
| Architecture | Before / after component diagram |
| Data | Before / after table diagram, plus what happens to existing data |
| UI | Before / after screenshots |
| Behaviour or flow | Sequence or state diagram |
| Priority | Effort / value quadrant |
| Cost | Small table with numbers |

Sections: Context, Before, After, Decision, Why, Trade-offs (risks go here), Alternatives.

| # | Decision | Status |
|---|---|---|
| [0001](0001-screens-may-call-repositories.md) | Screens may call repositories; boundaries are enforced by lint | accepted 2026-12-21 |
| [0002](0002-exercise-catalogue-and-muscles.md) | Exercise catalogue in the app; muscles of unknown exercises found by the server | proposed |
