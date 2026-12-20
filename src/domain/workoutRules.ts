// WR-1..WR-5 for the v2 model (pure).
import type { WorkoutSet } from './model';

export interface PlannedSet { setNumber: number; weightG: number | null; reps: number | null; durationS: number | null }
export interface PlannedExercise { exerciseId: string; sets: PlannedSet[] }

/**
 * WR-1: exercises and sets come from the last completed workout of the template.
 * WR-2: with no previous workout, the template's exercises with no sets. WR-3: with neither, empty.
 * The exercise list follows the template's current version (so "Update template" / "Only this time"
 * from WR-12 are honoured); for each exercise, sets are copied from the last workout. Warm-up sets
 * are not copied (they are regenerated from the working weight, WR-17).
 */
export function planWorkout(
  templateExerciseIds: string[] | null,
  last: { exerciseId: string; sets: WorkoutSet[] }[] | null,
): PlannedExercise[] {
  const copySets = (sets: WorkoutSet[]): PlannedSet[] =>
    sets.filter((s) => !s.isWarmup).map((s) => ({ setNumber: s.setNumber, weightG: s.weightG, reps: s.reps, durationS: s.durationS }));
  const lastById = new Map((last ?? []).map((e) => [e.exerciseId, e.sets]));
  const ids = templateExerciseIds ?? (last ?? []).map((e) => e.exerciseId);
  return ids.map((exerciseId) => ({ exerciseId, sets: copySets(lastById.get(exerciseId) ?? []) }));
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
