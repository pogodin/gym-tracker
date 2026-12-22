// v3: put every existing row in the sync outbox. Rows converted from the old app by 002_v2 were never
// recorded there, so signing in did not upload them. Rows the server already has are ignored by it.
import type { Db } from '../db';

/** Parents before children, so another device can apply a half-uploaded history. */
const TABLES = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set', 'workout_version', 'layout_version'];

export async function up(tx: Db): Promise<void> {
  for (const t of TABLES) {
    await tx.exec(`INSERT INTO sync_outbox (entity, row_id, op, payload_json) SELECT '${t}', id, 'upsert', '{}' FROM ${t} ORDER BY rowid`);
  }
  await tx.exec("INSERT INTO sync_outbox (entity, row_id, op, payload_json) SELECT 'setting', key, 'upsert', '{}' FROM setting ORDER BY rowid");
}
