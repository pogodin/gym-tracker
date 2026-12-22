// Logging a workout (WR-*): start/resume, exercises, sets, warm-ups, finish, cancel, auto-finish.
import type { Db } from '../db';
import type { ExerciseKind, FinishReason, Workout, WorkoutExercise, WorkoutSet, TrashReason } from '../../domain/model';
import { nextWorkingSetNumber, planSets, planWorkout, templateDiff, weightForNewSet } from '../../domain/workoutRules';
import { autoFinishTime, shouldAutoFinish } from '../../domain/autoFinish';
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';
import { getOrCreateExercise } from './exercises';
import { createTemplate, getTemplate, saveTemplate } from './templates';
import { toExercise, toSet, type ExerciseRow, type SetRow } from './rows';

interface WorkoutRow {
  id: string; template_id: string | null; template_version_id: string | null; template_name: string | null;
  started_at: number; finished_at: number | null; finish_reason: FinishReason | null; last_activity_at: number;
  trash_reason: TrashReason | null; edit_count: number; deleted_at: number | null;
}
interface WorkoutExerciseRow extends ExerciseRow { we_id: string; position: number }

const SET_ORDER = 'is_warmup DESC, set_number, id';

export async function loadWorkout(db: Db, id: string): Promise<Workout> {
  const [w] = await db.all<WorkoutRow>('SELECT * FROM workout WHERE id = ?', [id]);
  if (!w) throw new Error(`workout ${id} not found`);
  const exRows = await db.all<WorkoutExerciseRow>(
    `SELECT we.id AS we_id, we.position, e.id, e.name, e.kind, e.rest_seconds
     FROM workout_exercise we JOIN exercise e ON e.id = we.exercise_id
     WHERE we.workout_id = ? AND we.deleted_at IS NULL ORDER BY we.position`, [id]);
  const setRows = await db.all<SetRow>(
    `SELECT s.* FROM workout_set s JOIN workout_exercise we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ? AND s.deleted_at IS NULL ORDER BY ${SET_ORDER}`, [id]);
  const exercises: WorkoutExercise[] = exRows.map((r) => ({
    id: r.we_id, position: r.position, exercise: toExercise(r),
    sets: setRows.filter((s) => s.workout_exercise_id === r.we_id).map(toSet),
  }));
  return {
    id: w.id, templateId: w.template_id, templateVersionId: w.template_version_id, templateName: w.template_name,
    startedAt: w.started_at, finishedAt: w.finished_at, finishReason: w.finish_reason, lastActivityAt: w.last_activity_at,
    trashReason: w.trash_reason, editCount: w.edit_count, deletedAt: w.deleted_at, exercises,
  };
}

export async function getActiveWorkout(ctx: DataContext): Promise<Workout | null> {
  const [row] = await ctx.db.all<{ id: string }>(
    'SELECT id FROM workout WHERE finished_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1');
  return row ? loadWorkout(ctx.db, row.id) : null;
}

async function lastFinishedOfTemplate(db: Db, templateId: string): Promise<Workout | null> {
  const [row] = await db.all<{ id: string }>(
    `SELECT id FROM workout WHERE template_id = ? AND finished_at IS NOT NULL AND deleted_at IS NULL
     ORDER BY finished_at DESC LIMIT 1`, [templateId]);
  return row ? loadWorkout(db, row.id) : null;
}

// --- writes ---------------------------------------------------------------

async function touchWorkout(ctx: DataContext, tx: Db, workoutId: string) {
  await tx.run('UPDATE workout SET last_activity_at = ?, updated_at = ?, device_id = ? WHERE id = ?',
    [ctx.now(), ctx.hlc.now(), ctx.deviceId, workoutId]);
  await recordChange(tx, 'workout', workoutId);
}

async function workoutIdOfExercise(tx: Db, workoutExerciseId: string): Promise<string> {
  const [row] = await tx.all<{ workout_id: string }>('SELECT workout_id FROM workout_exercise WHERE id = ?', [workoutExerciseId]);
  if (!row) throw new Error(`workout exercise ${workoutExerciseId} not found`);
  return row.workout_id;
}

async function workoutExerciseIdOfSet(tx: Db, setId: string): Promise<string> {
  const [row] = await tx.all<{ workout_exercise_id: string }>('SELECT workout_exercise_id FROM workout_set WHERE id = ?', [setId]);
  if (!row) throw new Error(`set ${setId} not found`);
  return row.workout_exercise_id;
}

async function insertSet(ctx: DataContext, tx: Db, workoutExerciseId: string, s: Omit<WorkoutSet, 'id'>): Promise<string> {
  const id = uuidv7(ctx.now());
  await tx.run(
    `INSERT INTO workout_set (id, workout_exercise_id, set_number, is_warmup, weight_g, reps, duration_s, done, updated_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, workoutExerciseId, s.setNumber, s.isWarmup ? 1 : 0, s.weightG, s.reps, s.durationS, s.done ? 1 : 0, ctx.hlc.now(), ctx.deviceId]);
  await recordChange(tx, 'workout_set', id);
  return id;
}

async function insertWorkoutExercise(ctx: DataContext, tx: Db, workoutId: string, exerciseId: string, position: number): Promise<string> {
  const id = uuidv7(ctx.now());
  await tx.run(
    'INSERT INTO workout_exercise (id, workout_id, exercise_id, position, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)',
    [id, workoutId, exerciseId, position, ctx.hlc.now(), ctx.deviceId]);
  await recordChange(tx, 'workout_exercise', id);
  return id;
}

/** WR-7, WR-8, WR-1..3: resume the unfinished workout, or start one (from a template or empty). */
export async function startWorkout(ctx: DataContext, templateId: string | null): Promise<Workout> {
  const id = await ctx.db.transaction(async (tx) => {
    const [active] = await tx.all<{ id: string }>(
      'SELECT id FROM workout WHERE finished_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1');
    if (active) return active.id;

    const template = templateId ? await getTemplate(ctx, templateId, tx) : null;
    const last = templateId ? await lastFinishedOfTemplate(tx, templateId) : null;
    const exerciseIds = template ? template.exercises.map((e) => e.id) : null;
    const plan = planWorkout(
      exerciseIds,
      last ? last.exercises.map((e) => ({ exerciseId: e.exercise.id, sets: e.sets })) : null,
      await previousSets({ ...ctx, db: tx }, exerciseIds ?? []));

    const workoutId = uuidv7(ctx.now());
    await tx.run(
      `INSERT INTO workout (id, template_id, template_version_id, template_name, started_at, last_activity_at, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [workoutId, template?.id ?? null, template?.versionId ?? null, template?.name ?? null, ctx.now(), ctx.now(), ctx.hlc.now(), ctx.deviceId]);
    await recordChange(tx, 'workout', workoutId);
    for (const [position, p] of plan.entries()) {
      const weId = await insertWorkoutExercise(ctx, tx, workoutId, p.exerciseId, position);
      for (const s of p.sets) await insertSet(ctx, tx, weId, { ...s, isWarmup: false, done: false });
    }
    return workoutId;
  });
  return loadWorkout(ctx.db, id);
}

/** WR-10. In a live workout the exercise arrives with last time's sets to do again (WR-1). */
export async function addWorkoutExercise(ctx: DataContext, workoutId: string, name: string, kind?: ExerciseKind): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    const exercise = await getOrCreateExercise(ctx, tx, name, kind);
    const [{ n }] = await tx.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM workout_exercise WHERE workout_id = ? AND deleted_at IS NULL', [workoutId]);
    const id = await insertWorkoutExercise(ctx, tx, workoutId, exercise.id, n);
    // Not when editing a past workout: suggestions there would look like something that was done.
    const [{ finished_at }] = await tx.all<{ finished_at: number | null }>('SELECT finished_at FROM workout WHERE id = ?', [workoutId]);
    if (finished_at === null) {
      const previous = (await previousSets({ ...ctx, db: tx }, [exercise.id], workoutId)).get(exercise.id) ?? [];
      for (const s of planSets(previous)) await insertSet(ctx, tx, id, { ...s, isWarmup: false, done: false });
    }
    await touchWorkout(ctx, tx, workoutId);
    return id;
  });
}

async function deleteWorkoutExerciseRows(tx: Db, workoutExerciseId: string) {
  const sets = await tx.all<{ id: string }>('SELECT id FROM workout_set WHERE workout_exercise_id = ?', [workoutExerciseId]);
  await tx.run('DELETE FROM workout_set WHERE workout_exercise_id = ?', [workoutExerciseId]);
  await tx.run('DELETE FROM workout_exercise WHERE id = ?', [workoutExerciseId]);
  for (const s of sets) await recordChange(tx, 'workout_set', s.id, 'delete');
  await recordChange(tx, 'workout_exercise', workoutExerciseId, 'delete');
}

/** Ordered workout_exercise ids → positions 0..n-1 (WR-6). */
async function reindex(ctx: DataContext, tx: Db, orderedIds: string[]) {
  for (const [position, id] of orderedIds.entries()) {
    await tx.run('UPDATE workout_exercise SET position = ?, updated_at = ?, device_id = ? WHERE id = ?',
      [position, ctx.hlc.now(), ctx.deviceId, id]);
    await recordChange(tx, 'workout_exercise', id);
  }
}

async function orderedExerciseIds(tx: Db, workoutId: string): Promise<string[]> {
  const rows = await tx.all<{ id: string }>(
    'SELECT id FROM workout_exercise WHERE workout_id = ? AND deleted_at IS NULL ORDER BY position', [workoutId]);
  return rows.map((r) => r.id);
}

export async function removeWorkoutExercise(ctx: DataContext, workoutExerciseId: string) {
  await ctx.db.transaction(async (tx) => {
    const workoutId = await workoutIdOfExercise(tx, workoutExerciseId);
    await deleteWorkoutExerciseRows(tx, workoutExerciseId);
    await reindex(ctx, tx, await orderedExerciseIds(tx, workoutId));
    await touchWorkout(ctx, tx, workoutId);
  });
}

/** WR-10, WR-6: move an exercise from one index to another. */
export async function moveWorkoutExercise(ctx: DataContext, workoutId: string, from: number, to: number) {
  await ctx.db.transaction(async (tx) => {
    const ids = await orderedExerciseIds(tx, workoutId);
    if (from < 0 || from >= ids.length || to < 0 || to >= ids.length || from === to) return;
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    await reindex(ctx, tx, ids);
    await touchWorkout(ctx, tx, workoutId);
  });
}

async function setsOf(tx: Db, workoutExerciseId: string): Promise<WorkoutSet[]> {
  const rows = await tx.all<SetRow>(
    `SELECT * FROM workout_set WHERE workout_exercise_id = ? AND deleted_at IS NULL ORDER BY ${SET_ORDER}`, [workoutExerciseId]);
  return rows.map(toSet);
}

/** WR-4, WR-5: a new working set pre-filled with the last set's weight. */
export async function addSet(ctx: DataContext, workoutExerciseId: string, explicitWeightG?: number | null): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    const sets = await setsOf(tx, workoutExerciseId);
    const id = await insertSet(ctx, tx, workoutExerciseId, {
      setNumber: nextWorkingSetNumber(sets), isWarmup: false,
      weightG: weightForNewSet(sets, explicitWeightG), reps: null, durationS: null, done: false,
    });
    await touchWorkout(ctx, tx, await workoutIdOfExercise(tx, workoutExerciseId));
    return id;
  });
}

export type SetPatch = Partial<Pick<WorkoutSet, 'weightG' | 'reps' | 'durationS' | 'done'>>;

export async function updateSet(ctx: DataContext, setId: string, patch: SetPatch) {
  await ctx.db.transaction(async (tx) => {
    const cols: string[] = [];
    const params: (number | null)[] = [];
    if ('weightG' in patch) { cols.push('weight_g = ?'); params.push(patch.weightG ?? null); }
    if ('reps' in patch) { cols.push('reps = ?'); params.push(patch.reps ?? null); }
    if ('durationS' in patch) { cols.push('duration_s = ?'); params.push(patch.durationS ?? null); }
    if ('done' in patch) { cols.push('done = ?'); params.push(patch.done ? 1 : 0); }
    if (!cols.length) return;
    await tx.run(`UPDATE workout_set SET ${cols.join(', ')}, updated_at = ?, device_id = ? WHERE id = ?`,
      [...params, ctx.hlc.now(), ctx.deviceId, setId]);
    await recordChange(tx, 'workout_set', setId);
    await touchWorkout(ctx, tx, await workoutIdOfExercise(tx, await workoutExerciseIdOfSet(tx, setId)));
  });
}

/**
 * WR-9, WR-10: mark a set done. Fields still empty are saved with the grey values the row shows
 * (`shown`, from last time). Filled in SQL, so a value typed a moment ago is never overwritten.
 */
export async function markSetDone(ctx: DataContext, setId: string, shown: Partial<Pick<WorkoutSet, 'weightG' | 'reps' | 'durationS'>> = {}) {
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `UPDATE workout_set SET done = 1, weight_g = COALESCE(weight_g, ?), reps = COALESCE(reps, ?), duration_s = COALESCE(duration_s, ?),
         updated_at = ?, device_id = ? WHERE id = ?`,
      [shown.weightG ?? null, shown.reps ?? null, shown.durationS ?? null, ctx.hlc.now(), ctx.deviceId, setId]);
    await recordChange(tx, 'workout_set', setId);
    await touchWorkout(ctx, tx, await workoutIdOfExercise(tx, await workoutExerciseIdOfSet(tx, setId)));
  });
}

export async function removeSet(ctx: DataContext, setId: string) {
  await ctx.db.transaction(async (tx) => {
    const weId = await workoutExerciseIdOfSet(tx, setId);
    await tx.run('DELETE FROM workout_set WHERE id = ?', [setId]);
    await recordChange(tx, 'workout_set', setId, 'delete');
    await touchWorkout(ctx, tx, await workoutIdOfExercise(tx, weId));
  });
}

/** WR-17: replace the exercise's warm-up sets with the given ones (weights in grams). */
export async function setWarmups(ctx: DataContext, workoutExerciseId: string, warmups: { weightG: number; reps: number }[]) {
  await ctx.db.transaction(async (tx) => {
    const old = await tx.all<{ id: string }>(
      'SELECT id FROM workout_set WHERE workout_exercise_id = ? AND is_warmup = 1', [workoutExerciseId]);
    await tx.run('DELETE FROM workout_set WHERE workout_exercise_id = ? AND is_warmup = 1', [workoutExerciseId]);
    for (const o of old) await recordChange(tx, 'workout_set', o.id, 'delete');
    for (const [i, w] of warmups.entries()) {
      await insertSet(ctx, tx, workoutExerciseId,
        { setNumber: i + 1, isWarmup: true, weightG: w.weightG, reps: w.reps, durationS: null, done: false });
    }
    await touchWorkout(ctx, tx, await workoutIdOfExercise(tx, workoutExerciseId));
  });
}

/** WR-19: finish with start, finish time (and so duration). */
export async function finishWorkout(ctx: DataContext, workoutId: string, reason: FinishReason = 'user', at?: number) {
  await ctx.db.transaction(async (tx) => {
    await tx.run('UPDATE workout SET finished_at = ?, finish_reason = ?, updated_at = ?, device_id = ? WHERE id = ?',
      [at ?? ctx.now(), reason, ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

/** WR-19: cancel moves the workout to the trash (HI-5). */
export async function cancelWorkout(ctx: DataContext, workoutId: string) {
  await ctx.db.transaction(async (tx) => {
    await tx.run("UPDATE workout SET deleted_at = ?, trash_reason = 'cancelled', updated_at = ?, device_id = ? WHERE id = ?",
      [ctx.now(), ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

/** WR-20: finish the active workout if idle for 20 minutes. Returns its id when it did. */
export async function autoFinishIfIdle(ctx: DataContext): Promise<string | null> {
  const [row] = await ctx.db.all<{ id: string; last_activity_at: number }>(
    'SELECT id, last_activity_at FROM workout WHERE finished_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1');
  if (!row || !shouldAutoFinish(row.last_activity_at, ctx.now())) return null;
  await finishWorkout(ctx, row.id, 'auto_inactive', autoFinishTime(row.last_activity_at));
  return row.id;
}

/** WR-12: exercise names added/removed compared with the template version the workout started from. */
export async function workoutTemplateChanges(ctx: DataContext, workout: Workout): Promise<{ added: string[]; removed: string[] } | null> {
  if (!workout.templateId) return null;
  let template;
  try {
    template = await getTemplate(ctx, workout.templateId);
  } catch {
    return null; // template deleted forever
  }
  if (template.deletedAt) return null;
  const names = new Map([...template.exercises, ...workout.exercises.map((e) => e.exercise)].map((e) => [e.id, e.name]));
  const diff = templateDiff(template.exercises.map((e) => e.id), workout.exercises.map((e) => e.exercise.id));
  if (!diff.added.length && !diff.removed.length) return null;
  return { added: diff.added.map((id) => names.get(id)!), removed: diff.removed.map((id) => names.get(id)!) };
}

export type TemplateChoice = 'update' | 'new' | 'once';

/** WR-12: apply the user's answer to "Update template?". */
export async function applyTemplateChoice(ctx: DataContext, workout: Workout, choice: TemplateChoice, newName?: string) {
  if (choice === 'once' || !workout.templateId) return;
  const exercises = workout.exercises.map((e) => ({ name: e.exercise.name, kind: e.exercise.kind }));
  if (choice === 'update') {
    const template = await getTemplate(ctx, workout.templateId);
    await saveTemplate(ctx, workout.templateId, template.name, exercises);
  } else {
    const id = await createTemplate(ctx, newName?.trim() || `${workout.templateName ?? 'Workout'} (new)`, exercises);
    await ctx.db.transaction(async (tx) => {
      const t = await getTemplate(ctx, id, tx);
      await tx.run('UPDATE workout SET template_id = ?, template_version_id = ?, template_name = ?, updated_at = ?, device_id = ? WHERE id = ?',
        [t.id, t.versionId, t.name, ctx.hlc.now(), ctx.deviceId, workout.id]);
      await recordChange(tx, 'workout', workout.id);
    });
  }
}

/**
 * WR-9: for each exercise, the working sets marked done in the most recent finished (not trashed) workout
 * where it has any, other than `excludeWorkoutId`. Sets never marked done were not performed.
 */
export async function previousSets(ctx: DataContext, exerciseIds: string[], excludeWorkoutId?: string): Promise<Map<string, WorkoutSet[]>> {
  const result = new Map<string, WorkoutSet[]>();
  for (const exerciseId of new Set(exerciseIds)) {
    const [we] = await ctx.db.all<{ id: string }>(
      `SELECT we.id FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
       WHERE we.exercise_id = ? AND we.deleted_at IS NULL AND w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND w.id != ?
         AND EXISTS (SELECT 1 FROM workout_set s WHERE s.workout_exercise_id = we.id AND s.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1)
       ORDER BY w.started_at DESC, we.position LIMIT 1`, [exerciseId, excludeWorkoutId ?? '']);
    if (!we) continue;
    result.set(exerciseId, (await setsOf(ctx.db, we.id)).filter((s) => !s.isWarmup && s.done));
  }
  return result;
}
