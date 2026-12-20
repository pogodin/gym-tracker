# Gym app: review of the existing code

Status: **review done 2026-12-20**. Input for [decision 0002: mobile stack](https://github.com/pogodin/dim-forge/blob/main/docs/decisions/0002-mobile-stack-proposed.md).
Repository: https://github.com/pogodin/gym-tracker (public, branch `main`, commit `c075bac`, 16 commits, 2026-01-25 to 2026-02-01).
Related: [product requirements](product-requirements.md)

## 1. Summary

- A **working, small offline app**: React 19 + TypeScript + Vite, packaged for iOS and Android with **Capacitor 7** (the web UI runs inside a native WebView). Local SQLite storage, no backend, no accounts.
- About **2,500 lines of app code**. It **builds cleanly** (`npm run build` passed). Lint reports 8 errors, all minor.
- Covers most of the core logging feature. **Nothing of the AI-adaptable interface exists yet.**
- History: it started as a native Android app in Kotlin (Room, ViewModel; only 2 files were ever committed), then on 2026-01-27 was rewritten as React + Capacitor with Claude, to get one codebase for web, iOS and Android.
- A lot of effort went into **agent-driven E2E testing** (Maestro flows, Maestro Cloud on several devices, an "autonomous fix loop"). Part of that is incomplete (see §5).

## 2. Stack

| Layer | Choice |
|-------|--------|
| UI | React 19, TypeScript (strict), Tailwind CSS 3, React Router 7, dnd-kit (drag to reorder) |
| State | TanStack Query (database reads/writes), Zustand (active workout, optimistic updates) |
| Storage | SQLite via `@capacitor-community/sqlite`; on the web, `jeep-sqlite` + `sql.js` (WASM) |
| Mobile shell | Capacitor 7 (`android/`, `ios/` projects generated) |
| Tests | Maestro YAML flows (9 flows: smoke, templates, workout, history, settings); Playwright configured but has no tests; **no unit tests** |
| Docs | `docs/screens/`: screen spec template + one filled spec (workout screen) |

## 3. What the app does today

Data model: **day templates** (e.g. "Push Day", a named list of exercises) → **workout sessions** (one run of a template) → **session exercises** → **sets** (weight, reps, completed flag).

| Feature | State |
|---------|-------|
| Create / edit / delete templates, reorder exercises | Works |
| Start a workout from a template; resume an unfinished one | Works |
| New workout copies exercises and sets from the last completed session of that template | Works |
| Log sets: weight, reps, mark done; add / remove sets and exercises; drag to reorder | Works |
| New set pre-fills the weight of the previous set | Works |
| Workout history list and session detail (with duration) | Works, **read-only** |
| Export / import all data as JSON; clear all data | Works |

## 4. Against the product requirements

| Requirement | Status |
|-------------|--------|
| Date | Yes (session start and finish time) |
| Exercise / machine | Free-text name per template; **no exercise library** |
| Weight | Yes, **lbs only**, hard-coded in the UI |
| Repetitions, sets | Yes |
| Duration | Per workout only (start to finish); not per exercise |
| History by day | Yes |
| Progress for an exercise over time | **Missing** (no charts or per-exercise history) |
| Edit / delete past entries | **Missing** for completed workouts |
| AI-adaptable interface | **Missing** |
| Accounts, cloud sync | None (local only; JSON export is the only backup) |

## 5. Quality findings

Most important first.

1. **Deleting a template deletes its whole workout history.** `workout_sessions.template_id` is `ON DELETE CASCADE`, and history is tied to templates. A user who tidies up templates silently loses past workouts. Relevant to requirements open question 4 (what must never be deleted).
2. **No database migrations.** The schema is created with `CREATE TABLE IF NOT EXISTS`, the DB version is fixed at 1, and the schema text is duplicated (`src/database/index.ts` and `schema.sql`). The first schema change on a real user's phone needs a migration system.
3. **No transactions.** Import, "clear all data" and "start workout" (which copies many rows) run as separate statements; a crash midway leaves partial data.
4. **The agentic test loop is incomplete in the repo.** `npm run test:agents` imports `e2e/agents/orchestrator`, which is not committed, so it cannot run. The latest commit message ("Phase 2 integrated autonomous loop…") changes only one test file and one component.
5. **No unit tests**; business rules (copying the last session, set numbering) live in a React hook (`useWorkout.ts`, 284 lines) and are only testable through the UI.
6. **Modularity by convention only.** The layering (pages → components → hooks → repositories → SQLite) is clean for this size, but nothing enforces it; hooks call repositories directly, bypassing the query layer in places.
7. **Smaller:** README is still the Vite template; the lockfile resolves packages from a private Atlassian npm mirror (`packages.atlassian.com`), so a clean install elsewhere fails until the URLs are rewritten to `registry.npmjs.org`; 8 lint errors (unused variable, `any`, setState in effect).

## 6. Worth keeping

- The **domain model and the workout flow** (templates, resume, copy from last session, pre-filled weight). This is real product thinking and should go into the spec.
- The **screen spec format** (`docs/screens/_TEMPLATE.md`, `workout-page.md`): close to what Factory needs for spec-as-source-of-truth.
- The **Maestro flows**: readable, cross-platform acceptance scenarios that work for any stack that has accessibility labels.

## 7. What this means for the stack decision

The existing code is in **none of the stacks ranked in decision 0002**. It is a fourth option: **React + TypeScript + Capacitor**.

For it:
- Already works on both platforms with one UI; code is small and readable.
- TypeScript is the language AI agents handle best.
- A web UI is the **easiest place to build the AI-adaptable interface**: rendering a layout from a config the AI edits is natural in React, and styles change without a rebuild.
- Sergey already chose to move from native Kotlin to this, for one codebase.

Against it:
- Weakest of the options on **enforced modularity** (criterion 3); needs tooling (lint boundary rules, a dependency checker) to compensate.
- WebView UI feels less native; heavy animations and some platform features are harder.

### iOS and Android risks for React + Capacitor (this app)

- **General fit is good.** Forms, lists and local data are what WebView apps do well. Capacitor is actively maintained (v8 since Dec 2025, v8.5 in Jul 2026); this app is on v7 and should be upgraded.
- **iOS keyboard and inputs:** number keypad, keyboard covering inputs, safe areas. Needs checking on a real iPhone.
- **Drag to reorder (dnd-kit) on touch** can fight with scrolling, on both platforms.
- **Rest timer in the background:** JS timers stop when the phone is locked; a timer alert needs the local-notifications plugin.
- **Old Android WebView** on cheap phones can be slow; minimum Android version should be set deliberately.
- **App Store rule 2.5.2** (no downloaded code that changes app features) limits runtime AI-generated UI. Config-driven changes are fine. This applies to every stack, not only Capacitor.
- **Native extras** (Apple Health, Watch, widgets) need custom Swift/Kotlin plugins, which Capacitor supports.

Best check: install the current build on a real iPhone and Android phone and run the Maestro flows on both.

Either way, the app is small, so **rewriting it is cheap** (days of agent work, not weeks). The real assets to carry over are the domain model, flows, screen specs and acceptance scenarios, not the code itself.
