// POST /sync: push local changes, pull other devices' changes (data-model.md "Sync protocol").
import { z } from 'zod';

export const SYNCED = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'] as const;
const APPEND_ONLY = new Set(['template_version', 'workout_version', 'layout_version']);

export const syncRequest = z.object({
  deviceId: z.string().min(1).max(64),
  cursor: z.number().int().min(0),
  changes: z.array(z.object({
    entity: z.enum(SYNCED),
    id: z.string().min(1).max(128),
    updatedAt: z.string().min(1).max(80),
    deleted: z.boolean(),
    row: z.record(z.string(), z.unknown()).nullable(),
  })).max(500),
});
export type SyncRequest = z.infer<typeof syncRequest>;

export interface PulledChange { entity: string; id: string; updatedAt: string; deleted: boolean; row: Record<string, unknown> | null }

const PAGE = 500;

export async function sync(db: D1Database, uid: string, req: SyncRequest) {
  const accepted: string[] = [];
  for (const c of req.changes) {
    const existing = await db.prepare('SELECT updated_at FROM row WHERE user_id = ? AND entity = ? AND id = ?')
      .bind(uid, c.entity, c.id).first<{ updated_at: string }>();
    // Last writer wins per row by HLC; append-only versions never change once stored.
    const wins = !existing || (!APPEND_ONLY.has(c.entity) || c.deleted) && c.updatedAt > existing.updated_at;
    if (wins) {
      const seq = await nextSeq(db, uid);
      await db.prepare(
        `INSERT INTO row (user_id, entity, id, updated_at, deleted, payload_json, device_id, server_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, entity, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted,
           payload_json = excluded.payload_json, device_id = excluded.device_id, server_seq = excluded.server_seq`)
        .bind(uid, c.entity, c.id, c.updatedAt, c.deleted ? 1 : 0, c.deleted ? null : JSON.stringify(c.row), req.deviceId, seq).run();
    }
    accepted.push(`${c.entity}:${c.id}`);
  }
  const { results } = await db.prepare(
    `SELECT entity, id, updated_at, deleted, payload_json, server_seq FROM row
     WHERE user_id = ? AND server_seq > ? AND device_id != ? ORDER BY server_seq LIMIT ?`)
    .bind(uid, req.cursor, req.deviceId, PAGE).all<{ entity: string; id: string; updated_at: string; deleted: number; payload_json: string | null; server_seq: number }>();
  const top = await db.prepare('SELECT seq FROM user_seq WHERE user_id = ?').bind(uid).first<{ seq: number }>();
  const changes: PulledChange[] = results.map((r) => ({
    entity: r.entity, id: r.id, updatedAt: r.updated_at, deleted: !!r.deleted, row: r.payload_json ? JSON.parse(r.payload_json) : null,
  }));
  const more = results.length === PAGE;
  const cursor = more ? results[results.length - 1].server_seq : top?.seq ?? req.cursor;
  return { accepted, cursor, changes, more };
}

async function nextSeq(db: D1Database, uid: string): Promise<number> {
  const row = await db.prepare(
    'INSERT INTO user_seq (user_id, seq) VALUES (?, 1) ON CONFLICT (user_id) DO UPDATE SET seq = seq + 1 RETURNING seq')
    .bind(uid).first<{ seq: number }>();
  return row!.seq;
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
