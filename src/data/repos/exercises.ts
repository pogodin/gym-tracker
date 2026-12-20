// TP-5: free-text exercise names reused across templates; each has a kind and a remembered rest (WR-14).
import type { Db } from '../db';
import type { Exercise, ExerciseKind } from '../../domain/model';
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';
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
