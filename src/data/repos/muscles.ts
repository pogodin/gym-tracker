// TP-8: muscles of exercises outside the catalogue. The server finds them; the phone keeps the answers.
import type { DataContext } from '../context';
import { exerciseNameKey, findInCatalog, MUSCLES, type Muscle } from '../../domain/exerciseCatalog';
import type { MuscleLookup } from '../../domain/muscleRest';

export interface ServerMuscles { name: string; status: 'done' | 'unclear' | 'pending'; primary: string[]; secondary: string[] }

/** The server's limits per request. */
const MAX_NAMES = 20;
const MAX_NAME_CHARS = 60;
/** The server may learn an unclear name later, so it is asked again after this long. */
const ASK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000;

/** The user's exercise names whose muscles are not known yet, at most one request's worth. */
export async function namesWithoutMuscles(ctx: DataContext): Promise<string[]> {
  const rows = await ctx.db.all<{ name: string }>('SELECT name FROM exercise WHERE deleted_at IS NULL ORDER BY id DESC');
  const answered = new Set((await ctx.db.all<{ name_key: string }>(
    "SELECT name_key FROM exercise_muscles WHERE status = 'done' OR fetched_at > ?", [ctx.now() - ASK_AGAIN_MS])).map((r) => r.name_key));
  const names = new Map<string, string>();
  for (const { name } of rows) {
    const key = exerciseNameKey(name);
    if (key && name.length <= MAX_NAME_CHARS && !findInCatalog(name) && !answered.has(key)) names.set(key, name);
  }
  return [...names.values()].slice(0, MAX_NAMES);
}

/** Keeps the final answers; returns how many. Muscles this app version does not know are dropped. */
export async function saveMuscles(ctx: DataContext, answers: ServerMuscles[]): Promise<number> {
  const known = (list: string[]) => list.filter((m): m is Muscle => (MUSCLES as readonly string[]).includes(m));
  const final = answers.filter((a) => a.status !== 'pending');
  await ctx.db.transaction(async (tx) => {
    for (const a of final) {
      await tx.run(
        `INSERT INTO exercise_muscles (name_key, status, primary_json, secondary_json, fetched_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(name_key) DO UPDATE SET status = excluded.status, primary_json = excluded.primary_json,
           secondary_json = excluded.secondary_json, fetched_at = excluded.fetched_at`,
        [exerciseNameKey(a.name), a.status, JSON.stringify(known(a.primary)), JSON.stringify(known(a.secondary)), ctx.now()]);
    }
  });
  return final.length;
}

/** Muscles by exercise name: the catalogue first, then the server's answers. */
export async function muscleLookup(ctx: DataContext): Promise<MuscleLookup> {
  const rows = await ctx.db.all<{ name_key: string; primary_json: string; secondary_json: string }>(
    "SELECT name_key, primary_json, secondary_json FROM exercise_muscles WHERE status = 'done'");
  const saved = new Map(rows.map((r) => [r.name_key, { primary: JSON.parse(r.primary_json) as Muscle[], secondary: JSON.parse(r.secondary_json) as Muscle[] }]));
  return (name) => findInCatalog(name) ?? saved.get(exerciseNameKey(name));
}
