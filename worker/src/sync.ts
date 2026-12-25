// POST /sync: push local changes, pull other devices' changes (data-model.md "Sync protocol").
import { z } from 'zod';

export const SYNCED = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'] as const;
const APPEND_ONLY = ['template_version', 'workout_version', 'layout_version'];

export const syncRequest = z.object({
  deviceId: z.string().min(1).max(64),
  cursor: z.number().int().min(0),
  /** Also return rows this device wrote last. Sent when reading from the beginning: after a sign-out or an app update. */
  full: z.boolean().optional(),
  changes: z.array(z.object({
    entity: z.enum(SYNCED),
    id: z.string().min(1).max(128),
    updatedAt: z.string().min(1).max(80),
    deleted: z.boolean(),
    row: z.record(z.string(), z.unknown()).nullable(),
    /** Written by an import: the only write that brings back a deleted row. */
    restore: z.boolean().optional(),
  })).max(500),
});
export type SyncRequest = z.infer<typeof syncRequest>;

export interface PulledChange { entity: string; id: string; updatedAt: string; deleted: boolean; row: Record<string, unknown> | null }

/**
 * The incoming row plus every stored field it does not mention. An older app sends only the fields it knows,
 * so without this its edit would erase what a newer app wrote. A field the app does send, null included, wins.
 */
const MERGED_PAYLOAD = `(SELECT json_group_object(key, json(value)) FROM (
    SELECT i.key AS key, excluded.payload_json -> i.fullkey AS value FROM json_each(excluded.payload_json) AS i
    UNION ALL
    SELECT o.key, row.payload_json -> o.fullkey FROM json_each(row.payload_json) AS o
    WHERE o.key NOT IN (SELECT key FROM json_each(excluded.payload_json))))`;

const PAGE = 500;
/** Largest /sync body. A full batch of 500 rows is normally well under 1 MB. */
export const MAX_SYNC_BYTES = 8 * 1024 * 1024;
/** D1 refuses a string or a row over 2 MB, so one row stays under that and a push is cut into chunks. */
export const MAX_ROW_CHARS = 900_000;

/**
 * One sync round in a single D1 batch, which is one query against the per-request limit (50 on the free
 * plan) however many rows are pushed. The batch is also one transaction: sequence numbers are handed out,
 * rows stored and the cursor read together, so a device that syncs at the same moment can never be
 * given a cursor that is ahead of a row it has not seen.
 */
export async function sync(db: D1Database, uid: string, req: SyncRequest) {
  const n = req.changes.length;
  const statements: D1PreparedStatement[] = [];
  if (n) {
    // Reserve n numbers. A change that loses to a newer row leaves a gap, which is harmless.
    statements.push(db.prepare(
      'INSERT INTO user_seq (user_id, seq) VALUES (?1, ?2) ON CONFLICT (user_id) DO UPDATE SET seq = seq + excluded.seq').bind(uid, n));
    for (const { start, json } of chunks(req.changes)) {
      // A deletion is final, whatever the times say (the clocks of two phones differ): it always applies, and an edit of a
      // deleted row is refused unless an import wrote it. Otherwise the last writer wins per row by HLC; append-only versions
      // never change once stored, but a deleted one can come back (an import).
      statements.push(db.prepare(
        `INSERT INTO row (user_id, entity, id, updated_at, deleted, payload_json, device_id, server_seq)
         SELECT ?1, json_extract(c.value, '$.entity'), json_extract(c.value, '$.id'), json_extract(c.value, '$.updatedAt'),
                json_extract(c.value, '$.deleted'), json_extract(c.value, '$.payload'), ?2,
                (SELECT seq FROM user_seq WHERE user_id = ?1) - ?3 + c.key + 1
         FROM json_each(?4) AS c
         WHERE json_extract(c.value, '$.deleted') OR json_extract(c.value, '$.restore') OR NOT EXISTS (SELECT 1 FROM row AS gone
           WHERE gone.user_id = ?1 AND gone.entity = json_extract(c.value, '$.entity') AND gone.id = json_extract(c.value, '$.id') AND gone.deleted = 1)
         ON CONFLICT (user_id, entity, id) DO UPDATE SET updated_at = MAX(excluded.updated_at, row.updated_at), deleted = excluded.deleted,
           payload_json = CASE WHEN excluded.payload_json IS NULL THEN NULL ELSE ${MERGED_PAYLOAD} END, device_id = excluded.device_id, server_seq = excluded.server_seq
         WHERE excluded.deleted = 1 OR excluded.updated_at > row.updated_at AND (row.deleted = 1 OR excluded.entity NOT IN (${APPEND_ONLY.map((e) => `'${e}'`).join(', ')}))`)
        .bind(uid, req.deviceId, n - start, json));
    }
  }
  statements.push(
    db.prepare(
      `SELECT entity, id, updated_at, deleted, payload_json, server_seq FROM row
       WHERE user_id = ?1 AND server_seq > ?2 AND (device_id != ?3 OR ?5) ORDER BY server_seq LIMIT ?4`).bind(uid, req.cursor, req.deviceId, PAGE, req.full ? 1 : 0),
    db.prepare('SELECT seq FROM user_seq WHERE user_id = ?1').bind(uid),
    db.prepare("SELECT value FROM server_state WHERE key = 'restored_at'"));

  const out = await db.batch(statements);
  const results = out[out.length - 3].results as { entity: string; id: string; updated_at: string; deleted: number; payload_json: string | null; server_seq: number }[];
  const top = (out[out.length - 2].results as { seq: number }[])[0];
  const restored = (out[out.length - 1].results as { value: string }[])[0];
  const changes: PulledChange[] = results.map((r) => ({
    entity: r.entity, id: r.id, updatedAt: r.updated_at, deleted: !!r.deleted, row: r.payload_json ? JSON.parse(r.payload_json) : null,
  }));
  const more = results.length === PAGE;
  const cursor = more ? results[results.length - 1].server_seq : top?.seq ?? req.cursor;
  return { accepted: req.changes.map((c) => `${c.entity}:${c.id}`), cursor, changes, more, restoredAt: restored?.value ?? '' };
}

/** The pushed rows as JSON arrays, each small enough to bind as one D1 string. `start` = index of its first row. */
function* chunks(changes: SyncRequest['changes']): Generator<{ start: number; json: string }> {
  let start = 0;
  let size = 0;
  let items: string[] = [];
  for (const [i, c] of changes.entries()) {
    const item = JSON.stringify({ entity: c.entity, id: c.id, updatedAt: c.updatedAt, deleted: c.deleted ? 1 : 0, restore: c.restore ? 1 : 0, payload: c.deleted ? null : JSON.stringify(c.row) });
    if (items.length && size + item.length > MAX_ROW_CHARS) {
      yield { start, json: `[${items.join(',')}]` };
      start = i;
      size = 0;
      items = [];
    }
    items.push(item);
    size += item.length;
  }
  if (items.length) yield { start, json: `[${items.join(',')}]` };
}

/** AC-6: delete every row of the user. */
export async function deleteAccountData(db: D1Database, uid: string) {
  await db.batch([
    db.prepare('DELETE FROM row WHERE user_id = ?').bind(uid),
    db.prepare('DELETE FROM user_seq WHERE user_id = ?').bind(uid),
    db.prepare('DELETE FROM ai_usage WHERE user_id = ?').bind(uid),
    db.prepare('DELETE FROM ai_request WHERE user_id = ?').bind(uid),
  ]);
}
