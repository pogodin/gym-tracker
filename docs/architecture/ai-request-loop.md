# AI request loop

How a change the in-app assistant cannot make today becomes a new block in the app, with as little
of the owner's time as is safe. Test plan: `docs/testing/ai-assistant-e2e.md`.

```mermaid
flowchart LR
  U[User asks in the app] --> W{Worker /ai/layout}
  W -->|existing blocks can do it| A[Applied at once, undo]
  W -->|core action| R[Refused, nothing saved]
  W -->|needs a new block| I[Saved in the server's database]
  I --> P[ai-build: pick, 1 per run, 2 per day]
  P --> T[Triage: read-only, JSON]
  T -->|decline / needs-owner| C[State in the queue]
  T -->|build| B[Builder sees only the JSON]
  B --> G[Path guard + tests]
  G --> PR[PR ai-request/N] --> RV[CI + AI review] --> O[Owner approves UI] --> M[Merge, new APK]
```

## Stages

| Stage | Where | Sees | Can do |
|---|---|---|---|
| File | Worker `requests.ts` | The user's words, screen, user id | Save it in D1; equal requests share a number, 5 per user per day |
| Pick | `ai-build.yml` job `pick` | Request numbers | Set the state `started`; stops at the daily limit or when `AI_BUILD_ENABLED` is not `true` |
| Triage | job `triage`, prompt `.github/ai-build/triage-prompt.md` | The words and the screen as data, the catalog; no user id | Read files only; answer strict JSON: build / decline / needs-owner |
| Build | job `build`, prompt `.github/ai-build/builder-prompt.md` | Only the triage JSON | Edit files, run tests; no GitHub write token, no credentials in `.git` |
| Guard | `.github/ai-build/path-guard.sh` (run twice) | The diff | Fail on paths outside `src/ui/blocks/`, tests, `worker/src/recorded.ts`; on catalog edits; on network, eval or raw HTML |
| PR | job `open-pr` | The patch | Push `ai-request/N`, open the PR with `FACTORY_MERGE_TOKEN`; never runs the builder's code |
| Review | `ai-review.yml` | The PR | New blocks are UI, so the owner approves on the dashboard (AI-6) |

**What is public.** This repository, its logs and its pull requests. So the words of a user stay in the database: `worker/ops/requests.mjs` prints only numbers and states, writes the words to a file on the runner for the triage step, and the triage answers without quoting them. Read requests by hand with `wrangler d1 execute`, never in a workflow that prints.

## Where a new block lives

`src/ui/blocks/catalog.ts` (append-only list), `src/ui/blocks/<Id>.tsx`, `src/ui/blocks/renderers.tsx`.
`blocks.ts` adds the generated entries to the catalog and `CATALOG_VERSION = 1 + entries`, so the
Worker can tell which blocks an app version has. `Slot` falls back to the generated renderers, so no
screen code changes.

## Switches and limits

- `AI_BUILD_ENABLED` (repo variable): `true` turns the loop on; anything else is off (kill switch).
- `AI_BUILD_PER_DAY` (repo variable, default 2).
- Secrets: `CLAUDE_CODE_OAUTH_TOKEN` (triage, build; a repository secret), `FACTORY_MERGE_TOKEN` (open the PR so CI and review run; in the environment `factory`, which opens only for runs from `main`).

<!-- spec: covers=worker/src/deliver.ts,src/features/delivery.ts -->
## Back to the person who asked (AI-6)

```mermaid
sequenceDiagram
  actor U as User who asked
  participant A as App, new version
  participant W as Worker
  participant C as Claude
  A->>W: on start or return: GET /ai/pending?catalogVersion=N
  W-->>A: this user's requests whose number is named by a block of version N
  A->>W: POST /ai/deliver: request id + current layout
  W->>W: claim it for 10 minutes, count it as one request
  W->>C: the user's words + the ids of the blocks built for them
  C-->>A: operations, validated like any answer
  A->>A: new layout version (source app_update), note in the journal
  A->>W: POST /ai/delivered: done, also for repeats of the same request
  A-->>U: "You asked: ... I added it for you."
```

- **Nothing is marked by hand.** An entry in `catalog.ts` names the request number (`issue`), and equal requests share it. So a block built by hand for a request also goes into `GENERATED_CATALOG`, or nobody is told.
- **Order of a release:** the Worker first, then the app. `worker.yml` deploys dev when `src/ui/blocks/` changes on `main`; `release.yml` deploys prod and then builds the app for Google Play, both from the released tag. An app that is ahead of its Worker gets nothing until the Worker has the block.
- **An app that is behind** and asks for a block it does not have yet is told to update; nothing is saved.
- **Nothing gets lost or doubled.** A phone that dies on the way leaves the claim to expire. If only the confirmation is lost, the layout version that carries the request id shows that the change is already there.
- The app does not ask at all while its catalog has no generated block, during a workout, or before the first sync of a signed-in phone has brought the user's own layout.

## Not yet

- A nightly canary that runs the live model on the recorded requests.
