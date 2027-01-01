# Gym-tracker spec v1 (MVP)

Status: **v1, proposed** (gate:spec). Source: feature interview with the developer, 2026-12-20, plus the best of the existing code and the Figma Make mockups ([Weightlifting Tracker App](https://www.figma.com/make/v56XSCVEERyAKkpQQg605V/Weightlifting-Tracker-App)).

## Product in one paragraph

A workout logger for people who lift weights, beginners and experienced alike, similar in spirit to Stacked (by Mike Matthews), with one difference: **each user can change the app's interface by typing to a built-in AI assistant**. iOS and Android, one app, English only.

## Areas

| File | Area | Rule IDs |
|---|---|---|
| [workout.md](workout.md) | Logging a workout: sets, previous values, rest timer, warm-ups, plate calculator, finish/cancel | WR-* |
| [templates.md](templates.md) | Templates (programs): create, edit, duplicate, versions | TP-* |
| [history.md](history.md) | Journal, editing past workouts, edit history, trash | HI-* |
| [progress.md](progress.md) | Analytics: progress charts per exercise | PR-* |
| [account-settings.md](account-settings.md) | Sign-in, cloud sync, units, theme, export | AC-* |
| [ai-assistant.md](ai-assistant.md) | AI-adaptable interface | AI-* |
| [../backlog-v2.md](../backlog-v2.md) | Ideas deliberately left out of v1 | - |

## Conventions

- Every rule has an ID. Unit tests and scenarios name the IDs they check.
- **Must** = required for MVP acceptance (Gate 3). **Should** = build if it fits, otherwise moves to v2.
- UI layout follows the Figma mockups: bottom bar with Journal, a central "+" (start workout) and Analytics; Profile from the Journal header. Exact layout is a default only, because users can change it (see AI-*).
- Weight values are stored in one canonical unit and shown in the user's unit (AC-3).
- Acceptance scenarios (Maestro YAML in `spec/scenarios/`) are written from these rules in a follow-up gate:spec PR together with the architecture.
