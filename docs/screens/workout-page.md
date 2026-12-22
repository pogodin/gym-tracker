<!-- spec: covers=src/ui/screens/Workout.tsx,src/ui/screens/ExerciseCard.tsx,src/ui/screens/cardOptions.ts,src/ui/layout/defaultLayout.ts -->
# Workout

## Overview

The active workout: the user logs weight and reps for each set, marks sets done, rests between sets, and finishes or cancels. Started from Start (`/start`) with a template or empty. Only one workout can be active.

## Route

`/workout` (the active workout; no id in the URL). Code: `src/ui/screens/Workout.tsx`, `src/ui/screens/ExerciseCard.tsx`.

## Layout (default)

```
┌──────────────────────────────────────┐
│ Push Day        12:04   [AI] [Finish]│  workout.header
├──────────────────────────────────────┤
│ ┌──────────────────────────────────┐ │
│ │ Bench Press                  [⋯] │ │  one card per exercise,
│ │ Set  Previous   lbs   Reps   ✓   │ │  inside: workout.exercise
│ │ 1    135×8      [135] [8]  [🏋][✓]│ │
│ │ [+ Add set]   [+ Warm-up]        │ │
│ │ Rest 2:41        [−15] [+15]     │ │
│ └──────────────────────────────────┘ │
│ [+ Add exercise]                     │  workout.footer
│ Cancel workout                       │
└──────────────────────────────────────┘
```

## Blocks

| Slot | Block | Test id | Notes |
|---|---|---|---|
| header | `elapsed-time` | `elapsed-time` | Time since start |
| header | `assistant-button` | `assistant-open` | Opens the assistant sheet |
| header | `finish-button` (core) | `finish-workout` | Finishes; may ask to update the template |
| exercise | `previous-column` | `set-<e>-<s>-previous` | Last time's weight and reps for the same set number; stays as it was when today's values are changed |
| exercise | `set-row` (core) | `set-<e>-<s>-done` | Weight, reps, done |
| exercise | `plate-calculator` | `set-<e>-<s>-plates` | Plates per side for the weight |
| exercise | `add-set-button` | `add-set-<e>` | Copies the last set |
| exercise | `warmup-button` | `add-warmup-<e>` | Adds warm-ups from the first working weight |
| exercise | `rest-timer` | `rest-timer` | Starts when a set is marked done; ±15 s, or tap the time to type one (`rest-timer-input`: `2:30`, `3` = 3 min, `90` = 90 s); 15 s to 60 min; remembered per exercise |
| footer | `add-exercise-button` | `add-exercise` | Opens the exercise picker |
| footer | `cancel-button` | `cancel-workout` | Confirm: "Cancel workout?" → trash, restorable for 30 days |

## Actions

- **Finish.** If exercises were added or removed versus the template, a sheet asks "Update template?" with Update template / Save as new template / Only this time. Then back to Journal.
- **Suggested sets.** An exercise done before opens with the sets of the last time, in any workout: same count, each with its own weight and reps, not marked done. This holds for exercises from the template and for ones added here. Tapping ✓ accepts a set; a field still showing a grey value is saved with it.
- **Cancel.** Confirm dialog; the workout moves to the trash; back to Journal.
- **Exercise name.** Opens that exercise's history (`/exercise/:id`). The `⋯` menu moves the exercise up or down or removes it. Tapping a set number lets you remove that set.
- **Auto-finish.** After 20 minutes without activity the workout finishes by itself.

## Edge cases

- Only sets marked done count in the journal, in progress and as "previous" next time. A set left unmarked is kept as entered but is not a result.
- Empty workout: only the footer is shown until an exercise is added.
- Warm-up is disabled until the first working set has a weight. A weight still being typed counts, so tapping Warm-up with the keyboard open works. Number fields select their whole value on focus, so typing replaces it.
- Leaving the app keeps the workout; it resumes on the next start.

## Related

[Screens](./README.md) · `spec/features/workout.md` · `spec/scenarios/flows/`
