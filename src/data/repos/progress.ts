// PR-1..PR-5: per-exercise progress, excluding warm-ups and trashed workouts (PR-4).
// Only sets marked done count: a set that was pre-filled or typed but never done was not performed.
import type { DataContext } from '../context';
import type { WorkoutSet } from '../../domain/model';
import type { TrainedExercise } from '../../domain/muscleRest';
import { toSet, type SetRow } from './rows';

export interface ProgressPoint { workoutId: string; date: number; bestG: number }

/** PR-1: best working-set weight per workout, oldest first, since `since` (ms). */
export async function bestWeightSeries(ctx: DataContext, exerciseId: string, since = 0): Promise<ProgressPoint[]> {
  const rows = await ctx.db.all<{ workout_id: string; date: number; best: number }>(
    `SELECT w.id AS workout_id, w.started_at AS date, MAX(s.weight_g) AS best
     FROM workout w JOIN workout_exercise we ON we.workout_id = w.id JOIN workout_set s ON s.workout_exercise_id = we.id
     WHERE we.exercise_id = ? AND w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1 AND s.weight_g IS NOT NULL AND w.started_at >= ?
     GROUP BY w.id ORDER BY w.started_at`, [exerciseId, since]);
  return rows.map((r) => ({ workoutId: r.workout_id, date: r.date, bestG: r.best }));
}

/** Exercises that have at least one finished working set, for the picker. */
export async function exercisesWithHistory(ctx: DataContext): Promise<{ id: string; name: string; lastDate: number }[]> {
  return ctx.db.all(
    `SELECT e.id, e.name, MAX(w.started_at) AS lastDate FROM exercise e
     JOIN workout_exercise we ON we.exercise_id = e.id JOIN workout w ON w.id = we.workout_id
     WHERE w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM workout_set s WHERE s.workout_exercise_id = we.id AND s.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1)
     GROUP BY e.id ORDER BY lastDate DESC`);
}

/** TP-7: working sets marked done per exercise in finished workouts that started at or after `since` (ms). */
export async function trainedSince(ctx: DataContext, since: number): Promise<TrainedExercise[]> {
  return ctx.db.all<TrainedExercise & Record<string, string | number>>(
    `SELECT e.name, w.started_at AS date, COUNT(*) AS sets
     FROM workout w JOIN workout_exercise we ON we.workout_id = w.id JOIN exercise e ON e.id = we.exercise_id
       JOIN workout_set s ON s.workout_exercise_id = we.id
     WHERE w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1 AND w.started_at >= ?
     GROUP BY we.id ORDER BY w.started_at DESC`, [since]);
}

export interface ExerciseHistoryEntry { workoutId: string; date: number; sets: WorkoutSet[] }

/** PR-5: all past working sets of an exercise, newest first. */
export async function exerciseHistory(ctx: DataContext, exerciseId: string): Promise<ExerciseHistoryEntry[]> {
  const rows = await ctx.db.all<SetRow & { workout_id: string; date: number }>(
    `SELECT s.*, w.id AS workout_id, w.started_at AS date FROM workout_set s
     JOIN workout_exercise we ON we.id = s.workout_exercise_id JOIN workout w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1
     ORDER BY w.started_at DESC, s.set_number`, [exerciseId]);
  const out: ExerciseHistoryEntry[] = [];
  for (const r of rows) {
    let entry = out[out.length - 1];
    if (!entry || entry.workoutId !== r.workout_id) {
      entry = { workoutId: r.workout_id, date: r.date, sets: [] };
      out.push(entry);
    }
    entry.sets.push(toSet(r));
  }
  return out;
}
