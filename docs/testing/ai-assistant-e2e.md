<!-- spec: covers=scripts/e2e-web/**,playwright.config.ts -->
# AI assistant: end-to-end test plan

Covers the two promises of the in-app assistant (spec/features/ai-assistant.md):

1. **On the fly.** If the existing blocks can do it, the interface changes at once, survives a restart, and can be undone (AI-1..AI-4, AI-9).
2. **Not yet possible.** The user gets an honest answer, and the request reaches the developer as one GitHub issue labelled `ai-request`, without personal data (AI-5). An agent can then build it and the next release applies it for that user (AI-6).

## The whole loop

```mermaid
flowchart LR
  U[User types a change] --> W[Worker /ai/layout]
  W -->|blocks can do it| P[JSON Patch] --> V{validate: schema + AI-9} -->|ok| A[App applies, undo available]
  V -->|core action removed| R[Refuse, explain, no issue]
  W -->|needs a new block| I[GitHub issue ai-request]
  I --> B[Agent builds the block] --> PR[PR] --> RV[AI review] --> M[Auto-merge] --> APK[New APK]
  APK --> D[App re-runs the stored request for that user]
```

The part from the issue to the new APK is designed in `docs/architecture/ai-request-loop.md` (pending; it changes `.github/` and needs the owner's approval).

## Layers

| Layer | What it proves | Where | Runs |
|---|---|---|---|
| Unit: layout and blocks | Every block follows its props (color, size, shape, align, visible); recorded answers are valid; removing a core action is rejected | `src/ui/layout/adaptive.test.tsx` | `npx vitest run`, every PR |
| Unit: Worker | Recorded answers, AI-9 refusal files no issue, AI-5 issue body has no personal data, duplicates add +1, daily limits | `worker/test/worker.test.ts` | every PR |
| Web end to end | The real app and the real Worker together: UI changes without reload, survives reload, undo; locked block refused with no issue; unmet request files exactly one issue; an unknown exercise gets its muscles from the server (TP-8) | `scripts/e2e-web/ai-flows.cjs` (`npm run test:e2e:ai`) | locally now; CI with the `.github` bundle |
| Android (Maestro) | The same on the APK in an emulator | `spec/scenarios/flows/` | CI with the `.github` bundle |
| Live model canary | The real model still answers the recorded requests the same way | planned `ai-request-canary.yml` | nightly, after approval |

## How the web end-to-end run works

- `scripts/e2e-web/ai-server.ts` runs the real Worker app on Node with an in-memory D1, `AI_MODE=recorded` (no model calls, no cost) and a fake GitHub that only records what it would have filed. `GET /__github` returns those calls.
- The web app is built with `VITE_AUTH_MODE=test`, `VITE_AI_MODE=recorded` and `VITE_API_URL` pointing to that Worker.
- Test logins (`Bearer test:<uid>`, from `VITE_AUTH_MODE=test`) are accepted only outside prod and only on requests that get recorded answers: a recorded Worker, or the `x-ai-mode: recorded` header that `VITE_AI_MODE=recorded` builds send. Against the deployed dev Worker such requests never call the model and never file real issues, so a made-up login cannot spend the API key or file issues.
- `scripts/e2e-web/run-ai.sh` starts both and runs `ai-flows.cjs` (Playwright). `npm run test:e2e:ai` then also plays the acceptance flows ([flows in the browser](flows-in-browser.md)). Set `PW_CHROMIUM` to use a preinstalled Chromium.

## Scenarios

| # | User says | Expected |
|---|---|---|
| S1 | "make the finish button round" | Finish becomes round at once |
| S2 | "make the app green" | Accent turns green everywhere |
| S3 | reload | Both changes stay |
| S4 | Undo last change | Accent back to blue, finish stays round |
| S5 | "remove the finish button" | Finish stays; reply says it is a core action; no issue |
| S6 | "show my heart rate during the workout" | Honest "can't yet" reply; exactly one issue `ai-request` with the words, screen and `anon-…` id, no user id or email |

To add a scenario: add the recorded answer in `worker/src/recorded.ts`, a unit test, and a flow in `ai-flows.cjs`.
