// Pure business rules for workouts. No React, no database: unit-tested in
// workoutRules.test.ts. Rule IDs (WR-n) will be linked to spec/ once it exists.
import type {
  DayTemplateWithExercises,
  SessionExerciseWithSets,
  SessionSet,
  WorkoutSessionWithExercises,
} from '../types';

export interface PlannedSet {
  setNumber: number;
  weight: number | null;
  reps: number | null;
}

export interface PlannedExercise {
  name: string;
  orderIndex: number;
  sets: PlannedSet[];
}

/**
 * WR-1: A new workout copies exercises and sets (weight, reps, set number) from the
 * last completed session of the same template.
 * WR-2: With no usable last session, it takes the template's exercises with no sets.
 * WR-3: With neither, the workout starts empty.
 */
export function planNewSession(
  lastCompleted: WorkoutSessionWithExercises | null | undefined,
  template: DayTemplateWithExercises | null | undefined,
): PlannedExercise[] {
  if (lastCompleted && lastCompleted.exercises.length > 0) {
    return lastCompleted.exercises.map((e) => ({
      name: e.name,
      orderIndex: e.orderIndex,
      sets: e.sets.map((s) => ({ setNumber: s.setNumber, weight: s.weight, reps: s.reps })),
    }));
  }
  if (template && template.exercises.length > 0) {
    return template.exercises.map((e) => ({ name: e.name, orderIndex: e.orderIndex, sets: [] }));
  }
  return [];
}

/** WR-4: A new set is pre-filled with the weight of the exercise's last set; an explicit weight wins. */
export function initialWeightForNewSet(sets: SessionSet[], explicit?: number | null): number | null {
  if (explicit !== undefined && explicit !== null) return explicit;
  return sets.length > 0 ? sets[sets.length - 1].weight : null;
}

/** WR-5: Set numbers continue from the highest existing number (gaps after deletes are kept). */
export function nextSetNumber(sets: Pick<SessionSet, 'setNumber'>[]): number {
  return sets.reduce((max, s) => Math.max(max, s.setNumber), 0) + 1;
}

/** WR-6: After a reorder, order indexes are 0..n-1 in the new display order. */
export function reindexExercises<T extends Pick<SessionExerciseWithSets, 'orderIndex'>>(exercises: T[]): T[] {
  return exercises.map((e, index) => ({ ...e, orderIndex: index }));
}
