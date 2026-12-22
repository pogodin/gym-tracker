// TP-5: free-text exercise names reused across templates; each has a kind and a remembered rest (WR-14).
import type { Db } from '../db';
import { EXERCISE_KINDS, type Exercise, type ExerciseKind } from '../../domain/model';
import { findInCatalog, suggestFromCatalog } from '../../domain/exerciseCatalog';
import { recentLoads, REST_DAYS, restMark, restReason, startOfDay, type RestMark, type TrainedExercise } from '../../domain/muscleRest';
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';
import { muscleLookup } from './muscles';
import { toExercise, type ExerciseRow } from './rows';

const COLS = 'id, name, kind, rest_seconds';

export async function listExercises(ctx: DataContext): Promise<Exercise[]> {
  const rows = await ctx.db.all<ExerciseRow>(`SELECT ${COLS} FROM exercise WHERE deleted_at IS NULL ORDER BY name`);
  return rows.map(toExercise);
}

/** Names the user already has that contain the typed text (TP-5 suggestions). */
export async function suggestExercises(ctx: DataContext, text: string, limit = 8): Promise<Exercise[]> {
  const q = text.trim();
  if (!q) return [];
  const rows = await ctx.db.all<ExerciseRow>(
    `SELECT ${COLS} FROM exercise WHERE deleted_at IS NULL AND name LIKE ? ESCAPE '\\'
     ORDER BY (name LIKE ? ESCAPE '\\') DESC, name LIMIT ?`,
    [`%${escapeLike(q)}%`, `${escapeLike(q)}%`, limit]);
  return rows.map(toExercise);
}

export interface ExerciseSuggestion { name: string; kind: ExerciseKind; /** Shown next to the name. */ label: string; own: boolean; /** TP-7 */ rest?: { level: RestMark['level']; reason: string } }

/**
 * Suggestions for the add-exercise sheet: the user's own exercises (TP-5), then the built-in catalogue (TP-6).
 * A catalogue exercise the user already has under another name ("OHP") is offered under that name,
 * so its history is not split between two exercises.
 */
export async function suggestForPicker(ctx: DataContext, text: string, limit = 5): Promise<ExerciseSuggestion[]> {
  const fromCatalog = suggestFromCatalog(text, limit);
  const own = await suggestExercises(ctx, text, limit);
  if (fromCatalog.length) {
    const wanted = new Set(fromCatalog.map((c) => c.name));
    for (const e of await listExercises(ctx)) {
      if (!own.some((o) => o.id === e.id) && wanted.has(findInCatalog(e.name)?.name ?? '')) own.push(e);
    }
  }
  const has = new Set(own.map((e) => findInCatalog(e.name)?.name));
  return [
    ...own.map((e) => ({ name: e.name, kind: e.kind, label: EXERCISE_KINDS.find((k) => k.kind === e.kind)?.label ?? '', own: true })),
    ...fromCatalog.filter((c) => !has.has(c.name)).map((c) => ({
      name: c.name, kind: c.kind, label: c.equipment[0].toUpperCase() + c.equipment.slice(1), own: false })),
  ].slice(0, limit);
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

/** The same suggestions with a rest mark where a main muscle was trained in the last days (TP-7). */
export async function suggestWithRest(ctx: DataContext, text: string): Promise<ExerciseSuggestion[]> {
  const suggestions = await suggestForPicker(ctx, text);
  if (!suggestions.length) return [];
  const musclesOf = await muscleLookup(ctx);
  const loads = recentLoads(await trainedSince(ctx, startOfDay(ctx.now(), REST_DAYS)), ctx.now(), musclesOf);
  return suggestions.map((s) => {
    const mark = restMark(s.name, loads, musclesOf);
    return mark ? { ...s, rest: { level: mark.level, reason: restReason(mark) } } : s;
  });
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function getExercise(db: Db, id: string): Promise<Exercise> {
  const [row] = await db.all<ExerciseRow>(`SELECT ${COLS} FROM exercise WHERE id = ?`, [id]);
  if (!row) throw new Error(`exercise ${id} not found`);
  return toExercise(row);
}

/** Existing exercise with that name (case-insensitive), or a new one of the given kind. */
export async function getOrCreateExercise(ctx: DataContext, tx: Db, rawName: string, kind: ExerciseKind = 'barbell'): Promise<Exercise> {
  const name = rawName.trim();
  if (!name) throw new Error('exercise name is required');
  const [row] = await tx.all<ExerciseRow>(`SELECT ${COLS} FROM exercise WHERE name = ? AND deleted_at IS NULL`, [name]);
  if (row) return toExercise(row);
  const id = uuidv7(ctx.now());
  await tx.run('INSERT INTO exercise (id, name, kind, updated_at, device_id) VALUES (?, ?, ?, ?, ?)',
    [id, name, kind, ctx.hlc.now(), ctx.deviceId]);
  await recordChange(tx, 'exercise', id);
  return { id, name, kind, restSeconds: 180 };
}

export async function updateExercise(ctx: DataContext, id: string, patch: Partial<Pick<Exercise, 'kind' | 'restSeconds' | 'name'>>) {
  await ctx.db.transaction(async (tx) => {
    const sets: string[] = [];
    const params: (string | number)[] = [];
    if (patch.kind) { sets.push('kind = ?'); params.push(patch.kind); }
    if (patch.restSeconds !== undefined) { sets.push('rest_seconds = ?'); params.push(patch.restSeconds); }
    if (patch.name) { sets.push('name = ?'); params.push(patch.name.trim()); }
    if (!sets.length) return;
    await tx.run(`UPDATE exercise SET ${sets.join(', ')}, updated_at = ?, device_id = ? WHERE id = ?`,
      [...params, ctx.hlc.now(), ctx.deviceId, id]);
    await recordChange(tx, 'exercise', id);
  });
}
