// Migration runner: PRAGMA user_version, one transaction per step (architecture §4).
import type { Db } from './db';
import { migrations as allMigrations, type Migration } from './migrations';

export async function getVersion(db: Db): Promise<number> {
  const [row] = await db.all<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Applies pending migrations; returns the versions applied. A failing step rolls back and throws. */
export async function migrate(db: Db, migrations: Migration[] = allMigrations): Promise<number[]> {
  const current = await getVersion(db);
  const applied: number[] = [];
  for (const m of migrations) {
    if (m.version <= current) continue;
    await db.transaction(async (tx) => {
      await m.up(tx);
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    });
    applied.push(m.version);
  }
  return applied;
}
