// Migration runner: PRAGMA user_version, one transaction per step (architecture §4).
import type { Db } from './db';
import { migrations as allMigrations, type Migration } from './migrations';

export async function getVersion(db: Db): Promise<number> {
  const [row] = await db.all<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** The database was written by a newer app. Writing to it with old rules could damage it, so the app stops. */
export class NewerDatabaseError extends Error {
  constructor() {
    super('Your data was saved by a newer version of this app. Please update the app to open it. Nothing was changed.');
  }
}

/** Applies pending migrations; returns the versions applied. A failing step rolls back and throws. */
export async function migrate(db: Db, migrations: Migration[] = allMigrations): Promise<number[]> {
  const current = await getVersion(db);
  if (current > Math.max(0, ...migrations.map((m) => m.version))) throw new NewerDatabaseError();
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
