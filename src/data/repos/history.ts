// HI-1..HI-5: journal, editing finished workouts with versions, trash with 30-day purge.
import type { Db } from '../db';
import type { TrashReason, Workout, WorkoutSnapshot } from '../../domain/model';
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';
import { loadWorkout } from './workouts';
import { deleteTemplateForever } from './templates';

export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface JournalItem {
  id: string;
  startedAt: number;
  finishedAt: number;
  templateName: string | null;
  exerciseNames: string[];
  setCount: number;
  edited: boolean;
}

/** HI-1: finished workouts, newest first; trashed ones are excluded (HI-5). */
export async function listJournal(ctx: DataContext): Promise<JournalItem[]> {
  const rows = await ctx.db.all<{ id: string; started_at: number; finished_at: number; template_name: string | null; edit_count: number; names: string | null; sets: number }>(
    `SELECT w.id, w.started_at, w.finished_at, w.template_name, w.edit_count,
       (SELECT GROUP_CONCAT(name, char(31)) FROM (SELECT e.name FROM workout_exercise we JOIN exercise e ON e.id = we.exercise_id
          WHERE we.workout_id = w.id AND we.deleted_at IS NULL ORDER BY we.position)) AS names,
       (SELECT COUNT(*) FROM workout_set s JOIN workout_exercise we ON we.id = s.workout_exercise_id
          WHERE we.workout_id = w.id AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND s.is_warmup = 0 AND s.done = 1) AS sets
     FROM workout w WHERE w.finished_at IS NOT NULL AND w.deleted_at IS NULL ORDER BY w.started_at DESC`);
  return rows.map((r) => ({
    id: r.id, startedAt: r.started_at, finishedAt: r.finished_at, templateName: r.template_name,
    exerciseNames: r.names ? r.names.split('\u001f') : [], setCount: r.sets, edited: r.edit_count > 0,
  }));
}

export function snapshotOf(w: Workout): WorkoutSnapshot {
  return {
    startedAt: w.startedAt, finishedAt: w.finishedAt,
    exercises: w.exercises.map((e) => ({
      exerciseId: e.exercise.id,
      sets: e.sets.map(({ setNumber, isWarmup, weightG, reps, durationS, done }) => ({ setNumber, isWarmup, weightG, reps, durationS, done })),
    })),
  };
}

async function insertVersion(ctx: DataContext, tx: Db, workoutId: string, snapshot: WorkoutSnapshot): Promise<{ id: string; versionNo: number }> {
  const [{ max }] = await tx.all<{ max: number | null }>('SELECT MAX(version_no) AS max FROM workout_version WHERE workout_id = ?', [workoutId]);
  const versionNo = (max ?? 0) + 1;
  const id = uuidv7(ctx.now());
  await tx.run('INSERT INTO workout_version (id, workout_id, version_no, snapshot_json, created_at, device_id) VALUES (?, ?, ?, ?, ?, ?)',
    [id, workoutId, versionNo, JSON.stringify(snapshot), ctx.now(), ctx.deviceId]);
  await recordChange(tx, 'workout_version', id);
  return { id, versionNo };
}

async function bumpEditCount(ctx: DataContext, tx: Db, workoutId: string, delta: number) {
  await tx.run('UPDATE workout SET edit_count = edit_count + ?, updated_at = ?, device_id = ? WHERE id = ?',
    [delta, ctx.hlc.now(), ctx.deviceId, workoutId]);
  await recordChange(tx, 'workout', workoutId);
}

/**
 * HI-3: call before editing a finished workout. Keeps the current state as a version.
 * Returns a token for endEdit().
 */
export async function beginEdit(ctx: DataContext, workoutId: string): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    const v = await insertVersion(ctx, tx, workoutId, snapshotOf(await loadWorkout(tx, workoutId)));
    await bumpEditCount(ctx, tx, workoutId, 1);
    return v.id;
  });
}

/** HI-3: if nothing changed since beginEdit(), drop that version so "Edited" only shows real edits. */
export async function endEdit(ctx: DataContext, workoutId: string, versionId: string) {
  await ctx.db.transaction(async (tx) => {
    const [v] = await tx.all<{ snapshot_json: string }>('SELECT snapshot_json FROM workout_version WHERE id = ?', [versionId]);
    if (!v) return;
    const now = JSON.stringify(snapshotOf(await loadWorkout(tx, workoutId)));
    if (now !== v.snapshot_json) return;
    await tx.run('DELETE FROM workout_version WHERE id = ?', [versionId]);
    await recordChange(tx, 'workout_version', versionId, 'delete');
    await bumpEditCount(ctx, tx, workoutId, -1);
  });
}

export interface WorkoutVersion { versionNo: number; createdAt: number; snapshot: WorkoutSnapshot }

export async function listWorkoutVersions(ctx: DataContext, workoutId: string): Promise<WorkoutVersion[]> {
  const rows = await ctx.db.all<{ version_no: number; created_at: number; snapshot_json: string }>(
    'SELECT version_no, created_at, snapshot_json FROM workout_version WHERE workout_id = ? ORDER BY version_no DESC', [workoutId]);
  return rows.map((r) => ({ versionNo: r.version_no, createdAt: r.created_at, snapshot: JSON.parse(r.snapshot_json) }));
}

/** HI-3: restore = keep the current state as a version, then write the old snapshot back. */
export async function restoreWorkoutVersion(ctx: DataContext, workoutId: string, versionNo: number) {
  await ctx.db.transaction(async (tx) => {
    const [row] = await tx.all<{ snapshot_json: string }>(
      'SELECT snapshot_json FROM workout_version WHERE workout_id = ? AND version_no = ?', [workoutId, versionNo]);
    if (!row) throw new Error(`version ${versionNo} not found`);
    const old = JSON.parse(row.snapshot_json) as WorkoutSnapshot;
    await insertVersion(ctx, tx, workoutId, snapshotOf(await loadWorkout(tx, workoutId)));

    const exercises = await tx.all<{ id: string }>('SELECT id FROM workout_exercise WHERE workout_id = ?', [workoutId]);
    for (const e of exercises) {
      const sets = await tx.all<{ id: string }>('SELECT id FROM workout_set WHERE workout_exercise_id = ?', [e.id]);
      await tx.run('DELETE FROM workout_set WHERE workout_exercise_id = ?', [e.id]);
      for (const s of sets) await recordChange(tx, 'workout_set', s.id, 'delete');
      await tx.run('DELETE FROM workout_exercise WHERE id = ?', [e.id]);
      await recordChange(tx, 'workout_exercise', e.id, 'delete');
    }
    for (const [position, e] of old.exercises.entries()) {
      const weId = uuidv7(ctx.now());
      await tx.run('INSERT INTO workout_exercise (id, workout_id, exercise_id, position, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)',
        [weId, workoutId, e.exerciseId, position, ctx.hlc.now(), ctx.deviceId]);
      await recordChange(tx, 'workout_exercise', weId);
      for (const s of e.sets) {
        const setId = uuidv7(ctx.now());
        await tx.run(
          `INSERT INTO workout_set (id, workout_exercise_id, set_number, is_warmup, weight_g, reps, duration_s, done, updated_at, device_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [setId, weId, s.setNumber, s.isWarmup ? 1 : 0, s.weightG, s.reps, s.durationS, s.done ? 1 : 0, ctx.hlc.now(), ctx.deviceId]);
        await recordChange(tx, 'workout_set', setId);
      }
    }
    await tx.run('UPDATE workout SET started_at = ?, finished_at = ?, edit_count = edit_count + 1, updated_at = ?, device_id = ? WHERE id = ?',
      [old.startedAt, old.finishedAt, ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

/** HI-2: change the date; the duration is kept. */
export async function changeWorkoutDate(ctx: DataContext, workoutId: string, newStartedAt: number) {
  await ctx.db.transaction(async (tx) => {
    const [w] = await tx.all<{ started_at: number }>('SELECT started_at FROM workout WHERE id = ?', [workoutId]);
    const shift = newStartedAt - w.started_at;
    await tx.run('UPDATE workout SET started_at = started_at + ?, finished_at = finished_at + ?, updated_at = ?, device_id = ? WHERE id = ?',
      [shift, shift, ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

/** HI-4: delete = to the trash. */
export async function trashWorkout(ctx: DataContext, workoutId: string) {
  await ctx.db.transaction(async (tx) => {
    await tx.run("UPDATE workout SET deleted_at = ?, trash_reason = 'deleted', updated_at = ?, device_id = ? WHERE id = ?",
      [ctx.now(), ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

export interface TrashItem {
  kind: 'workout' | 'template';
  id: string;
  title: string;
  date: number;
  deletedAt: number;
  reason: TrashReason;
}

/** HI-5: trashed workouts (deleted, cancelled) and templates, newest first. */
export async function listTrash(ctx: DataContext): Promise<TrashItem[]> {
  const workouts = await ctx.db.all<{ id: string; template_name: string | null; started_at: number; deleted_at: number; trash_reason: TrashReason | null }>(
    'SELECT id, template_name, started_at, deleted_at, trash_reason FROM workout WHERE deleted_at IS NOT NULL');
  const templates = await ctx.db.all<{ id: string; name: string; created_at: number; deleted_at: number }>(
    `SELECT t.id, v.name, v.created_at, t.deleted_at FROM template t JOIN template_version v ON v.id = t.current_version_id
     WHERE t.deleted_at IS NOT NULL`);
  return [
    ...workouts.map((w): TrashItem => ({ kind: 'workout', id: w.id, title: w.template_name ?? 'Workout', date: w.started_at, deletedAt: w.deleted_at, reason: w.trash_reason ?? 'deleted' })),
    ...templates.map((t): TrashItem => ({ kind: 'template', id: t.id, title: t.name, date: t.created_at, deletedAt: t.deleted_at, reason: 'deleted' })),
  ].sort((a, b) => b.deletedAt - a.deletedAt);
}

/** Restore from the trash. A cancelled, never-finished workout comes back as finished at its last activity. */
export async function restoreWorkout(ctx: DataContext, workoutId: string) {
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `UPDATE workout SET deleted_at = NULL, trash_reason = NULL,
         finish_reason = CASE WHEN finished_at IS NULL THEN 'user' ELSE finish_reason END,
         finished_at = COALESCE(finished_at, last_activity_at), updated_at = ?, device_id = ? WHERE id = ?`,
      [ctx.hlc.now(), ctx.deviceId, workoutId]);
    await recordChange(tx, 'workout', workoutId);
  });
}

export async function deleteWorkoutForever(ctx: DataContext, workoutId: string, tx?: Db) {
  const body = async (t: Db) => {
    const exercises = await t.all<{ id: string }>('SELECT id FROM workout_exercise WHERE workout_id = ?', [workoutId]);
    for (const e of exercises) {
      const sets = await t.all<{ id: string }>('SELECT id FROM workout_set WHERE workout_exercise_id = ?', [e.id]);
      for (const s of sets) await recordChange(t, 'workout_set', s.id, 'delete');
      await recordChange(t, 'workout_exercise', e.id, 'delete');
    }
    const versions = await t.all<{ id: string }>('SELECT id FROM workout_version WHERE workout_id = ?', [workoutId]);
    for (const v of versions) await recordChange(t, 'workout_version', v.id, 'delete');
    await t.run('DELETE FROM workout_version WHERE workout_id = ?', [workoutId]);
    await t.run('DELETE FROM workout WHERE id = ?', [workoutId]); // exercises and sets cascade
    await recordChange(t, 'workout', workoutId, 'delete');
  };
  return tx ? body(tx) : ctx.db.transaction(body);
}

/** HI-5: remove items that have been in the trash for more than 30 days. Returns how many. */
export async function purgeTrash(ctx: DataContext): Promise<number> {
  const cutoff = ctx.now() - TRASH_DAYS * DAY_MS;
  return ctx.db.transaction(async (tx) => {
    const workouts = await tx.all<{ id: string }>('SELECT id FROM workout WHERE deleted_at IS NOT NULL AND deleted_at < ?', [cutoff]);
    const templates = await tx.all<{ id: string }>('SELECT id FROM template WHERE deleted_at IS NOT NULL AND deleted_at < ?', [cutoff]);
    for (const w of workouts) await deleteWorkoutForever(ctx, w.id, tx);
    for (const t of templates) await deleteTemplateForever(ctx, t.id, tx);
    return workouts.length + templates.length;
  });
}
