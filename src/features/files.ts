// File export and import for screens (AC-5): screens go through features, not the platform wrappers.
import type { DataContext } from '../data/context';
import { exportAll, importAll } from '../data/repos/exportImport';
import { pickJsonFile, saveJsonFile } from '../platform/files';

export async function exportToFile(ctx: DataContext): Promise<void> {
  const file = await exportAll(ctx);
  await saveJsonFile(`gym-tracker-${new Date(ctx.now()).toISOString().slice(0, 10)}.json`, JSON.stringify(file));
}

/** Picks a file and merges it into the data. False if the user picked nothing; throws if the file cannot be read. */
export async function importFromFile(run: <T>(f: (ctx: DataContext) => Promise<T>) => Promise<T>): Promise<boolean> {
  const json = await pickJsonFile();
  if (!json) return false;
  await run((ctx) => importAll(ctx, json));
  return true;
}
