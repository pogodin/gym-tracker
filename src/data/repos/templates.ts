// TP-1..TP-4: templates with immutable versions, duplicate, trash (never touches workouts).
import type { Db } from '../db';
import type { Exercise, ExerciseKind, Template, TemplateVersion } from '../../domain/model';
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';
import { getOrCreateExercise } from './exercises';
import { placeholders, toExercise, type ExerciseRow } from './rows';

interface VersionRow {
  id: string; template_id: string; version_no: number; name: string;
  exercises_json: string; change_note: string | null; created_at: number;
}
interface TemplateRow extends VersionRow { tid: string; deleted_at: number | null }

type ExerciseRef = { exerciseId: string; order: number };

const parseRefs = (json: string): string[] =>
  (JSON.parse(json) as ExerciseRef[]).sort((a, b) => a.order - b.order).map((r) => r.exerciseId);

async function exercisesById(db: Db, ids: string[]): Promise<Map<string, Exercise>> {
  if (!ids.length) return new Map();
  const unique = [...new Set(ids)];
  const rows = await db.all<ExerciseRow>(
    `SELECT id, name, kind, rest_seconds FROM exercise WHERE id IN (${placeholders(unique.length)})`, unique);
  return new Map(rows.map((r) => [r.id, toExercise(r)]));
}

async function toTemplates(db: Db, rows: TemplateRow[]): Promise<Template[]> {
  const refs = rows.map((r) => parseRefs(r.exercises_json));
  const byId = await exercisesById(db, refs.flat());
  return rows.map((r, i) => ({
    id: r.tid, versionId: r.id, versionNo: r.version_no, name: r.name,
    exercises: refs[i].map((id) => byId.get(id)).filter((e): e is Exercise => !!e),
    updatedAt: r.created_at, deletedAt: r.deleted_at,
  }));
}

const CURRENT = `SELECT t.id AS tid, t.deleted_at, v.* FROM template t JOIN template_version v ON v.id = t.current_version_id`;

export async function listTemplates(ctx: DataContext): Promise<Template[]> {
  const rows = await ctx.db.all<TemplateRow>(`${CURRENT} WHERE t.deleted_at IS NULL ORDER BY v.name COLLATE NOCASE`);
  return toTemplates(ctx.db, rows);
}

export async function getTemplate(ctx: DataContext, id: string, db: Db = ctx.db): Promise<Template> {
  const rows = await db.all<TemplateRow>(`${CURRENT} WHERE t.id = ?`, [id]);
  if (!rows.length) throw new Error(`template ${id} not found`);
  return (await toTemplates(db, rows))[0];
}

export interface TemplateExerciseInput { name: string; kind?: ExerciseKind }

async function insertVersion(ctx: DataContext, tx: Db, templateId: string, versionNo: number, name: string,
  exerciseIds: string[], note: string | null): Promise<string> {
  const id = uuidv7(ctx.now());
  const refs: ExerciseRef[] = exerciseIds.map((exerciseId, order) => ({ exerciseId, order }));
  await tx.run(
    `INSERT INTO template_version (id, template_id, version_no, name, exercises_json, change_note, created_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, templateId, versionNo, name.trim(), JSON.stringify(refs), note, ctx.now(), ctx.deviceId]);
  await tx.run('UPDATE template SET current_version_id = ?, updated_at = ?, device_id = ? WHERE id = ?',
    [id, ctx.hlc.now(), ctx.deviceId, templateId]);
  await recordChange(tx, 'template_version', id);
  await recordChange(tx, 'template', templateId);
  return id;
}

async function resolveExercises(ctx: DataContext, tx: Db, exercises: TemplateExerciseInput[]): Promise<string[]> {
  const ids: string[] = [];
  for (const e of exercises) ids.push((await getOrCreateExercise(ctx, tx, e.name, e.kind)).id);
  return ids;
}

export async function createTemplate(ctx: DataContext, name: string, exercises: TemplateExerciseInput[], tx?: Db): Promise<string> {
  const body = async (t: Db) => {
    if (!name.trim()) throw new Error('template name is required');
    const id = uuidv7(ctx.now());
    await t.run('INSERT INTO template (id, updated_at, device_id) VALUES (?, ?, ?)', [id, ctx.hlc.now(), ctx.deviceId]);
    await insertVersion(ctx, t, id, 1, name, await resolveExercises(ctx, t, exercises), 'created');
    return id;
  };
  return tx ? body(tx) : ctx.db.transaction(body);
}

/** "added Dips, removed Curl, renamed to Push A, reordered" */
export function describeChange(before: { name: string; names: string[] }, after: { name: string; names: string[] }): string | null {
  const parts: string[] = [];
  if (before.name.trim() !== after.name.trim()) parts.push(`renamed to ${after.name.trim()}`);
  const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
  const added = after.names.filter((n) => !lower(before.names).includes(n.toLowerCase()));
  const removed = before.names.filter((n) => !lower(after.names).includes(n.toLowerCase()));
  if (added.length) parts.push(`added ${added.join(', ')}`);
  if (removed.length) parts.push(`removed ${removed.join(', ')}`);
  const common = (xs: string[], other: string[]) => lower(xs).filter((n) => lower(other).includes(n));
  if (!added.length && !removed.length && common(before.names, after.names).join('|') !== common(after.names, before.names).join('|')) {
    parts.push('reordered');
  }
  return parts.length ? parts.join(', ') : null;
}

/** TP-3: saving a change creates a new version. Returns null when nothing changed. */
export async function saveTemplate(ctx: DataContext, id: string, name: string, exercises: TemplateExerciseInput[], tx?: Db): Promise<string | null> {
  const body = async (t: Db) => {
    const current = await getTemplate(ctx, id, t);
    const ids = await resolveExercises(ctx, t, exercises);
    const byId = await exercisesById(t, ids);
    const note = describeChange(
      { name: current.name, names: current.exercises.map((e) => e.name) },
      { name, names: ids.map((x) => byId.get(x)!.name) });
    if (!note) return null;
    // Highest number + 1, not current + 1: after a sync the current version (last writer wins)
    // is not always the highest-numbered one.
    const [{ max }] = await t.all<{ max: number }>('SELECT MAX(version_no) AS max FROM template_version WHERE template_id = ?', [id]);
    return insertVersion(ctx, t, id, max + 1, name, ids, note);
  };
  return tx ? body(tx) : ctx.db.transaction(body);
}

export async function listTemplateVersions(ctx: DataContext, id: string): Promise<TemplateVersion[]> {
  const rows = await ctx.db.all<VersionRow>(
    'SELECT * FROM template_version WHERE template_id = ? ORDER BY version_no DESC', [id]);
  const byId = await exercisesById(ctx.db, rows.flatMap((r) => parseRefs(r.exercises_json)));
  return rows.map((r) => ({
    id: r.id, versionNo: r.version_no, name: r.name, changeNote: r.change_note, createdAt: r.created_at,
    exerciseNames: parseRefs(r.exercises_json).map((x) => byId.get(x)?.name ?? '?'),
  }));
}

/** TP-3: restoring creates a new version equal to the old one. */
export async function restoreTemplateVersion(ctx: DataContext, id: string, versionNo: number): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    const [old] = await tx.all<VersionRow>('SELECT * FROM template_version WHERE template_id = ? AND version_no = ?', [id, versionNo]);
    if (!old) throw new Error(`version ${versionNo} not found`);
    const [{ max }] = await tx.all<{ max: number }>('SELECT MAX(version_no) AS max FROM template_version WHERE template_id = ?', [id]);
    return insertVersion(ctx, tx, id, max + 1, old.name, parseRefs(old.exercises_json), `restored v${versionNo}`);
  });
}

/** TP-2: an independent copy named "<name> (copy)". */
export async function duplicateTemplate(ctx: DataContext, id: string): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    const src = await getTemplate(ctx, id, tx);
    const copyId = uuidv7(ctx.now());
    await tx.run('INSERT INTO template (id, updated_at, device_id) VALUES (?, ?, ?)', [copyId, ctx.hlc.now(), ctx.deviceId]);
    await insertVersion(ctx, tx, copyId, 1, `${src.name} (copy)`, src.exercises.map((e) => e.id), `copied from ${src.name}`);
    return copyId;
  });
}

/** TP-4: to the trash; workouts done with it are untouched. */
export async function trashTemplate(ctx: DataContext, id: string) {
  await setTemplateDeleted(ctx, id, ctx.now());
}

export async function restoreTemplate(ctx: DataContext, id: string) {
  await setTemplateDeleted(ctx, id, null);
}

async function setTemplateDeleted(ctx: DataContext, id: string, deletedAt: number | null) {
  await ctx.db.transaction(async (tx) => {
    await tx.run('UPDATE template SET deleted_at = ?, updated_at = ?, device_id = ? WHERE id = ?',
      [deletedAt, ctx.hlc.now(), ctx.deviceId, id]);
    await recordChange(tx, 'template', id);
  });
}

/** Hard delete (trash "delete forever" / 30-day purge). Workouts keep their template_name. */
export async function deleteTemplateForever(ctx: DataContext, id: string, tx?: Db) {
  const body = async (t: Db) => {
    await t.run('UPDATE template SET current_version_id = NULL WHERE id = ?', [id]);
    const versions = await t.all<{ id: string }>('SELECT id FROM template_version WHERE template_id = ?', [id]);
    await t.run('DELETE FROM template_version WHERE template_id = ?', [id]);
    await t.run('DELETE FROM template WHERE id = ?', [id]);
    for (const v of versions) await recordChange(t, 'template_version', v.id, 'delete');
    await recordChange(t, 'template', id, 'delete');
  };
  return tx ? body(tx) : ctx.db.transaction(body);
}
