// Sync engine (architecture §5): push the outbox, pull other devices' rows, apply them in one transaction.
import { recordChange, type DataContext, type SyncedEntity } from '../data/context';
import type { SqlValue } from '../data/db';
import { renumberVersions, VERSION_SCOPE } from '../data/versions';

export interface Change { entity: SyncedEntity; id: string; updatedAt: string; deleted: boolean; row: Record<string, unknown> | null; /** Written by an import: may bring back a deleted row. */ restore?: boolean }
export interface SyncResponse { accepted: string[]; cursor: number; changes: Change[]; more: boolean; /** When the server's data last went back to an earlier moment; '' = never. An older server does not say. */ restoredAt?: string }
export type Transport = (body: { deviceId: string; cursor: number; changes: Change[]; full?: boolean }) => Promise<SyncResponse>;

/** Parents before children, so foreign keys hold when a fresh device pulls everything. */
const ORDER: SyncedEntity[] = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'];
const KEY: Partial<Record<SyncedEntity, string>> = { setting: 'key' };
const HAS_UPDATED_AT = new Set<SyncedEntity>(['exercise', 'template', 'workout', 'workout_exercise', 'workout_set', 'setting']);
const BATCH = 500;
/** A push also stops at about this size, so a long history never makes one oversized request. */
const BATCH_CHARS = 2_000_000;

const keyOf = (e: SyncedEntity) => KEY[e] ?? 'id';

async function getCursor(ctx: DataContext): Promise<number> {
  const [row] = await ctx.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'cursor'");
  return row ? Number(row.value) : 0;
}

/** Columns of every synced table, as this app version knows them. */
async function readSchema(ctx: DataContext): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const e of ORDER) out[e] = (await ctx.db.all<{ name: string }>(`PRAGMA table_info(${e})`)).map((r) => r.name);
  return out;
}

/**
 * After an update the app may know fields and tables it skipped before, and its cursor is already past them.
 * So when the synced schema changed since the last sync, read everything once more. This runs before the push:
 * a row waiting in the outbox has the new field empty, and pushing it first would erase the server's value.
 */
async function catchUpAfterUpdate(ctx: DataContext, send: Transport): Promise<void> {
  const schema = await readSchema(ctx);
  const text = JSON.stringify(schema);
  const [saved] = await ctx.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'schema'");
  if (saved?.value === text) return;
  if (saved) {
    const before = JSON.parse(saved.value) as Record<string, string[]>;
    const added: Record<string, string[]> = {};
    for (const e of ORDER) added[e] = schema[e].filter((c) => !(before[e] ?? []).includes(c));
    if (Object.values(added).some((c) => c.length)) await pull(ctx, send, 0, [], added);
  }
  await ctx.db.run("INSERT INTO sync_state (key, value) VALUES ('schema', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [text]);
}

/**
 * The server's data went back to an earlier moment (a restored copy), so it lacks what this phone sent since, and the
 * outbox no longer knows about it. Queue every row again and read from the beginning; rows the server still has are
 * ignored there. Returns whether that was needed.
 */
async function resendAfterRestore(ctx: DataContext, restoredAt: string | undefined): Promise<boolean> {
  if (restoredAt === undefined) return false;
  const [saved] = await ctx.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'restored_at'");
  if ((saved?.value ?? '') === restoredAt) return false;
  await ctx.db.transaction(async (tx) => {
    for (const e of ORDER) await tx.exec(`INSERT INTO sync_outbox (entity, row_id, op, payload_json) SELECT '${e}', ${keyOf(e)}, 'upsert', '{}' FROM ${e} ORDER BY rowid`);
    await tx.run("DELETE FROM sync_state WHERE key = 'cursor'");
    await tx.run("INSERT INTO sync_state (key, value) VALUES ('restored_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [restoredAt]);
  });
  return true;
}

/** One push + pull round. Returns how many local and remote changes moved, and whether more local changes wait. */
export async function syncOnce(ctx: DataContext, send: Transport): Promise<{ pushed: number; pulled: number; more: boolean }> {
  await catchUpAfterUpdate(ctx, send);
  const outbox = await ctx.db.all<{ seq: number; entity: SyncedEntity; row_id: string; op: string }>(
    'SELECT seq, entity, row_id, op FROM sync_outbox ORDER BY seq LIMIT ?', [BATCH]);
  const seen = new Set<string>();
  const restored = new Set(outbox.filter((o) => o.op === 'restore').map((o) => `${o.entity}:${o.row_id}`));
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
    // A version carries its creation date; one that an import brought back is stamped now, so it beats its deletion.
    const updatedAt = row && !restored.has(k) ? String(row.updated_at ?? `${String(row.created_at).padStart(13, '0')}-000000-${ctx.deviceId}`) : ctx.hlc.now();
    const change = { entity: o.entity, id: o.row_id, updatedAt, deleted: !row, row: row ?? null, ...(row && restored.has(k) ? { restore: true } : {}) };
    changes.push(change);
    size += JSON.stringify(change).length;
  }

  const more = outbox.length === BATCH || lastSeq < (outbox[outbox.length - 1]?.seq ?? 0);
  let restoredAt: string | undefined;
  const pulled = await pull(ctx, async (body) => {
    const res = await send(body);
    restoredAt = res.restoredAt;
    return res;
  }, await getCursor(ctx), changes, undefined, lastSeq);
  const again = await resendAfterRestore(ctx, restoredAt);
  return { pushed: changes.length, pulled, more: more || again };
}

/**
 * Sends `changes`, reads everything after `cursor` and applies it in one transaction.
 * A pull from the beginning asks for this device's own rows too: after a sign-out the phone is empty but keeps its id.
 * `added` = columns this app version has just learned (see catchUpAfterUpdate).
 */
async function pull(ctx: DataContext, send: Transport, cursor: number, changes: Change[], added?: Record<string, string[]>, lastSeq = 0): Promise<number> {
  const full = cursor === 0;
  const pulled: Change[] = [];
  let first = true;
  for (;;) {
    const res = await send({ deviceId: ctx.deviceId, cursor, changes: first ? changes : [], ...(full ? { full: true } : {}) });
    first = false;
    // A newer app may sync tables this one does not have. Skip them; catchUpAfterUpdate reads them after an update.
    pulled.push(...res.changes.filter((c) => ORDER.includes(c.entity)));
    cursor = res.cursor;
    if (!res.more) break;
  }

  await ctx.db.transaction(async (tx) => {
    await tx.exec('PRAGMA defer_foreign_keys = ON');
    const sorted = [...pulled].sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));
    const deleted = new Set(pulled.filter((c) => c.deleted).map((c) => `${c.entity}:${c.id}`));
    const shrunk: { entity: SyncedEntity; scope: string | null }[] = []; // scopes that lose a version
    for (const c of sorted) {
      const column = VERSION_SCOPE[c.entity];
      if (c.deleted && column !== undefined) {
        const [gone] = await tx.all<Record<string, unknown>>(`SELECT * FROM ${c.entity} WHERE id = ?`, [c.id]);
        if (gone) shrunk.push({ entity: c.entity, scope: column ? String(gone[column]) : null });
      }
      await applyChange(ctx, tx, c, deleted, added?.[c.entity], lastSeq);
    }
    if (pulled.some((c) => c.entity === 'exercise' || c.entity === 'workout_exercise' || c.entity === 'template_version')) await repointMergedExercises(ctx, tx);
    // Version numbers are local display order. Renumber every scope that gained or lost a version on
    // either side, so both devices end with the same numbers whatever order they synced in.
    const scopes = new Map(shrunk.map((s) => [`${s.entity}:${s.scope}`, s]));
    for (const c of [...changes, ...pulled]) {
      if (!(c.entity in VERSION_SCOPE) || !c.row) continue;
      const column = VERSION_SCOPE[c.entity] ?? null;
      const scope = column ? String(c.row[column]) : null;
      scopes.set(`${c.entity}:${scope}`, { entity: c.entity, scope });
    }
    for (const { entity, scope } of scopes.values()) await renumberVersions(tx, entity, scope);
    if (lastSeq) await tx.run('DELETE FROM sync_outbox WHERE seq <= ?', [lastSeq]);
    if (pulled.length) await dropOrphans(tx);
    await tx.run("INSERT INTO sync_state (key, value) VALUES ('cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [String(cursor)]);
  });
  return pulled.length;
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

/** Child table → its parent and the column that names it, outermost first. */
const PARENT = [['template_version', 'template', 'template_id'], ['workout_version', 'workout', 'workout_id'],
  ['workout_exercise', 'workout', 'workout_id'], ['workout_set', 'workout_exercise', 'workout_exercise_id']] as const;

/**
 * One phone deleted something for good while another, not synced yet, added to it or edited a part of it: that part
 * reaches the server without its parent. It goes the way of its parent, here and, through the outbox, everywhere.
 * Without this the foreign keys refuse the whole pull, now and on every later sync.
 */
async function dropOrphans(tx: DataContext['db']) {
  for (const [child, parent, column] of PARENT) {
    const orphans = await tx.all<{ id: string }>(`SELECT id FROM ${child} WHERE ${column} NOT IN (SELECT id FROM ${parent})`);
    for (const { id } of orphans) {
      await tx.run(`DELETE FROM ${child} WHERE id = ?`, [id]);
      await recordChange(tx, child, id, 'delete');
    }
  }
}

/**
 * Deletes the parts of a row that another phone deleted for good. That phone deleted every part it knew (`deleted`);
 * one that it did not know was added here, so the server must hear from this phone that it is gone. If it stayed
 * there and an import brought its parent back, every phone but this one would show it.
 */
async function dropParts(tx: DataContext['db'], entity: SyncedEntity, id: string, deleted: Set<string>) {
  for (const [child, parent, column] of PARENT) {
    if (parent !== entity) continue;
    for (const part of await tx.all<{ id: string }>(`SELECT id FROM ${child} WHERE ${column} = ?`, [id])) {
      await dropParts(tx, child, part.id, deleted);
      await tx.run(`DELETE FROM ${child} WHERE id = ?`, [part.id]);
      if (!deleted.has(`${child}:${part.id}`)) await recordChange(tx, child, part.id, 'delete');
    }
  }
}

async function applyChange(ctx: DataContext, tx: DataContext['db'], c: Change, deleted: Set<string>, added: string[] = [], lastSeq = 0) {
  ctx.hlc.observe(c.updatedAt);
  const key = keyOf(c.entity);
  const [local] = await tx.all<Record<string, unknown>>(`SELECT * FROM ${c.entity} WHERE ${key} = ?`, [c.id]);
  // The local row stays when it is newer or append-only, but a column it has only just got takes the server's value.
  if (local && c.row) {
    for (const col of added) {
      if (local[col] == null && c.row[col] != null) await tx.run(`UPDATE ${c.entity} SET ${col} = ? WHERE ${key} = ?`, [c.row[col] as SqlValue, c.id]);
    }
  }
  if (c.deleted) {
    // Deleted for good on another phone: that wins over a later edit here. Only an import of this phone that the
    // server has not taken yet keeps the row.
    const waiting = await tx.all<{ seq: number }>("SELECT seq FROM sync_outbox WHERE entity = ? AND row_id = ? AND op = 'restore' ORDER BY seq DESC", [c.entity, c.id]);
    if (waiting.length) {
      // It was in this very push and the row is still deleted: this phone's clock is behind the one that deleted it.
      // Send it again; the clock has now moved past the deletion.
      if (waiting[0].seq <= lastSeq) await recordChange(tx, c.entity, c.id, 'restore');
      return;
    }
    if (c.entity === 'template') await tx.run('UPDATE template SET current_version_id = NULL WHERE id = ?', [c.id]);
    await dropParts(tx, c.entity, c.id, deleted);
    await tx.run(`DELETE FROM ${c.entity} WHERE ${key} = ?`, [c.id]);
    return;
  }
  if (HAS_UPDATED_AT.has(c.entity) && local && String(local.updated_at) < c.updatedAt) return; // remote is older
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
