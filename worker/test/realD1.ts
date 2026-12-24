// A D1 database on Cloudflare's local engine (Miniflare, which wrangler brings along), for `npm run test:d1`.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll } from 'vitest';

const POOL = 200; // empty databases per test file; an unused one costs nothing
const names = Array.from({ length: POOL }, (_, i) => `DB${i}`);
let engine: Miniflare | undefined;
let used = 0;
afterAll(async () => { await engine?.dispose(); engine = undefined; });

/** The statements of all migrations, in the order in which wrangler applies them. */
function migrations(): string[] {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../migrations');
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').replace(/--.*$/gm, '').split(';'))
    .map((sql) => sql.trim()).filter(Boolean);
}

type Counted = D1PreparedStatement & { real: D1PreparedStatement };

export async function realD1(): Promise<D1Database & { queries: number }> {
  engine ??= new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default {}', d1Databases: names }));
  if (used === POOL) throw new Error(`More than ${POOL} databases in one test file: raise POOL in realD1.ts`);
  const db = await engine.getD1Database(names[used++]) as unknown as D1Database;
  await db.batch(migrations().map((sql) => db.prepare(sql)));
  let queries = 0;
  const count = (real: D1PreparedStatement): Counted => ({
    real,
    bind: (...params: unknown[]) => count(real.bind(...params)),
    first: () => { queries++; return real.first(); },
    all: () => { queries++; return real.all(); },
    run: () => { queries++; return real.run(); },
  }) as unknown as Counted;
  return {
    get queries() { return queries; },
    prepare: (sql: string) => count(db.prepare(sql)),
    batch: (stmts: Counted[]) => { queries++; return db.batch(stmts.map((s) => s.real)); },
  } as unknown as D1Database & { queries: number };
}
