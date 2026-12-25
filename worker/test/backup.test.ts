// A copy of the server's database can be restored (docs/ops/server-rescue.md). Everything but the network runs here;
// under `npm run test:d1` the real wrangler commands run too, on local databases.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { countRows, pack, restoreSql, unpack } from '../ops/copy.mjs';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const schema = ['0001_init', '0002_exercise_muscles', '0003_server_state'].map((f) => readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8')).join('\n')
  + '\nCREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);';
const LONG = `${'🏋️ it\'s "heavy"\n'.repeat(12_000)}end`;
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
const row = (id: string, payload: string | null) => `INSERT INTO row VALUES ('u1', 'workout', '${id}', '1', 0, ${payload === null ? 'NULL' : q(payload)}, 'A', 1);`;
const DATA = [row('w1', '{"note":"a; b"}'), row('w2', LONG), row('w3', null), "INSERT INTO user_seq VALUES ('u1', 3);", "INSERT INTO d1_migrations (name, applied_at) VALUES ('0001_init.sql', '2026-12-25');"].join('\n');
const dump = `PRAGMA defer_foreign_keys=TRUE;\n${schema}\n${DATA}`;

const contents = (sql: string) => {
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  const names = db.prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { type: string; name: string }[];
  return names.map(({ type, name }) => [type, name, type === 'table' ? db.prepare(`SELECT rowid, * FROM "${name}" ORDER BY rowid`).all() : null]);
};

describe('a copy of the database', () => {
  it('comes back exactly, in place of what was there, in statements D1 accepts', () => {
    const { value, meta } = pack(dump);
    const sql = restoreSql(unpack(value, meta), ['row', 'user_seq']);
    expect(Math.max(...sql.split(/;\n/).map((s) => Buffer.byteLength(s)))).toBeLessThan(100_000);
    const damaged = `CREATE TABLE row (x); INSERT INTO row VALUES ('wrong'); CREATE TABLE user_seq (y);`;
    expect(contents(`${damaged}\n${sql}`)).toEqual(contents(dump));
  });

  it('is refused when a table is missing or a byte changed', () => {
    expect(() => pack(dump.replaceAll('ai_usage', 'other'))).toThrow(/ai_usage/);
    const { meta } = pack(dump);
    expect(() => unpack(pack(dump.replace('a; b', 'a; c')).value, meta)).toThrow(/differs/);
  });
});

describe.runIf(process.env.D1_ENGINE === 'real')('with wrangler on local databases', () => {
  it('take, damage, restore', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'backup-'));
    const config = join(dir, 'wrangler.toml');
    writeFileSync(config, 'name = "t"\ncompatibility_date = "2026-12-01"\nd1_databases = [{ binding = "DB", database_name = "live", database_id = "live" }]\n');
    vi.stubEnv('LOCAL_D1', join(dir, '.wrangler/state')); vi.stubEnv('WRANGLER_CONFIG', config); vi.stubEnv('KV_NAMESPACE_ID', 'copies');
    const d1 = await import('../ops/d1.mjs');
    const { askPhonesToResend, restoreInto, take } = await import('../ops/backup.mjs');
    d1.execute('live', restoreSql(dump));
    const key = take('live');
    const [copy] = d1.saved('live/');
    expect([copy.name, copy.metadata.rows]).toEqual([key, countRows(dump)]);
    d1.execute('live', "DELETE FROM row; UPDATE user_seq SET seq = 99;");
    restoreInto('live', { meta: copy.metadata, sql: unpack(d1.read(key), copy.metadata) });
    expect(d1.query('live', "SELECT id, length(payload_json) AS n FROM row ORDER BY id")).toEqual([
      { id: 'w1', n: 15 }, { id: 'w2', n: [...LONG].length }, { id: 'w3', n: null }]);
    expect(d1.query('live', 'SELECT seq FROM user_seq')).toEqual([{ seq: 3 }]);
    askPhonesToResend('live', new Date(0)); askPhonesToResend('live', new Date(1));
    expect(d1.query('live', 'SELECT * FROM server_state')).toEqual([{ key: 'restored_at', value: '1970-01-01T00:00:00.001Z' }]);
    vi.unstubAllEnvs();
  }, 180_000);
});
