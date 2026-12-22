// WR-1..WR-5 for the v2 model (pure).
import type { WorkoutSet } from './model';

export interface PlannedSet { setNumber: number; weightG: number | null; reps: number | null; durationS: number | null }
export interface PlannedExercise { exerciseId: string; sets: PlannedSet[] }

/**
 * WR-1: the sets to do now are the sets of the last time each exercise was done, in any workout.
 * WR-2: with no previous workout, the template's exercises with no sets. WR-3: with neither, empty.
 * The exercise list follows the template's current version (so "Update template" / "Only this time"
 * from WR-12 are honoured). An exercise missing from `previous` falls back to the template's last
 * workout.
 */
export function planWorkout(
  templateExerciseIds: string[] | null,
  last: { exerciseId: string; sets: WorkoutSet[] }[] | null,
  previous: Map<string, WorkoutSet[]> = new Map(),
): PlannedExercise[] {
  const lastById = new Map((last ?? []).map((e) => [e.exerciseId, e.sets]));
  const ids = templateExerciseIds ?? (last ?? []).map((e) => e.exerciseId);
  return ids.map((exerciseId) => ({ exerciseId, sets: planSets(previous.get(exerciseId) ?? lastById.get(exerciseId) ?? []) }));
}

/**
 * WR-1: suggested sets, one per working set of last time, done or skipped, numbered 1..n so that set n lines up with
 * `previousForSet`. Warm-up sets are not copied (they are regenerated from the working weight, WR-17).
 */
export function planSets(previous: WorkoutSet[]): PlannedSet[] {
  return previous.filter((s) => !s.isWarmup)
    .map((s, i) => ({ setNumber: i + 1, weightG: s.weightG, reps: s.reps, durationS: s.durationS }));
}

/** WR-10: a set is done when its reps (or seconds, for timed exercises) are entered. 0 means it was not performed. */
export function isPerformed(entered: number | null | undefined): boolean {
  return (entered ?? 0) > 0;
}

/**
 * WR-9: last time's set shown next to a set, if it was done. By number, so removing or skipping a set
 * does not shift the others.
 */
export function previousForSet(set: Pick<WorkoutSet, 'setNumber' | 'isWarmup'>, previous: WorkoutSet[]): WorkoutSet | undefined {
  const prev = set.isWarmup ? undefined : previous[set.setNumber - 1];
  return prev?.done ? prev : undefined;
}

/** WR-4: weight of the exercise's last working set; an explicit weight wins. */
export function weightForNewSet(sets: WorkoutSet[], explicit?: number | null): number | null {
  if (explicit !== undefined && explicit !== null) return explicit;
  const working = sets.filter((s) => !s.isWarmup);
  return working.length ? working[working.length - 1].weightG : null;
}

/** WR-5: working set numbers continue from the highest existing number. */
export function nextWorkingSetNumber(sets: Pick<WorkoutSet, 'setNumber' | 'isWarmup'>[]): number {
  return sets.filter((s) => !s.isWarmup).reduce((max, s) => Math.max(max, s.setNumber), 0) + 1;
}

/** WR-12: exercises added to or removed from the template during the workout. */
export function templateDiff(templateExerciseIds: string[], workoutExerciseIds: string[]) {
  return {
    added: workoutExerciseIds.filter((id) => !templateExerciseIds.includes(id)),
    removed: templateExerciseIds.filter((id) => !workoutExerciseIds.includes(id)),
  };
}
