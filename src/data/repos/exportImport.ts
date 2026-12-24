// AC-5: export all data as JSON and import it back. Also accepts the pre-spec app's export (version 1).
import type { Db } from '../db';
import type { DataContext } from '../context';
import { recordChange, type SyncedEntity } from '../context';
import { createTemplate } from './templates';
import { getOrCreateExercise } from './exercises';
import { toGrams } from '../../domain/units';
import { uuidv7 } from '../ids';
import { renumberVersions, VERSION_SCOPE } from '../versions';

const TABLES: SyncedEntity[] = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set', 'workout_version', 'setting', 'layout_version'];
export const EXPORT_FORMAT = 'gym-tracker-export';

export interface ExportFile { format: typeof EXPORT_FORMAT; version: 2; exportedAt: number; tables: Record<string, Record<string, unknown>[]> }

export async function exportAll(ctx: DataContext): Promise<ExportFile> {
  const tables: ExportFile['tables'] = {};
  for (const t of TABLES) tables[t] = await ctx.db.all(`SELECT * FROM ${t}`);
  return { format: EXPORT_FORMAT, version: 2, exportedAt: ctx.now(), tables };
}

/**
 * Merges the file into what is on the phone. A row with the same id takes the file's content and counts as
 * edited now, so other devices get it too; everything else stays. Never INSERT OR REPLACE: that deletes the
 * old row first, and the delete cascades to exercises and sets that are not in the file.
 */
async function importV2(ctx: DataContext, tx: Db, file: ExportFile) {
  await tx.exec('PRAGMA defer_foreign_keys = ON');
  const sameName = new Map<string, string>(); // exercise id in the file → id of the same-named one here
  const scopes = new Map<string, { table: SyncedEntity; scope: string | null }>();
  for (const t of TABLES) {
    const known = new Set((await tx.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name));
    const key = t === 'setting' ? 'key' : 'id';
    for (const source of file.tables[t] ?? []) {
      const row = { ...source };
      if (typeof row[key] !== 'string' || Object.keys(row).some((c) => !known.has(c))) throw new Error('invalid file');
      const id = row[key];
      if (t === 'exercise' && row.deleted_at == null) {
        const [twin] = await tx.all<{ id: string }>('SELECT id FROM exercise WHERE name = ? AND id != ? AND deleted_at IS NULL', [String(row.name), id]);
        if (twin) { sameName.set(id, twin.id); continue; }
      }
      if (t === 'workout_exercise') row.exercise_id = sameName.get(String(row.exercise_id)) ?? row.exercise_id;
      if (t === 'template_version') for (const [from, to] of sameName) row.exercises_json = String(row.exercises_json).split(from).join(to);
      if (t in VERSION_SCOPE) {
        const [stored] = await tx.all(`SELECT id FROM ${t} WHERE id = ?`, [id]);
        if (stored) { // versions never change once stored, but this one must outlive a deletion on another phone, like its parent
          await recordChange(tx, t, id, 'restore');
          continue;
        }
        const column = VERSION_SCOPE[t] ?? null;
        const scope = column ? String(row[column]) : null;
        scopes.set(`${t}:${scope}`, { table: t, scope });
        // A free negative number for now; renumberVersions gives it its place by date.
        const [{ low }] = await tx.all<{ low: number | null }>(`SELECT MIN(version_no) AS low FROM ${t}`);
        row.version_no = Math.min(low ?? 0, 0) - 1;
      } else {
        row.updated_at = ctx.hlc.now();
        row.device_id = ctx.deviceId;
      }
      const cols = Object.keys(row);
      const updates = cols.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`);
      await tx.run(
        `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(${key}) DO UPDATE SET ${updates.join(', ')}`,
        cols.map((c) => row[c] as string | number | null));
      await recordChange(tx, t, id, 'restore');
    }
  }
  for (const { table, scope } of scopes.values()) await renumberVersions(tx, table, scope);
  await settleOrder(ctx, tx, file);
}

/**
 * A row that comes back from the file may find its place taken by one added after the export (WR-5, WR-6).
 * The file's rows keep their order; a row that is not in the file goes after the one it shares a number with.
 */
async function settleOrder(ctx: DataContext, tx: Db, file: ExportFile) {
  const idsIn = (t: SyncedEntity) => new Set((file.tables[t] ?? []).map((r) => String(r.id)));
  const parentsIn = (t: SyncedEntity, column: string) => new Set((file.tables[t] ?? []).map((r) => String(r[column])));
  const settle = async (t: 'workout_exercise' | 'workout_set', column: string, where: string, parent: string, next: (last: number, own: number) => number) => {
    const inFile = idsIn(t);
    const rows = await tx.all<{ id: string; n: number }>(`SELECT id, ${column} AS n FROM ${t} WHERE ${where} AND deleted_at IS NULL ORDER BY ${column}, id`, [parent]);
    rows.sort((x, y) => x.n - y.n || Number(inFile.has(y.id)) - Number(inFile.has(x.id)));
    let last = -1;
    for (const row of rows) {
      last = next(last, row.n);
      if (last === row.n) continue;
      await tx.run(`UPDATE ${t} SET ${column} = ?, updated_at = ?, device_id = ? WHERE id = ?`, [last, ctx.hlc.now(), ctx.deviceId, row.id]);
      await recordChange(tx, t, row.id);
    }
  };
  for (const id of parentsIn('workout_exercise', 'workout_id')) await settle('workout_exercise', 'position', 'workout_id = ?', id, (last) => last + 1);
  // Set numbers may have gaps, because a removed set leaves one; only a shared number is moved up.
  for (const id of parentsIn('workout_set', 'workout_exercise_id')) await settle('workout_set', 'set_number', 'is_warmup = 0 AND workout_exercise_id = ?', id, (last, own) => Math.max(last + 1, own));
}

interface LegacyExport {
  version: 1;
  templates: { id: number; name: string; exercises: { name: string; orderIndex: number }[] }[];
  sessions: { templateId: number; startedAt: number; completedAt: number | null;
    exercises: { name: string; orderIndex: number; sets: { setNumber: number; weight: number | null; reps: number | null; completed: boolean }[] }[] }[];
}

async function importLegacy(ctx: DataContext, tx: Db, file: LegacyExport) {
  const names = new Map<number, { id: string; name: string }>();
  for (const t of file.templates) {
    const id = await createTemplate(ctx, t.name, [...t.exercises].sort((a, b) => a.orderIndex - b.orderIndex).map((e) => ({ name: e.name })), tx);
    names.set(t.id, { id, name: t.name });
  }
  for (const s of file.sessions) {
    if (!s.completedAt) continue;
    const tpl = names.get(s.templateId);
    const wid = uuidv7(s.startedAt);
    await tx.run(`INSERT INTO workout (id, template_id, template_name, started_at, finished_at, finish_reason, last_activity_at, updated_at, device_id)
      VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?)`, [wid, tpl?.id ?? null, tpl?.name ?? null, s.startedAt, s.completedAt, s.completedAt, ctx.hlc.now(), ctx.deviceId]);
    await recordChange(tx, 'workout', wid);
    for (const [position, e] of [...s.exercises].sort((a, b) => a.orderIndex - b.orderIndex).entries()) {
      const ex = await getOrCreateExercise(ctx, tx, e.name);
      const weId = uuidv7(s.startedAt);
      await tx.run('INSERT INTO workout_exercise (id, workout_id, exercise_id, position, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)',
        [weId, wid, ex.id, position, ctx.hlc.now(), ctx.deviceId]);
      await recordChange(tx, 'workout_exercise', weId);
      for (const set of e.sets) {
        const sid = uuidv7();
        await tx.run('INSERT INTO workout_set (id, workout_exercise_id, set_number, weight_g, reps, done, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [sid, weId, set.setNumber, set.weight === null ? null : toGrams(set.weight, 'lb'), set.reps, set.completed ? 1 : 0, ctx.hlc.now(), ctx.deviceId]);
        await recordChange(tx, 'workout_set', sid);
      }
    }
  }
}

/** Imports a file; all or nothing. */
export async function importAll(ctx: DataContext, json: string): Promise<void> {
  const file = JSON.parse(json) as ExportFile | LegacyExport;
  await ctx.db.transaction(async (tx) => {
    if ('format' in file && file.format === EXPORT_FORMAT && file.version === 2) await importV2(ctx, tx, file);
    else if (file.version === 1 && 'templates' in file) await importLegacy(ctx, tx, file);
    else throw new Error('This file is not a Gym Tracker export.');
  });
}
