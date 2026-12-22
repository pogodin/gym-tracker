// Sync engine (architecture §5): push the outbox, pull other devices' rows, apply them in one transaction.
import { recordChange, type DataContext, type SyncedEntity } from '../data/context';
import type { SqlValue } from '../data/db';

export interface Change { entity: SyncedEntity; id: string; updatedAt: string; deleted: boolean; row: Record<string, unknown> | null }
export interface SyncResponse { accepted: string[]; cursor: number; changes: Change[]; more: boolean }
export type Transport = (body: { deviceId: string; cursor: number; changes: Change[] }) => Promise<SyncResponse>;

/** Parents before children, so foreign keys hold when a fresh device pulls everything. */
const ORDER: SyncedEntity[] = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'];
const KEY: Partial<Record<SyncedEntity, string>> = { setting: 'key' };
const HAS_UPDATED_AT = new Set<SyncedEntity>(['exercise', 'template', 'workout', 'workout_exercise', 'workout_set', 'setting']);
/** Append-only tables numbered per scope (column, or null for one global scope); see renumberVersions. */
const VERSION_SCOPE: Partial<Record<SyncedEntity, string | null>> = { template_version: 'template_id', workout_version: 'workout_id', layout_version: null };
const BATCH = 500;
/** A push also stops at about this size, so a long history never makes one oversized request. */
const BATCH_CHARS = 2_000_000;

const keyOf = (e: SyncedEntity) => KEY[e] ?? 'id';

async function getCursor(ctx: DataContext): Promise<number> {
  const [row] = await ctx.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'cursor'");
  return row ? Number(row.value) : 0;
}

/** One push + pull round. Returns how many local and remote changes moved, and whether more local changes wait. */
export async function syncOnce(ctx: DataContext, send: Transport): Promise<{ pushed: number; pulled: number; more: boolean }> {
  const outbox = await ctx.db.all<{ seq: number; entity: SyncedEntity; row_id: string }>(
    'SELECT seq, entity, row_id FROM sync_outbox ORDER BY seq LIMIT ?', [BATCH]);
  const seen = new Set<string>();
  const changes: Change[] = [];
  let lastSeq = 0;
  let size = 0;
  for (const o of outbox) {
    if (size > BATCH_CHARS) break;
    lastSeq = o.seq;
    const k = `${o.entity}:${o.row_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const [row] = await ctx.db.all<Record<string, unknown>>(`SELECT * FROM ${o.entity} WHERE ${keyOf(o.entity)} = ?`, [o.row_id]);
    const updatedAt = row ? String(row.updated_at ?? `${String(row.created_at).padStart(13, '0')}-000000-${ctx.deviceId}`) : ctx.hlc.now();
    const change = { entity: o.entity, id: o.row_id, updatedAt, deleted: !row, row: row ?? null };
    changes.push(change);
    size += JSON.stringify(change).length;
  }

  let cursor = await getCursor(ctx);
  const pulled: Change[] = [];
  let first = true;
  for (;;) {
    const res = await send({ deviceId: ctx.deviceId, cursor, changes: first ? changes : [] });
    first = false;
    pulled.push(...res.changes);
    cursor = res.cursor;
    if (!res.more) break;
  }

  const more = outbox.length === BATCH || lastSeq < (outbox[outbox.length - 1]?.seq ?? 0);
  await ctx.db.transaction(async (tx) => {
    await tx.exec('PRAGMA defer_foreign_keys = ON');
    const sorted = [...pulled].sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));
    for (const c of sorted) await applyChange(ctx, tx, c);
    if (pulled.some((c) => c.entity === 'exercise' || c.entity === 'workout_exercise' || c.entity === 'template_version')) await repointMergedExercises(ctx, tx);
    // Version numbers are local display order. Renumber every scope that gained a version on
    // either side, so both devices end with the same numbers whatever order they synced in.
    const scopes = new Map<string, { entity: SyncedEntity; scope: string | null }>();
    for (const c of [...changes, ...pulled]) {
      if (!(c.entity in VERSION_SCOPE) || !c.row) continue;
      const column = VERSION_SCOPE[c.entity] ?? null;
      const scope = column ? String(c.row[column]) : null;
      scopes.set(`${c.entity}:${scope}`, { entity: c.entity, scope });
    }
    for (const { entity, scope } of scopes.values()) await renumberVersions(tx, entity, scope);
    if (outbox.length) await tx.run('DELETE FROM sync_outbox WHERE seq <= ?', [lastSeq]);
    await tx.run("INSERT INTO sync_state (key, value) VALUES ('cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [String(cursor)]);
  });
  return { pushed: changes.length, pulled: pulled.length, more };
}

/**
 * Two devices created "Squat" offline with different ids. Both must pick the same survivor,
 * whichever of them syncs first, so the rule uses only the ids: the smaller id wins.
 * The loser is kept as a soft-deleted row (it still syncs, so every device learns of the merge)
 * and `repointMergedExercises` moves references to the survivor.
 * Returns the row to store for the pulled exercise.
 */
async function mergeSameNamedExercise(ctx: DataContext, tx: DataContext['db'], row: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (row.deleted_at != null) return row;
  const [twin] = await tx.all<{ id: string }>('SELECT id FROM exercise WHERE name = ? AND id != ? AND deleted_at IS NULL', [String(row.name), String(row.id)]);
  if (!twin) return row;
  if (twin.id < String(row.id)) {
    // The pulled one loses: store it as merged and tell the server.
    await recordChange(tx, 'exercise', String(row.id));
    return { ...row, deleted_at: ctx.now(), updated_at: ctx.hlc.now(), device_id: ctx.deviceId };
  }
  await tx.run('UPDATE exercise SET deleted_at = ?, updated_at = ?, device_id = ? WHERE id = ?', [ctx.now(), ctx.hlc.now(), ctx.deviceId, twin.id]);
  await recordChange(tx, 'exercise', twin.id);
  return row;
}

/** Points every reference to a merged (soft-deleted) exercise at its live same-named survivor. */
async function repointMergedExercises(ctx: DataContext, tx: DataContext['db']) {
  const merged = await tx.all<{ loser: string; winner: string }>(
    `SELECT d.id AS loser, l.id AS winner FROM exercise d JOIN exercise l ON l.name = d.name AND l.deleted_at IS NULL AND l.id != d.id
     WHERE d.deleted_at IS NOT NULL`);
  for (const { loser, winner } of merged) {
    const wes = await tx.all<{ id: string }>('SELECT id FROM workout_exercise WHERE exercise_id = ?', [loser]);
    for (const we of wes) {
      await tx.run('UPDATE workout_exercise SET exercise_id = ?, updated_at = ?, device_id = ? WHERE id = ?', [winner, ctx.hlc.now(), ctx.deviceId, we.id]);
      await recordChange(tx, 'workout_exercise', we.id);
    }
    // Template versions are append-only on the server, so each device rewrites its own copy the same way.
    const versions = await tx.all<{ id: string; exercises_json: string }>('SELECT id, exercises_json FROM template_version WHERE exercises_json LIKE ?', [`%${loser}%`]);
    for (const v of versions) {
      await tx.run('UPDATE template_version SET exercises_json = ? WHERE id = ?', [v.exercises_json.split(loser).join(winner), v.id]);
    }
  }
}

/**
 * Numbers the versions of one scope 1..n by creation time (id breaks ties). Two devices that
 * hold the same versions therefore show the same numbers, and the newest is always the highest.
 */
async function renumberVersions(tx: DataContext['db'], entity: SyncedEntity, scope: string | null) {
  const column = VERSION_SCOPE[entity];
  const rows = await tx.all<{ id: string; version_no: number }>(
    `SELECT id, version_no FROM ${entity}${column ? ` WHERE ${column} = ?` : ''} ORDER BY created_at, id`, column ? [scope] : []);
  if (rows.every((r, i) => r.version_no === i + 1)) return;
  // Two passes, so the UNIQUE (scope, version_no) constraint never sees a duplicate.
  const floor = Math.min(0, ...rows.map((r) => r.version_no)) - 1;
  for (const [i, r] of rows.entries()) await tx.run(`UPDATE ${entity} SET version_no = ? WHERE id = ?`, [floor - i, r.id]);
  for (const [i, r] of rows.entries()) await tx.run(`UPDATE ${entity} SET version_no = ? WHERE id = ?`, [i + 1, r.id]);
}

async function applyChange(ctx: DataContext, tx: DataContext['db'], c: Change) {
  ctx.hlc.observe(c.updatedAt);
  const key = keyOf(c.entity);
  const [local] = await tx.all<Record<string, unknown>>(`SELECT * FROM ${c.entity} WHERE ${key} = ?`, [c.id]);
  if (HAS_UPDATED_AT.has(c.entity) && local && String(local.updated_at) > c.updatedAt) return; // local is newer
  if (c.deleted) {
    if (c.entity === 'template') await tx.run('UPDATE template SET current_version_id = NULL WHERE id = ?', [c.id]);
    await tx.run(`DELETE FROM ${c.entity} WHERE ${key} = ?`, [c.id]);
    return;
  }
  if (!c.row) return;
  const columns = (await tx.all<{ name: string }>(`PRAGMA table_info(${c.entity})`)).map((r) => r.name);
  const row: Record<string, unknown> = { ...c.row };
  if (c.entity in VERSION_SCOPE) {
    if (local) return; // append-only: a stored version never changes
    // Park the new version on a free negative number; renumberVersions gives it its place.
    const [{ low }] = await tx.all<{ low: number | null }>(`SELECT MIN(version_no) AS low FROM ${c.entity}`);
    row.version_no = Math.min(low ?? 0, 0) - 1;
  }
  const stored = c.entity === 'exercise' ? await mergeSameNamedExercise(ctx, tx, row) : row;
  const cols = columns.filter((col) => col in stored);
  // Upsert, never INSERT OR REPLACE: REPLACE deletes the old row first, and that delete
  // cascades to the children (a pulled workout update would wipe its exercises and sets).
  const updates = cols.filter((col) => col !== key).map((col) => `${col} = excluded.${col}`);
  await tx.run(
    `INSERT INTO ${c.entity} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
     ON CONFLICT(${key}) DO ${updates.length ? `UPDATE SET ${updates.join(', ')}` : 'NOTHING'}`,
    cols.map((col) => stored[col] as SqlValue));
}
