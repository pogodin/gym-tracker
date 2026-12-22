// AC-6 and sign-out: remove every piece of the user's data from this phone.
// On account deletion the server copy is deleted by the Worker; on sign-out it stays in the account.
import type { DataContext } from '../context';

/** Children before parents so foreign keys hold. The device id stays; the sync cursor resets. */
const USER_TABLES = ['workout_version', 'workout_set', 'workout_exercise', 'workout', 'template_version', 'template',
  'exercise', 'setting', 'layout_version', 'sync_outbox', 'exercise_muscles'];

/** Local changes not yet accepted by the server (rows waiting in the outbox). */
export async function pendingChanges(ctx: DataContext): Promise<number> {
  const [row] = await ctx.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox');
  return row?.n ?? 0;
}

export async function wipeLocalData(ctx: DataContext): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    for (const t of USER_TABLES) await tx.run(`DELETE FROM ${t}`);
    await tx.run("DELETE FROM sync_state WHERE key <> 'device_id'");
    // Backups of the pre-v2 data (migration 002) are user data too.
    const legacy = await tx.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'legacy_v1_%'");
    for (const { name } of legacy) await tx.run(`DROP TABLE ${name}`);
  });
}
