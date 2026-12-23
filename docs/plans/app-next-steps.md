# Gym-tracker: where the app goes next

Status: **proposal** (2026-12-21). Nothing here is built yet. The direction choices in section 9 were decided by Sergey on 2026-12-21.
Scope: the gym-tracker app only. How the factory itself is organised is designed separately in [dim-forge](https://github.com/pogodin/dim-forge).
Based on: `main` at `91a445c` (PR #21), [spec v1](../../spec/features/README.md), [architecture](../architecture/README.md), [backlog v2](../../spec/backlog-v2.md).

## 1. Summary

1. **Yes, spec-driven.** The spec stays the only source of truth. What is missing is the loop around it: where spec changes come from, how each rule is proven, and how the result gets back to Sergey.
2. **The app's unique asset is a loop, not a feature**: a user asks the assistant for something → the app cannot do it → an issue is filed → the factory builds the block → that user gets it. After MVP acceptance, put the app in front of a few real lifters and let this loop pick most of the roadmap.
3. **Every rule must be traceable to a check automatically.** Today the coverage table is written by hand and the end-to-end flows do not run in CI. Fix that before adding features.
4. **Diagrams are code.** Mermaid inside the repo, a fixed set of six views, part of them generated from the code so they cannot go stale, and a CI check that a PR touching architecture also touches its diagram.
5. **Every decision has a picture.** App decisions live in `docs/decisions/` with a mandatory before/after visual.
6. **Sergey's work is three things**: approve decision cards, try a build at a gate, read a weekly one-page digest.

## 2. Where the app is today

Built and merged: domain rules, data layer with migrations, repositories, adaptive UI core and screens, Worker (sync, assistant, account delete), Firebase sign-in. Waiting on Sergey: UI review (#18) and Android acceptance (#19).

Gaps found while reading spec, docs and code side by side:

| # | Gap | Why it matters |
|---|---|---|
| G1 | Closed: `spec/scenarios/flows/*.yaml` run in CI on the Android emulator and in the browser ([flows in the browser](../testing/flows-in-browser.md)). Before, only a hand-translated Playwright copy existed, run locally. | The holdout that judges builders is not enforced, and the copy can drift from the YAML. |
| G2 | The rule coverage table in `spec/scenarios/README.md` is hand-written. Counting only real checks (tests, rule tables, flows), 8 Must rules had none; 6 are closed since, 2 remain (`AC-7`, `AI-6`); see the generated [spec trace](../spec-trace.md). | Nobody notices when a rule loses its check. |
| G3 | Architecture says import boundaries are enforced by `eslint-plugin-boundaries`. The plugin is not installed. *(Closed: enforced with ESLint `no-restricted-imports`.)* | Layers can blur silently. |
| G4 | Architecture describes `src/ui/blocks/<name>/` (one folder per block). Code has one file, `src/ui/layout/blocks.ts`. | Docs and code disagree one day after approval. This is the drift problem in miniature. |
| G5 | Two places for screen specs (`docs/screens/`, planned `spec/screens/`) and two sets of Maestro flows (`e2e/maestro/`, `spec/scenarios/flows/`). | Agents and people read the wrong one. |
| G6 | No way for a user to report a problem, and no view of how the app is used. | After release we would be blind. |
| G7 | Android only for now, iOS later. | iOS problems accumulate unseen. Accepted for now, tracked as a risk. |

## 3. Roadmap

```mermaid
flowchart LR
  subgraph NOW["Now: this week"]
    A1[Finish MVP<br/>Gate 3 on Android]
    A2[Close gaps G1-G5<br/>trust the checks]
  end
  subgraph NEXT["Next: private beta, 2-4 weeks"]
    B1[5-20 real lifters<br/>Play internal testing]
    B2[Feedback button<br/>+ health digest]
    B3[Request loop running:<br/>ai-request → block → user]
  end
  subgraph LATER["Later: chosen by evidence"]
    C1[Exercise catalogue<br/>records, progression]
    C2[Layout gallery<br/>voice input]
    C3[iOS, Russian,<br/>paid plan]
  end
  NOW --> NEXT --> LATER
```

**Now.** Finish and accept the MVP; in parallel make the checks trustworthy (section 8, steps 1 to 3). No new features.

**Next: private beta.** The cheapest way to learn is 5 to 20 people logging real workouts. Needs: Google Play internal testing ($25 once), a "Report a problem" entry in Profile, crash reports (already in the stack), and a weekly digest. Questions the beta must answer:

- Do people log a second and a fifth workout? (logging quality)
- Do they talk to the assistant at all, and what do they ask for? (the differentiator)
- What share of requests can be done at once, and how long does an unmet request take to ship?

**Later.** Candidates come from [backlog v2](../../spec/backlog-v2.md) and from `ai-request` issues. Each is ranked by evidence (how many users asked, how often), effort, and risk, and shown to Sergey as a quadrant picture, not a list. A first guess, to be replaced by data:

```mermaid
quadrantChart
  title Later candidates (first guess, before beta data)
  x-axis Low effort --> High effort
  y-axis Low value --> High value
  quadrant-1 Plan carefully
  quadrant-2 Do first
  quadrant-3 Fill-ins
  quadrant-4 Avoid for now
  Exercise catalogue: [0.45, 0.8]
  Records and 1RM: [0.3, 0.7]
  Progression hints: [0.5, 0.6]
  More blocks on request: [0.35, 0.85]
  Russian language: [0.25, 0.4]
  Voice input: [0.58, 0.4]
  Layout gallery: [0.72, 0.58]
  iOS release: [0.65, 0.75]
  Paid plan: [0.75, 0.35]
  Health and watch: [0.9, 0.4]
```

Three possible directions after MVP (decision D1 in section 9, decided: A):

| | A. Real users first | B. Deepen the adaptive UI | C. Catch up with Stacked |
|---|---|---|---|
| What | Private beta, then let requests and usage pick features | More blocks, faster request loop, gallery, voice | Catalogue, records, progression, polish |
| Good | Evidence before effort; tests the factory loop end to end | Strengthens the one thing no competitor has | Familiar, low product risk |
| Bad | Needs testers and the Play fee; slower visible feature growth | Guessing which blocks matter | Becomes a weaker copy of an existing app |

Chosen: **A**, leaning to B once requests start arriving. C only where beta users leave because a basic is missing.

## 4. Spec-driven loop

```mermaid
flowchart TD
  S1[Signals<br/>user requests, bugs, crashes,<br/>usage, Sergey's ideas, audits] --> T{Triage}
  T -->|breaks an existing rule| BUG[Bug: failing scenario first,<br/>then fix. No gate.]
  T -->|new or changed behaviour| IDEA[Backlog entry<br/>with evidence]
  IDEA --> SP[Spec change PR, gate:spec<br/>rules + scenarios + diagrams<br/>+ decision card]
  SP --> AP{Sergey:<br/>before / after card}
  AP -->|send back| SP
  AP -->|approve| BUILD[Builder agents<br/>cannot edit spec/]
  BUG --> BUILD
  BUILD --> CHK[Checks: rules data, flows,<br/>traceability, AI reviewer]
  CHK -->|fail| BUILD
  CHK -->|pass| SHIP[Release + plain changelog]
  SHIP --> OBS[Observe: crashes, feedback,<br/>requests, digest]
  OBS --> S1
```

What changes compared to today:

**4.1 One spec change = one small PR with four parts.** Rules with IDs (`features/*.md`), acceptance scenarios, updated diagrams, and a decision card (Was / Now / Why / Trade-offs / Alternatives) with a picture. Sergey reads only the card. Small PRs keep the card honest: one feature, one approval.

**4.2 Rules get a lifecycle, tracked by a script.** `proposed → accepted → built → verified`. A script (`scripts/spec-trace`) scans `spec/features` for rule IDs and tests, rule files and flows for references, and writes `spec/TRACE.md`: rule → checks → status. CI fails when a **Must** rule has no check, or a test names a rule that does not exist. This replaces the hand-written coverage table (G2) and becomes the "spec map" on the dashboard.

**4.3 How scenarios are created.** Three sources, always written by an agent that is not the builder:

1. *From each rule*: a happy case, the boundary values, and a refusal case. Prefer tests-as-data (`rules/*.json`): cheap, exact, never flaky. Use a flow only when the rule is about what the user sees or does across screens.
2. *From each bug*: the failing scenario is added first and stays forever.
3. *From exploration*: findings of the exploratory tester (section 5) that are real become scenarios.

Each spec change is also walked through a fixed **edge-case checklist**, and the PR says which items apply:

- offline, and coming back online mid-action
- two devices editing the same thing
- data created by an older app version (migration)
- lb / kg
- empty state, first run, very long lists
- app killed or phone locked mid-workout
- **a customised layout**: the block involved is hidden, moved or restyled
- trash, restore and version history
- clock changes, time zones, midnight
- large font, small screen
- assistant quota reached, Worker unreachable

**4.4 The check pyramid.** Many cheap checks, few expensive ones:

```mermaid
flowchart TD
  P5[Real phone: Sergey, a short checklist at gates]
  P4[Maestro on Android emulator: nightly and before a release]
  P3[Same flows on the web build: every PR]
  P2[Data layer, sync and Worker tests: every PR]
  P1[Rules as data + domain unit tests: every PR]
  P5 --- P4 --- P3 --- P2 --- P1
```

To remove the hand-translated copy (G1), the web runner should read the Maestro YAML directly (a small interpreter for the dozen commands the flows use), so there is one scenario file and two runners.

**4.5 Two checks specific to this app.**

- *Any layout must work.* The assistant can produce any valid layout, so features must hold under all of them, not just the default. A property test generates random valid layouts and asserts: every screen renders, every core action (AI-9) is reachable, undo returns the exact previous layout.
- *Sync must converge.* A property test runs random interleavings of edits on two simulated devices and asserts both end identical and no version snapshot is lost.

**4.6 Alternatives considered.**

| Option | Verdict |
|---|---|
| Gherkin / Cucumber feature files | Readable, but adds a layer of glue code that agents must maintain. Rule IDs + data tables give the same traceability with less. |
| Tests only, no prose spec | Sergey cannot read tests. Rejected. |
| Formal spec tools (TLA+, Alloy) for sync | Too heavy now. The convergence property test gives most of the value. Revisit if sync bugs appear. |
| One big spec document per release | Large approvals get skimmed. Small PRs with a card are safer. |

## 5. Finding problems

```mermaid
flowchart LR
  subgraph BEFORE["Before users see it"]
    D1[Traceability check]
    D2[Drift audit:<br/>docs vs code, weekly]
    D3[Property tests:<br/>layouts, sync]
    D4[Migration fixtures]
    D5[Exploratory AI tester,<br/>nightly on web build]
    D6[Assistant eval set,<br/>nightly]
  end
  subgraph AFTER["From real use"]
    E1[Crash reports]
    E2[Report a problem<br/>in Profile]
    E3[ai-request issues]
    E4[Worker numbers:<br/>sync errors, AI refusals, cost]
    E5[Anonymous usage counts]
  end
  BEFORE --> TRI[Triage agent<br/>label, dedupe, severity]
  AFTER --> TRI
  TRI --> ISS[GitHub issues]
  ISS --> DIG[Weekly digest<br/>for Sergey]
  ISS --> LOOP[Spec-driven loop]
```

- **Drift audit.** An agent compares spec, architecture docs and code once a week and files differences (it would have found G3 to G5).
- **Exploratory AI tester.** An agent with a persona ("beginner, first workout", "experienced lifter mid-set, impatient") uses the web build without knowing the scenarios, then reports confusion and failures. It finds what scripted flows cannot: unclear wording, dead ends.
- **Assistant eval set.** A growing list of real user phrasings with expected outcomes (apply / cannot). Every real request that was handled badly is added.
- **Report a problem.** Uses the same Worker path as unmet assistant requests: text + screen + app version + anonymous id, no workout data.
- **Usage counts** (decision D3, approved): counters only, such as workouts finished per week and assistant requests, never workout contents. Without them, the beta questions in section 3 cannot be answered.
- **Triage rule.** Behaviour that contradicts the spec is a bug: fix with a regression scenario, no gate. Anything that changes or adds behaviour goes through `gate:spec`.

Cost note: nightly agents spend subscription tokens. Scripts and CI checks (trace, property tests, fixtures) are free and come first; the agent-based checks start weekly, not nightly, and are switched up only if they find real problems.

## 6. Diagrams that stay true

**Format: Mermaid in Markdown, in the repo.** GitHub renders it, agents can edit it, changes show in PR diffs next to the code that caused them.

| Alternative | Why not the main format |
|---|---|
| Figma / FigJam boards | Good looking, but outside the repo: no diff, no CI check, drifts first. Fine for one-off presentations. |
| Structurizr (C4 as code) | Strong model, but another tool and hosting for a one-person project. |
| PlantUML, D2 | Need a render step; GitHub does not show them natively. |
| Only generated diagrams | Show structure, never intent. Good for two of the six views, not all. |

**The fixed set: six views** in `docs/architecture/diagrams/`:

| # | View | Answers | Source |
|---|---|---|---|
| 1 | System | What runs where, who talks to whom | hand-written |
| 2 | Modules | Code layers and allowed imports | **generated** from imports |
| 3 | Data model | Tables and relations | **generated** from migrations |
| 4 | Key flows | Sync, assistant request, unmet-request loop, workout lifecycle | hand-written |
| 5 | Screen map | Screens, navigation, slots and blocks | generated from the block catalog and default layout |
| 6 | Spec map | Areas → rules → status | generated (`spec/TRACE.md`) |

Example of view 1 in the agreed style (cloud on top, phone below):

```mermaid
flowchart BT
  subgraph CF["Cloudflare"]
    W[Worker gym-api<br/>sync, assistant, account]
    D1[(D1 database)]
    W --- D1
  end
  subgraph AN["Anthropic"]
    CL[Claude API]
  end
  subgraph GH["GitHub"]
    IS[Issues: ai-request]
  end
  subgraph FB["Firebase"]
    AU[Auth]
    CR[Crashlytics]
  end
  subgraph PH["Phone"]
    UI[Screens ← blocks ← layout config]
    DOM[Domain rules]
    DB[(Local SQLite<br/>source of truth)]
    SY[Sync engine]
    UI --> DOM --> DB
    SY --- DB
  end
  W --> CL
  W --> IS
  SY -->|HTTPS + ID token| W
  UI -->|sign in| AU
  UI -.->|crashes| CR
```

Example of view 4, the loop that makes this app different:

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant W as Worker
  participant C as Claude
  participant G as GitHub issues
  participant F as Factory
  U->>A: "add a heart-rate chart here"
  A->>W: text, screen, layout (no workout data)
  W->>C: block catalog + request
  C-->>W: cannot: block missing
  W->>G: issue ai-request (anonymous)
  W-->>A: "not yet, sent to the developer"
  G->>F: picked up, spec change, build
  F-->>A: new app version with the block
  A->>W: any pending requests?
  W-->>A: re-run request
  A-->>U: applied for you
```

**How they stay maintained** (three layers, cheapest first):

1. *Generate what can be generated.* Views 2, 3, 5, 6 are produced by scripts; CI regenerates them and fails if the committed file differs.
2. *Links.* Each hand-written diagram carries a `<!-- spec: covers=... -->` marker naming the code it describes (for example `worker/src/**` → system, key flows). A PR that touches those paths must either change the diagram or say `No spec impact: <reason>` in its description. The AI reviewer checks the claim. *(Updated 2026-12-21: first built as `diagram-map.yaml`, then replaced by the factory-wide marker, which also links screen pages and architecture sections.)*
3. *Weekly drift audit* (section 5) as the safety net.

## 7. Decisions with a picture

App-level decisions move into this repo: `docs/decisions/NNNN-title.md`. Factory-wide ones stay in dim-forge. Each record has: context, options, choice, trade-offs, and a **mandatory picture** chosen by decision type:

| Decision type | Picture |
|---|---|
| Architecture | Before / after component diagram |
| Data | Before / after table diagram, plus what happens to existing data |
| UI | Before / after screenshots |
| Behaviour or flow | Sequence or state diagram |
| Priority | Effort / value quadrant |
| Cost | Small table with numbers |

The decision card Sergey sees is the short form of this file and links to it. To make the history useful from day one, backfill three decisions already made but only described in prose: local-first storage, layout config instead of generated code, last-writer-wins sync with append-only versions.

**How Sergey stays informed with little work:**

| What | When | Effort |
|---|---|---|
| Decision cards with a picture | When a direction, UI or architecture choice appears | 1-2 min each |
| Build to try, with a short checklist | At gates | 10-15 min |
| Weekly digest: shipped, found, requested, cost, next | Weekly | 3 min |
| Changelog in plain words per release | Each release | optional |
| Diagrams and spec map, always current | On demand | none |

## 8. Proposed first steps

Each is one small PR, in this order. Steps 1 to 5 need no product decisions.

1. `spec-trace` script, generated `spec/TRACE.md`, CI check; done in `scripts/spec-trace.mjs` and `docs/spec-trace.md` (written locally by `npm run spec:trace`, not committed). Still open: the 2 remaining gaps listed there (`AC-7`, `AI-6`), and replace the hand-written table in `spec/scenarios/README.md` (needs `gate:spec`) (G2).
2. Web runner that reads the Maestro YAML directly, in CI on every PR; Maestro on an Android emulator nightly (G1).
3. Remove drift: install and configure boundary lint or correct the architecture text; align the blocks description with the code; retire `docs/screens/` and `e2e/maestro/`; refresh the README (G3 to G5).
4. Diagram set v1: done for views 1 to 4 and 6 in [docs/architecture/diagrams/](../architecture/diagrams/README.md), with generators for views 2 and 3 and the diagram map. Still open: view 5 (screen map) and teaching the AI reviewer to check the diagram map.
5. `docs/decisions/`: started with [0001](../decisions/0001-screens-may-call-repositories.md) and the record format. Rule since 2026-12-21: the before/after picture is shown to Sergey **before** he decides, on the decision card. Still open: backfill the three earlier decisions.
6. Property tests: sync convergence done (`src/sync/convergence.test.ts`; it found and fixed four sync bugs, see [flows](../architecture/diagrams/flows.md)). Still open: the any-layout test.
7. Beta kit: "Report a problem", usage counters (D3, with a spec rule), weekly digest, Play internal testing.
8. Weekly drift audit and exploratory tester.

Coordination: the MVP build thread owns the code right now. Steps 1 to 5 touch scripts, CI and docs, and start only after that thread's queue is merged, to avoid conflicts.

## 9. Decisions for Sergey

Decided by Sergey on 2026-12-21:

| # | Question | Decision |
|---|---|---|
| D1 | Direction after MVP acceptance: real users first, deepen the adaptive UI, or catch up with Stacked | **Real users first**, as a parallel track, not a gate (see note below) |
| D2 | Diagram approach: Mermaid in the repo with generated views, or Figma boards | **Mermaid in the repo** |
| D3 | Collect anonymous usage counts in the beta (no workout contents) | **Yes, counters only** |

Note on D1 (Sergey, 2026-12-21): work on the interface and functionality continues **regardless of the beta outcome**. The beta feeds and re-orders the feature queue; it never blocks it. If testers give little signal, the queue is filled from the backlog, Sergey's own use and ideas, and the adaptive UI track (direction B).

## 10. Risks of this plan

- **Too much machinery before any users.** Mitigation: the order in section 8 puts free, deterministic checks first; agent-based checks start small.
- **Emulator flows are flaky.** Mitigation: the web runner is the per-PR check; the emulator runs nightly and before releases, with one automatic retry and a flake counter.
- **Spec grows faster than anyone reads it.** Mitigation: Sergey reads cards, not spec files; the spec map shows the whole in one page.
- **Layout combinations hide bugs.** Mitigation: the any-layout property test; every new block must pass it before release.
- **iOS falls behind.** Mitigation: keep the iOS project building in CI (no signing) so the eventual iOS release is a gate, not a rewrite.
- **Usage counts and privacy.** Mitigation: counters only, listed in the spec, described in the privacy note, deletable with the account.
