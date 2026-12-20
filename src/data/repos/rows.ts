// Row → model mappers shared by repositories.
import type { Exercise, ExerciseKind, WorkoutSet } from '../../domain/model';

export interface ExerciseRow { id: string; name: string; kind: ExerciseKind; rest_seconds: number }
export const toExercise = (r: ExerciseRow): Exercise => ({ id: r.id, name: r.name, kind: r.kind, restSeconds: r.rest_seconds });

export interface SetRow {
  id: string; workout_exercise_id: string; set_number: number; is_warmup: number;
  weight_g: number | null; reps: number | null; duration_s: number | null; done: number;
}
export const toSet = (r: SetRow): WorkoutSet => ({
  id: r.id, setNumber: r.set_number, isWarmup: !!r.is_warmup, weightG: r.weight_g,
  reps: r.reps, durationS: r.duration_s, done: !!r.done,
});

export const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ');
