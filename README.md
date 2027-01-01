# Gym Tracker

Workout tracker for iPhone and Android (React + TypeScript + Capacitor + SQLite). Pilot product of the [dim-forge](https://github.com/pogodin/dim-forge) factory.

## Where things are

| Path | What it is |
|---|---|
| `spec/` | The spec: source of truth. Agents add scenarios freely; promises, and weaker scenarios, change only via `gate:spec` PRs |
| `docs/product/` | Product requirements and the review of the existing code |
| `docs/screens/` | Screen specs (format to be moved into `spec/screens/`) |
| `src/domain/` | Pure business rules with unit tests (rule IDs `WR-n`) |
| `CHANGELOG.md` | What each version brought; a new entry is a release ([docs/ops/release.md](docs/ops/release.md)) |
| `docs/demos/` | Scripts of the demo videos |
| `e2e/maestro/` | End-to-end flows (Maestro) |

## Develop

```bash
npm ci
npm run dev        # web build in the browser
npm test           # unit tests for business rules
npm run lint
npm run build      # typecheck + production build
npm run build:android / build:ios   # native builds via Capacitor
```

CI (`.github/workflows/ci.yml`) runs lint, unit tests and build on every PR, plus `spec-guard`.

PRs merge by themselves: an independent AI reviewer (`.github/workflows/ai-review.yml`) squash-merges on approval and green CI, and escalates architecture, UI and spec changes to Sergey once the other checks are green. Policy: [dim-forge review policy](https://github.com/pogodin/dim-forge/blob/main/factory/review-policy.md). It posts its result as the status `ai-review` and, through its own GitHub App (`dim-forge-reviewer`), as `factory-verdict`. The reviewer runs on `pull_request_target`, which GitHub blocks in public repos by default since 2026-12-02; this repo has an Actions policy (Settings → Actions → Policies, "ai-review.yml") that allows it for that one workflow.
