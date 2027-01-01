# Gym-tracker architecture (MVP)

Status: **accepted** 2026-12-20 (gate:architecture). Kept in step with the code by the spec-sync links described in [diagrams/README.md](diagrams/README.md).
Inputs: [spec v1](../../spec/features/README.md) · [dim-forge decision 0002: React + Capacitor](https://github.com/pogodin/dim-forge/blob/main/docs/decisions/0002-mobile-stack-proposed.md) · [dim-forge decision 0003: Cloudflare + Firebase SDKs](https://github.com/pogodin/dim-forge/blob/main/docs/decisions/0003-hosting-platform-proposed.md) · [code review](../product/existing-code-review.md)

Diagrams: [diagrams/](diagrams/README.md) (system, modules, data model, key flows) · Details: [data-model.md](data-model.md) (SQLite schema, migrations, versioning, sync) · [adaptive-ui.md](adaptive-ui.md) (blocks, layout config, AI assistant) · Acceptance: [spec/scenarios/](../../spec/scenarios/README.md)

## 1. Picture

```
 Phone (iOS / Android, one codebase)                 Cloudflare                       Others
┌──────────────────────────────────────┐      ┌───────────────────────────┐
│ React 19 + TypeScript in Capacitor 8  │      │ Worker "gym-api"           │
│                                       │ HTTPS│  /sync   push + pull       │──► Firebase public keys
│ screens ← blocks ← layout config      │─────►│  /ai     layout assistant  │──► Claude API (key only here)
│ domain rules (pure TS)                │ +ID  │  /account delete           │
│ data: SQLite (local, source of truth) │ token│ D1 (SQLite): synced rows,  │
│ sync engine (outbox + cursor)         │      │  quotas, ai_requests       │
│ Firebase Auth + Crashlytics SDKs      │      └───────────────────────────┘
│ Local notifications (rest timer)      │
└──────────────────────────────────────┘
```

**Local-first.** Every screen reads and writes the local SQLite database only. Sync runs in the background when online. The app is fully usable offline and without signing in; signing in turns sync on (AC-1).

<!-- spec: covers=capacitor.config.ts,worker/wrangler.toml,src/platform/** -->
## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| UI | React 19, TypeScript strict, Tailwind, React Router | Existing code; best for config-driven UI |
| Native shell | **Capacitor 8** (upgrade from 7) | Decision 0002 |
| Local DB | `@capacitor-community/sqlite` 8.x (native), `sql.js` in browser/tests | Existing; v8 line supports Capacitor 8 |
| State | Zustand (UI state) + TanStack Query over repositories | Existing |
| Validation | `zod` for layout config, AI output, sync payloads, import files | One schema = types + runtime checks |
| Sign-in | Firebase Auth via `@capacitor-firebase/authentication` (Google, email; Apple with the iPhone version) | Decision 0003; Apple sign-in required by App Store when Google is offered |
| Crash reports | Firebase Crashlytics via `@capacitor-firebase/crashlytics` (section 4) | Decision 0003 |
| Rest timer alert | `@capacitor/local-notifications` + `@capacitor/haptics` | JS timers stop when the phone is locked (WR-15) |
| Push (FCM) | **Not in MVP.** "Your requested change is ready" (AI-6) is shown in-app on next open | Nothing in spec needs remote push yet |
| Backend | Cloudflare Worker (TypeScript, Hono), D1, Wrangler deploys from GitHub Actions | Decision 0003 |
| LLM | Claude via the Anthropic API, called only from the Worker; small/fast model (Haiku class), configurable | Cheap, structured tool output |

<!-- spec: covers=eslint.config.js,scripts/gen-diagrams.mjs -->
## 3. Code layout and boundaries

```
src/
  domain/      pure rules (no React, no DB, no I/O): workout, templates, warm-up, plates, units, rest timer, layout ops
  data/        SQLite: connection, migrations/, transactions; repos/ = repositories, export/import
  sync/        outbox, push/pull client, conflict rules
  ui/kit/      shared building blocks of screens (page, sheet, number field, icons)
  ui/layout/   block catalog, layout config schema, defaults, patch operations, slot renderer
  ui/screens/  screens = slots filled by the renderer
  features/    thin glue: data hooks, identity and sync loop, assistant, API client, rest timer
  platform/    Capacitor plugin wrappers (auth, notifications, files, lifecycle)
worker/        Cloudflare Worker + D1 migrations (own package.json, own tests)
spec/          protected spec + acceptance scenarios
```

Allowed imports, enforced by ESLint (`no-restricted-imports` in `eslint.config.js`) on every PR. Picture, generated from the code: [diagrams/modules.md](diagrams/modules.md).

| Area | May import from |
|---|---|
| `domain` | nothing |
| `platform` | nothing app-specific |
| `data` (connection, migrations, repositories) | `domain` |
| `sync` | `data`, `domain` |
| `ui/*` (screens, layout, kit) | `domain`, `features`, other `ui/*`, and repository functions in `data/repos` |
| `features` | everything below it: `data`, `sync`, `domain`, `platform`, `ui/layout` |

Screens call repository functions (through the `useRead` / `useAction` hooks from `features`, which supply the database context). They never import the database connection, migrations, sync or platform wrappers. *(Updated 2026-12-21: the first version said screens reach data only through `features`; the code calls repositories directly, which keeps the same guarantee with less glue.)*

<!-- spec: covers=src/data/migrate.ts,src/data/migrations/**,src/data/db.ts -->
## 4. Data safety (fixes from the code review)

- **No cascade deletes of history.** Deleting a template or workout sets `deleted_at` (trash). Workouts keep `template_name` copied in, so history shows the name even if the template is gone (TP-4).
- **Migrations**: numbered SQL files, `PRAGMA user_version`, each in a transaction. A copy of the DB file before migrating is planned, not built. CI migrates a fixture DB from the old app forward. A database written by a newer app is refused with a message to update, and nothing is written to it. Rules for changing a schema: [data-model.md](data-model.md#changing-a-schema).
- **Transactions**: every multi-row write (finish workout, save template version, restore, import) goes through one `withTransaction()` helper; partial writes roll back.
- **Versioning**: templates and finished workouts get immutable snapshots on each save (TP-3, HI-3). Restore = new version. Details in [data-model.md](data-model.md).
- **AI can't touch data**: the assistant's only write path is the layout config (AI-7).

<!-- spec: covers=src/platform/crashes.ts,src/main.tsx,scripts/release-check/crash-report.sh -->
### Crash reports

Only the app people install sends them, to Firebase Crashlytics: not the browser version and not the test builds' JavaScript.

- **What is caught**: a crash of the Android part (the SDK), an uncaught JavaScript error or promise, a data file that cannot be opened, and a background sync that fails for any reason but being offline.
- **What leaves the phone**: the kind of error, its text with every quoted part removed (it can repeat what the user typed), the place in the code, the app version, the phone model and Android version, and Crashlytics' own random installation id. Never workouts, names, the email or the account id: `setUserId` is not used.
- One error is sent once per app start, at most 20 in all.
- **Reading one**: the development app shows `<released version>-dev.<run>`, where `<run>` is the number of the `android` run that built it. A frame is `file:line:column` of the built file; `npx vite build --sourcemap` on that commit gives the map.
- Gym Tracker Dev reports to the dev Firebase project, the app from Google Play to the prod one.
- The release check causes a JavaScript error and a crash in the APK and waits until the SDK says that both reports were sent.

<!-- spec: covers=src/sync/**,worker/src/sync.ts,worker/src/auth.ts,src/platform/auth.ts,src/features/identity.ts -->
## 5. Sign-in and sync (AC-1, AC-2)

- On first launch the app signs in **anonymously** with Firebase, so every install has a user id (needed for the AI quota) with no sign-up screen. Signing in with Google or email links that anonymous account, keeping the same id; sync is on only for linked accounts.
- The app sends the Firebase ID token to the Worker as `Authorization: Bearer`. The Worker verifies it (Google public keys, `jose`), user id = Firebase `uid`. `/sync` is refused for anonymous logins, which are free to create. Test logins (dev only) keep a `test:` prefix in their id, so they can never reach a real user's rows.
- Every synced row has a UUID, `updated_at` (hybrid logical clock) and `deleted_at`. Local writes also append to an **outbox**.
- `/sync` push: outbox rows → D1 (stored per user as JSON, keyed by entity + id), each gets a server sequence number. Pull: rows with sequence > the device's cursor.
- **Conflicts**: last writer wins per row by clock, but a deletion for good wins over any edit. Version snapshots are append-only, so an older edit is never lost, only superseded and still visible in version history.
- **App versions differ between phones**: the server keeps stored fields that an older app does not send, an older app skips tables it does not have, and an app that was updated reads everything once more to pick up what it skipped.
- New device / reinstall: full pull, then normal sync.
- **The server's data went back to an earlier moment** (a restored copy): every phone sends all it holds once more ([server-rescue.md](../ops/server-rescue.md)).
- **A failed sync** (offline, server error) is silent in the background: the outbox keeps the changes and the next run retries. Only "Sync now" (Profile → Account) tells the user, because they asked.
- **Sign-out** (decided 2026-12-22): sync first, then sign out and remove all user data and the sync position from the phone (`signOutAccount` in `src/features/account.ts`); the data stays in the account. If changes could not be saved (offline), the user is asked before they are lost. So one phone holds one account's data at a time, and the next account pulls from the beginning.
- Account delete (AC-6; copies of the server's database made earlier disappear within 30 days), in this order: Worker deletes all D1 rows for the uid, the app deletes the local data, then the Firebase user. If the first step fails nothing is deleted; if only the last one fails (Firebase asks for a recent sign-in) the user is told the data is gone and how to remove the sign-in itself (`src/features/account.ts`).

<!-- spec: covers=worker/src/ai.ts,worker/src/requests.ts,src/features/assistant.ts -->
## 6. AI assistant (AI-1..AI-10)

Short version (full in [adaptive-ui.md](adaptive-ui.md)): the app sends the user's text, the screen, the current layout config and the block catalog to the Worker. The Worker checks the **daily limit (20 per user per day)**, asks Claude for either a list of layout operations or "not possible" (the day for the limit comes from the Worker's clock, not the phone's), **validates** the operations against the block schemas and locked core blocks, and returns them. The app applies them as a new layout version (undo = previous version). Requests that can't be done **wait in the server's database** for the request loop (never public, deduplicated, at most 20 a day for all users together). An app that lacks a block the Worker already knows is told to update. When a later app version ships the missing block, the app re-runs that user's stored request and applies it for them only.

<!-- spec: covers=worker/src/muscles.ts,src/features/muscles.ts,src/data/repos/muscles.ts,scripts/muscles-eval.ts,.github/workflows/muscles-eval.yml -->
### Muscles of unknown exercises (TP-8)

`POST /exercises/muscles` takes up to 20 exercise names the app's catalogue lacks and returns what is known at once. For signed-in users it stores new names in D1 as pending and asks Claude Haiku after the response, one call for all of them; the phone collects the answer at its next request (app start, resume, finished workout). The model can answer only with muscles from our list. Limits: 30 new names per person and 500 in total per UTC day. Names go to Anthropic without any user data. Design: [decision 0002](../decisions/0002-exercise-catalogue-and-muscles.md). `muscles-eval.yml` checks the answers of the real model when the prompt or the catalogue changes (about 2 cents a run).

<!-- spec: covers=.github/workflows/ci.yml,.github/workflows/spec-sync.yml,scripts/spec-sync.mjs -->
## 7. Testing and checks

| Layer | Tool | Runs |
|---|---|---|
| Business rules | Vitest; **tests-as-data** tables in `spec/scenarios/rules/*.json` (cases may be added, not weakened) | every PR |
| Migrations | Vitest + sql.js on fixture DBs | every PR |
| Layout ops & AI output validation | Vitest with recorded AI answers (no live LLM in CI) | every PR |
| Worker | Vitest + `@cloudflare/vitest-pool-workers` (local D1) | every PR |
| Import boundaries | ESLint `no-restricted-imports` (section 3) | every PR |
| Spec in step with code | generated diagrams in `npm test`; spec-sync links ([diagrams/README.md](diagrams/README.md)) in the `spec-sync` workflow; Dependabot's version updates get the "no spec impact" line from the workflow | every PR |
| Every rule has a proof | [proof map](../testing/proof-map.md): each case of a rule names its test and a planted break the test must notice; `proof.yml` plants them. Unit tests have coverage floors for the logic folders | every PR (changed cases), every night (all) |
| End-to-end | **Maestro** flows in `spec/scenarios/flows/` on Android emulator (test build, `e2e-android.yml`); the iOS simulator is planned | every PR |
| Release check | the exact APK people install, on an Android emulator: real sign-in, a workout, a second phone, account deletion ([spec/scenarios/release](../../spec/scenarios/release/README.md)) | every PR (blocks the merge), and `main` before publishing |
| What the PR changes on screen | before/after screenshots of every changed screen for the decision card ([ui-screenshots.md](../testing/ui-screenshots.md)) | every PR that can change a screen |
| Real phones | a person, only what a machine cannot check: Google's own sign-in window, locked-screen sound and vibration | Gate 3 |

Builders add scenarios with their code; what the product promises, and removing or weakening a scenario, is Sergey's (`spec-guard`). A weekly test keeper breaks the app in new ways and adds the tests that were missing ([test-keeper.md](../testing/test-keeper.md)). Existing `e2e/maestro/` flows are retired once `spec/scenarios/flows/` passes.

<!-- spec: covers=.github/workflows/worker.yml,.github/workflows/android.yml,worker/wrangler.toml -->
## 8. Environments and deploy

- `dev` and `prod` Worker + D1 (`gym-tracker-dev`, `gym-tracker-prod`), each accepting sign-ins of its own Firebase project (dev: `gym-tracker-dev-96014`, and `gym-tracker-testing` until the development app has moved; prod: `gym-tracker-prod-a7562`), deployed by GitHub Actions with `CLOUDFLARE_API_TOKEN` (same pattern as the dim-forge dashboard). The deploy's keys are in the GitHub environment `factory`, open only to runs from `main`, so `worker.yml` cannot deploy from another branch ([factory-secrets.md](https://github.com/pogodin/dim-forge/blob/main/ops/factory-secrets.md)). Secret in Worker settings: `ANTHROPIC_API_KEY`. `CONTACT_EMAIL` in `wrangler.toml` is the address shown on the public pages `/privacy` and `/delete-account` (AC-11).
- `worker.yml` registers the account's workers.dev subdomain if it has none (repo variable `WORKERS_SUBDOMAIN`, default `dim-forge`), so `dev` is served at `https://gym-api-dev.<subdomain>.workers.dev`; `.env.production` points the app there. Auto-merges made by the AI reviewer dispatch `android.yml` and `worker.yml` (`POST_MERGE_DISPATCH`), and `android.yml` refreshes the `android-latest` pre-release from any run on `main` that is not a pull request, after its `release-check` job passed on that APK.
- `worker.yml` deploys dev when the Worker, the layout code or the blocks change on `main`: the Worker must know a new block before the app that has it asks (AI-6). Prod is deployed only by a release ([release.md](../ops/release.md)): `release.yml` calls `worker.yml` with the released tag, then builds the app for Google Play from the same tag.
- Before D1 migrations `worker.yml` writes a restore point (a D1 Time Travel bookmark, with the restore command) into the run summary. Without one it does not migrate or deploy.
- After a deploy `/health` must answer, which includes a read from the database. If it does not, `worker.yml` returns to the version that ran before and fails. Copies of the database and all other ways back: [server-rescue.md](../ops/server-rescue.md).
- Every pull request runs `e2e-web.yml` (AI assistant scenarios in a browser) and `e2e-android.yml` (the spec flows on an Android emulator: a test build against a Worker started from the same commit, so nothing deployed is involved; the flows are shared out over four emulators).
- Two Firebase projects (dev, prod) and two apps from the same code. The debug build is **Gym Tracker Dev** (`ai.pogodin.gymtracker.dev`, orange icon, server and Firebase of dev); the release build is **Gym Tracker** (`ai.pogodin.gymtracker`, prod), only for Google Play. They stand on one phone side by side, which the release check proves.
- Minimum OS: iOS 15, Android 7 (Capacitor 8 / modern WebView); confirmed on Sergey's phones at Gate 3.

## 9. Cost (est.)

- Cloudflare: free tier covers beta (Workers 100k req/day, D1 5 GB). Firebase Auth/Crashlytics: free.
- LLM: the 20/day cap is the ceiling. With a small model and prompt caching, est. under $0.01 per request, so at most ~$0.20 per very active user per day; typical use far lower. Each request's tokens are logged in D1 so real cost shows on the dashboard.
- One-time: Apple Developer $99/yr, Google Play $25 (needed from Gate 3/4).

## 10. Risks

1. **Capacitor 8 upgrade + SQLite plugin on iOS** (Swift Package Manager changes). Mitigation: do it first, on day 2 morning, behind the existing tests and Maestro smoke flow.
2. **Sync bugs lose trust fast.** Mitigation: append-only versions, LWW per row, sync tests with two simulated devices, export always available.
3. **AI returns something odd.** Mitigation: schema validation, locked core blocks, undo, reset; the AI never sees or writes workout data.
4. **Spam in AI requests.** Mitigation: dedupe by normalized request, daily caps, triage before anything is built.
5. **WebView feel on iPhone** (keyboard, safe areas, drag to reorder). Mitigation: Maestro on iOS simulator each PR to main; Sergey's phone at Gate 3.

## 11. Build order after approval

1. Capacitor 8 + new folders + boundary lint + migrations framework + schema v2 with data migration from today's tables.
2. Domain rules from `spec/scenarios/rules/` (warm-up, plates, units, rest timer) and versioning/trash.
3. Block library + layout renderer with the Figma default layout; screens rebuilt on it.
4. Worker: auth, sync, AI endpoint, quotas, request queue. Then app sync + assistant UI.
5. Maestro flows green on both simulators → Gate 3 build.
