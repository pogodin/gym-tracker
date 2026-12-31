<!-- spec: covers=src/App.tsx,src/ui/screens/**,src/ui/layout/defaultLayout.ts,src/ui/layout/blocks.ts -->
# Screens

What each screen of the current app shows, its route, and which layout slots the AI assistant can change.
Code: `src/ui/screens/`. Default layout: `src/ui/layout/defaultLayout.ts`. Block catalog: `src/ui/layout/blocks.ts`.

| Screen | Route | Code | Layout slots |
|---|---|---|---|
| Journal (list / calendar) | `/` | `Journal.tsx` | `journal.header`, `journal.body`, `journal.footer` |
| Analytics | `/analytics` | `Analytics.tsx` | `analytics.header`, `analytics.body` |
| Start a workout | `/start` | `Start.tsx` | `start.body`, `start.footer` |
| New / edit template | `/templates/new`, `/templates/:id/edit` | `Templates.tsx` | none |
| Template detail | `/templates/:id` | `Templates.tsx` | none |
| Template versions | `/templates/:id/versions` | `Templates.tsx` | none |
| [Workout](./workout-page.md) | `/workout` | `Workout.tsx`, `ExerciseCard.tsx` | `workout.header`, `workout.exercise`, `workout.footer` |
| Past workout | `/history/:id` | `History.tsx` | none |
| Past workout versions | `/history/:id/versions` | `History.tsx` | none |
| Exercise history | `/exercise/:id` | `History.tsx` | none |
| Profile | `/profile` | `Profile.tsx`, `AccountSection.tsx` | `profile.body` |
| Trash | `/profile/trash` | `Profile.tsx` | none |

Journal, Analytics and the "Last time" column count only done sets (reps entered); a past workout's page shows the other sets dimmed as "not done". Above the list the Journal shows notes that stay until OK: a workout was finished automatically (WR-20), or a change the user once asked the assistant for has arrived with this version (AI-6). Signing out (Profile → Account) saves to the account and then removes the data from the phone. Profile ends with a link to the privacy policy (AC-11). "Sync now" in the same place closes the sheet with "Synced."; if the sync failed, the sheet stays open and says so.

Opening the app while a workout is unfinished goes straight to `/workout` (WR-8, `ResumeOnOpen` in `App.tsx`).

Shared on the main tabs (`Shell.tsx`): bottom bar `Journal | + | Analytics` (`nav.bar`, `nav.center`) and an optional corner (`nav.corner`). The assistant sheet (`Assistant.tsx`) opens from the assistant button on Journal and Workout.

The "Add exercise" sheet (`ExercisePicker.tsx`) is shared by the template editor, the workout and past workouts. While typing it suggests up to 5 exercises: the user's own first (TP-5), then the built-in catalogue (TP-6). A tap on a suggestion takes its type; for any other name the user picks the type. In the workout, a suggestion whose main muscle was trained in the last days shows "Rest" or "Go light" with the reason (TP-7, `src/domain/muscleRest.ts`); muscles of exercises outside the catalogue come from the server (TP-8).

## What the assistant can change

Every block accepts `visible`, `color`, `size` (s/m/l), `shape` (square/rounded/round) and, in row slots, `align` (left/center/right). Blocks can be moved inside and between the slots that allow them, and `theme.accent` recolors the app. Core actions (start workout, log a set, finish workout, settings, the assistant) cannot be removed or hidden (AI-9).

When a screen changes, update this table and the screen's page. The marker at the top of each page names the code it describes; a pull request that changes that code without the page fails the spec-sync check ([rules](../architecture/diagrams/README.md#rules)). Use `_TEMPLATE.md` for a new page.
