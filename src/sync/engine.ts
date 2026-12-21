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
/** Append-only tables numbered per scope; a number taken by another device's offline version is bumped. */
const VERSION_SCOPE: Partial<Record<SyncedEntity, string | null>> = { template_version: 'template_id', workout_version: 'workout_id', layout_version: null };
const BATCH = 500;

const keyOf = (e: SyncedEntity) => KEY[e] ?? 'id';

async function getCursor(ctx: DataContext): Promise<number> {
  const [row] = await ctx.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'cursor'");
  return row ? Number(row.value) : 0;
}

/** One push + pull round. Returns how many local and remote changes moved. */
export async function syncOnce(ctx: DataContext, send: Transport): Promise<{ pushed: number; pulled: number }> {
  const outbox = await ctx.db.all<{ seq: number; entity: SyncedEntity; row_id: string }>(
    'SELECT seq, entity, row_id FROM sync_outbox ORDER BY seq LIMIT ?', [BATCH]);
  const seen = new Set<string>();
  const changes: Change[] = [];
  for (const o of outbox) {
    const k = `${o.entity}:${o.row_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const [row] = await ctx.db.all<Record<string, unknown>>(`SELECT * FROM ${o.entity} WHERE ${keyOf(o.entity)} = ?`, [o.row_id]);
    const updatedAt = row ? String(row.updated_at ?? `${String(row.created_at).padStart(13, '0')}-000000-${ctx.deviceId}`) : ctx.hlc.now();
    changes.push({ entity: o.entity, id: o.row_id, updatedAt, deleted: !row, row: row ?? null });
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

  await ctx.db.transaction(async (tx) => {
    await tx.exec('PRAGMA defer_foreign_keys = ON');
    const sorted = [...pulled].sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));
    for (const c of sorted) await applyChange(ctx, tx, c);
    if (outbox.length) await tx.run('DELETE FROM sync_outbox WHERE seq <= ?', [outbox[outbox.length - 1].seq]);
    await tx.run("INSERT INTO sync_state (key, value) VALUES ('cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [String(cursor)]);
  });
  return { pushed: changes.length, pulled: pulled.length };
}

/**
 * Two devices created "Squat" offline with different ids: keep the remote id, point local
 * references at it and queue those rows for sync, then drop the local duplicate.
 */
async function mergeSameNamedExercise(tx: DataContext['db'], remoteId: string, name: string) {
  const [dup] = await tx.all<{ id: string }>('SELECT id FROM exercise WHERE name = ? AND id != ? AND deleted_at IS NULL', [name, remoteId]);
  if (!dup) return;
  const wes = await tx.all<{ id: string }>('SELECT id FROM workout_exercise WHERE exercise_id = ?', [dup.id]);
  await tx.run('UPDATE workout_exercise SET exercise_id = ? WHERE exercise_id = ?', [remoteId, dup.id]);
  for (const we of wes) await recordChange(tx, 'workout_exercise', we.id);
  const versions = await tx.all<{ id: string; exercises_json: string }>('SELECT id, exercises_json FROM template_version WHERE exercises_json LIKE ?', [`%${dup.id}%`]);
  for (const v of versions) {
    await tx.run('UPDATE template_version SET exercises_json = ? WHERE id = ?', [v.exercises_json.split(dup.id).join(remoteId), v.id]);
  }
  await tx.run('DELETE FROM exercise WHERE id = ?', [dup.id]);
  await recordChange(tx, 'exercise', dup.id, 'delete');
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
  if (c.entity in VERSION_SCOPE && !local) {
    const scope = VERSION_SCOPE[c.entity];
    const [{ taken }] = await tx.all<{ taken: number }>(
      `SELECT COUNT(*) AS taken FROM ${c.entity} WHERE version_no = ?${scope ? ` AND ${scope} = ?` : ''}`,
      scope ? [row.version_no as number, row[scope] as string] : [row.version_no as number]);
    if (taken) {
      const [{ max }] = await tx.all<{ max: number }>(
        `SELECT MAX(version_no) AS max FROM ${c.entity}${scope ? ` WHERE ${scope} = ?` : ''}`, scope ? [row[scope] as string] : []);
      row.version_no = max + 1;
    }
  }
  if (c.entity === 'exercise') await mergeSameNamedExercise(tx, c.id, String(row.name));
  const cols = columns.filter((col) => col in row);
  await tx.run(`INSERT OR REPLACE INTO ${c.entity} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    cols.map((col) => row[col] as SqlValue));
}
