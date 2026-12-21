import { createContext, type DataContext } from '../context';
import { migrate } from '../migrate';
import { openTestDb } from './openTestDb';

/** Migrated in-memory database with a controllable clock. */
export async function testContext(start = Date.UTC(2026, 11, 20, 10)): Promise<DataContext & { advance(ms: number): void }> {
  const { db } = await openTestDb();
  await migrate(db);
  let t = start;
  const ctx = await createContext(db, () => t);
  return Object.assign(ctx, { advance: (ms: number) => { t += ms; } });
}
