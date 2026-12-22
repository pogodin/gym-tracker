// Version numbers of the append-only tables, shared by sync and import.
import type { DataContext, SyncedEntity } from './context';

/** Append-only tables numbered per scope (column, or null for one global scope); see renumberVersions. */
export const VERSION_SCOPE: Partial<Record<SyncedEntity, string | null>> = { template_version: 'template_id', workout_version: 'workout_id', layout_version: null };

/**
 * Numbers the versions of one scope 1..n by creation time (id breaks ties). Two devices that
 * hold the same versions therefore show the same numbers, and the newest is always the highest.
 */
export async function renumberVersions(tx: DataContext['db'], entity: SyncedEntity, scope: string | null) {
  const column = VERSION_SCOPE[entity];
  const rows = await tx.all<{ id: string; version_no: number }>(
    `SELECT id, version_no FROM ${entity}${column ? ` WHERE ${column} = ?` : ''} ORDER BY created_at, id`, column ? [scope] : []);
  if (rows.every((r, i) => r.version_no === i + 1)) return;
  // Two passes, so the UNIQUE (scope, version_no) constraint never sees a duplicate.
  const floor = Math.min(0, ...rows.map((r) => r.version_no)) - 1;
  for (const [i, r] of rows.entries()) await tx.run(`UPDATE ${entity} SET version_no = ? WHERE id = ?`, [floor - i, r.id]);
  for (const [i, r] of rows.entries()) await tx.run(`UPDATE ${entity} SET version_no = ? WHERE id = ?`, [i + 1, r.id]);
}
