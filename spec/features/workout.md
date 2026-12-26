# Workout logging (WR)

## Starting

- **WR-1 (Must)** A new workout from a template has the exercises of that template. Each exercise starts with the sets of the last time it was done, in any workout: the same number of sets, each with its own weight and reps (for example 5, 4, 3). "Done" means a finished workout with at least one done set (WR-10). **The number of sets changes only when the user adds or removes a set**: a set skipped last time is offered again. Suggested reps are grey until the user enters them. An exercise added by hand to a live workout starts the same way. If the exercise has no such workout, its sets come from the last completed workout of the template.
- **WR-2 (Must)** With no previous workout, it takes the template's exercises with no sets. **WR-3 (Must)** With neither, the workout starts empty. *(exists)*
- **WR-7 (Must)** A workout can also be started without a template (empty workout, add exercises as you go).
- **WR-8 (Must)** An unfinished workout is resumed, not duplicated, when the user opens the app or taps "+". *(exists)*

## Logging sets

- **WR-4 (Must)** A new set is pre-filled with the weight of the exercise's last set; an explicit weight wins. *(exists)*
- **WR-5 (Must)** Set numbers continue from the highest existing number. **WR-6 (Must)** Reordering exercises keeps order indexes 0..n-1. *(exists)*
- **WR-9 (Must)** Each set row shows "Last time" (weight x reps of the same set in the last workout with this exercise; a dash if it was skipped), weight and reps. "Last time" stays in view and does not change when the user types another weight or other reps, so every set can be compared with today's. The weight is pre-filled. The reps field shows the suggestion in grey: tapping it fills the number in, so the same reps as last time need no typing, and typing replaces it.
- **WR-10 (Must)** A set is done when the user enters its reps (seconds for a timed exercise); there is no separate button. Emptying the field, or typing 0, makes it not done. Changing only the weight does not. Exercises and sets can be added and removed during the workout, and exercises can be reordered. Removing a set or an exercise takes effect at once, without a confirmation.
- **WR-11 (Must)** Exercises without weight are supported: bodyweight (reps only, optional added weight) and timed (duration instead of reps).

- **WR-22 (Must)** An entered number is never lost when the app closes. Weight and reps are saved as they are typed, and when a tap fills in the suggestion, not only when the field is left. If the phone closes the app, the workout reopens with the number the field showed, and a set whose reps were showing is done (WR-10). The check mark and the rest timer still wait until the user leaves the field.

## Template changes during a workout

- **WR-12 (Must)** If the user adds or removes an exercise during a workout from a template, then on finish the app asks: "Update template?" with options **Update template**, **Save as new template** (suggested name: the template's name with "(new)"), **Only this time**. The question is skipped when the template is in the trash or deleted.

## Rest timer

- **WR-13 (Must)** Entering the reps of a set that was not done starts a rest countdown for that exercise. Only a live workout has a countdown, and only one runs at a time: the next set replaces it. The user can skip it; it disappears by itself a moment after it ends; Finish and Cancel stop it.
- **WR-14 (Must)** The rest time is per exercise: default **3:00** the first time; the user can change it (+/- 15 s or type it: "2:30" or "2.30" is minutes and seconds, a number up to 10 is minutes, a larger number is seconds; a value outside 15 s to 60 min is brought into that range; text that is not a time is ignored), and the app remembers the last used value for that exercise next time.
- **WR-15 (Must)** When the countdown ends, the phone vibrates and plays a sound, also when the app is in the background or the screen is locked (local notification).
- **WR-16 (Must)** The timer is a removable UI block: the user can ask the AI to hide it (AI-*).

## Warm-up sets and plate calculator

- **WR-17 (Must)** For a barbell exercise, "Add warm-up" inserts warm-up sets before the first working set, based on the working weight: bar x 10, 50% x 5, 70% x 3, 85% x 1 (rounded to loadable weights; steps that come out at or below the bar weight are skipped). Pressing it again replaces the warm-up sets. The button is off until a working set has a weight. Warm-up sets are marked and excluded from progress stats.
- **WR-18 (Must)** Tapping the weight of a barbell set opens the plate calculator: plates per side for that weight, using the bar weight (default 45 lb / 20 kg) and the available plates (default 45, 35, 25, 10, 5, 2.5 lb or 25, 20, 15, 10, 5, 2.5, 1.25 kg). Both are editable in settings. If the weight cannot be loaded exactly, show the closest lower load and the difference.

## Finishing

- **WR-19 (Must)** **Finish** saves the workout with start time, finish time and duration. **Cancel** asks for confirmation and moves the workout to the trash (HI-5), not deleted.
- **WR-20 (Must)** A workout with no activity for 20 minutes is finished automatically (sets that are not done are kept as entered). Its finish time is the time of the last activity. The journal shows a note about it until the user taps OK.
- **WR-21 (Should)** The workout screen header shows elapsed time.
