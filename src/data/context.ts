// Everything a repository needs: the database, this device's id and clocks.
import type { Db } from './db';
import { Hlc } from './ids';

export interface DataContext {
  db: Db;
  deviceId: string;
  hlc: Hlc;
  now: () => number;
}

export async function createContext(db: Db, now: () => number = Date.now): Promise<DataContext> {
  const [row] = await db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'device_id'");
  if (!row) throw new Error('database not migrated: no device_id');
  return { db, deviceId: row.value, hlc: new Hlc(row.value, now), now };
}

export type SyncedEntity = 'exercise' | 'template' | 'template_version' | 'workout' | 'workout_exercise'
  | 'workout_set' | 'workout_version' | 'setting' | 'layout_version';

/**
 * Every local write to a synced row also lands in the outbox (architecture §5).
 * 'restore' = an import brought back a version, which has to win over an earlier "delete forever".
 */
export async function recordChange(tx: Db, entity: SyncedEntity, id: string, op: 'upsert' | 'delete' | 'restore' = 'upsert') {
  await tx.run('INSERT INTO sync_outbox (entity, row_id, op, payload_json) VALUES (?, ?, ?, ?)', [entity, id, op, '{}']);
}
