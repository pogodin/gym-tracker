# AI request loop

How a change the in-app assistant cannot make today becomes a new block in the app, with as little
of the owner's time as is safe. Test plan: `docs/testing/ai-assistant-e2e.md`.

```mermaid
flowchart LR
  U[User asks in the app] --> W{Worker /ai/layout}
  W -->|existing blocks can do it| A[Applied at once, undo]
  W -->|core action| R[Refused, no issue]
  W -->|needs a new block| I[Issue ai-request]
  I --> P[ai-build: pick, 1 per run, 2 per day]
  P --> T[Triage: read-only, JSON]
  T -->|decline / needs-owner| C[Comment + label]
  T -->|build| B[Builder sees only the JSON]
  B --> G[Path guard + tests]
  G --> PR[PR ai-request/N] --> RV[CI + AI review] --> O[Owner approves UI] --> M[Merge, new APK]
```

## Stages

| Stage | Where | Sees | Can do |
|---|---|---|---|
| File | Worker `issues.ts` | The user's words, screen, anon id | Create one issue (labels `ai-request`), +1 on duplicates, 5 per user per day |
| Pick | `ai-build.yml` job `pick` | Issue numbers | Label `ai-build:started`; stops at the daily limit or when `AI_BUILD_ENABLED` is not `true` |
| Triage | job `triage`, prompt `.github/ai-build/triage-prompt.md` | The issue as data, the catalog | Read files only; answer strict JSON: build / decline / needs-owner |
| Build | job `build`, prompt `.github/ai-build/builder-prompt.md` | Only the triage JSON | Edit files, run tests; no GitHub write token, no credentials in `.git` |
| Guard | `.github/ai-build/path-guard.sh` (run twice) | The diff | Fail on paths outside `src/ui/blocks/`, tests, `worker/src/recorded.ts`; on catalog edits; on network, eval or raw HTML |
| PR | job `open-pr` | The patch | Push `ai-request/N`, open the PR with `FACTORY_MERGE_TOKEN`; never runs the builder's code |
| Review | `ai-review.yml` | The PR | New blocks are UI, so the owner approves on the dashboard (AI-6) |

## Where a new block lives

`src/ui/blocks/catalog.ts` (append-only list), `src/ui/blocks/<Id>.tsx`, `src/ui/blocks/renderers.tsx`.
`blocks.ts` adds the generated entries to the catalog and `CATALOG_VERSION = 1 + entries`, so the
Worker can tell which blocks an app version has. `Slot` falls back to the generated renderers, so no
screen code changes.

## Switches and limits

- `AI_BUILD_ENABLED` (repo variable): `true` turns the loop on; anything else is off (kill switch).
- `AI_BUILD_PER_DAY` (repo variable, default 2).
- Secrets: `CLAUDE_CODE_OAUTH_TOKEN` (triage, build; a repository secret), `FACTORY_MERGE_TOKEN` (open the PR so CI and review run; in the environment `factory`, which opens only for runs from `main`).

## Not yet

- Delivery to the requesting user after the release (AI-6): store the request with its catalog version,
  and on app start ask `GET /ai/pending?catalogVersion=N` to re-run it. Next PR after this loop works.
- A nightly canary that runs the live model on the recorded requests.
