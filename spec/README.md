# Spec (protected)

The spec is the source of truth for gym-tracker. Code is derived from it; if they disagree, the spec wins and is fixed first.

- What the product promises (everything here outside `scenarios/`) changes only through a pull request labeled **`gate:spec`**, which the developer approves on the dashboard.
- Scenarios may be **added** by anyone, together with the code. Removing or weakening one needs `gate:spec` too. CI (`spec-guard`) tells the two apart: [how](../docs/testing/test-keeper.md).
- Layout:
  - `features/`: features and business rules with IDs (for example `WR-1`), linked from unit tests. Start at [features/README.md](features/README.md).
  - `backlog-v2.md`: ideas left out of v1.
  - `scenarios/`: end-to-end acceptance scenarios (Maestro YAML).
  - `screens/`: screen specs (format from `docs/screens/_TEMPLATE.md`).

Factory rules: [dim-forge/factory/gates.md](https://github.com/pogodin/dim-forge/blob/main/factory/gates.md).
