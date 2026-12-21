# 0001. Screens may call repositories; boundaries are enforced by lint

- Status: **accepted** (Sergey, 2026-12-21)
- Type: architecture
- Change: [PR 31](https://github.com/pogodin/gym-tracker/pull/31)

## Context

The architecture said screens reach data only through the `features` layer, and that a lint plugin enforces it. The plugin was never installed, and the generated [module map](../architecture/diagrams/modules.md) showed screens importing repositories directly (19 imports) and platform wrappers (2).

## Before

Solid: the documented rule. Dotted: what the code did. Nothing checked either.

```mermaid
flowchart TB
  S[Screens] -->|"rule: only this way"| F[features]
  F --> R[Repositories]
  F --> P[Platform wrappers]
  R --> DB[(Database connection,<br/>migrations)]
  S -.->|"19 imports,<br/>against the rule"| R
  S -.->|"2 imports,<br/>against the rule"| P
  linkStyle 4,5 stroke:#d33,stroke-width:2px
```

## After

Solid: allowed. Crossed: lint error on every pull request.

```mermaid
flowchart TB
  S[Screens] --> F[features]
  S -->|"allowed: repository functions"| R[Repositories]
  F --> R
  F --> P[Platform wrappers]
  R --> DB[(Database connection,<br/>migrations)]
  S --x|"blocked by lint"| DB
  S --x|"blocked by lint"| P
  linkStyle 1 stroke:#2a2,stroke-width:2px
  linkStyle 5,6 stroke:#d33,stroke-width:2px
```

## Decision

Correct the rule and turn on enforcement. Screens may import repository functions from `data/repos`, called through the `useRead` / `useAction` hooks from `features`. Screens may not import the database connection, migrations, `sync` or `platform`. ESLint (`no-restricted-imports`) checks this for every area on each pull request.

## Why

All 19 imports already went to repository functions, so screens never touched SQLite: the intent of the old rule held. Moving 19 calls into `features` would add glue code and risk just before acceptance, for no added protection.

## Trade-offs

- Screens depend on repository function signatures, so a repository change can touch screens.
- `features` becomes thinner: it is glue (data provider, assistant, identity), not a mandatory pass-through.

## Alternatives

| Option | Why not |
|---|---|
| Rewrite the code to match the old rule | Same guarantee, more code, risk before acceptance |
| Leave as is | Documentation and code keep disagreeing; nothing stops a screen from importing the database |
