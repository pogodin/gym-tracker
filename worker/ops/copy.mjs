// What a copy of the server's database is: made from `wrangler d1 export`, turned back into SQL that D1 accepts.
// No network and no keys here, so tests run all of it.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { gunzipSync, gzipSync } from 'node:zlib';

// Loaded this way because Vite does not know the module yet.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

/** Tables without which a copy is not a copy of our database. */
const REQUIRED = ['row', 'user_seq', 'ai_usage', 'ai_request', 'exercise_muscles', 'd1_migrations'];
/** One KV value holds at most 25 MiB. Stop earlier, with a clear message. */
export const MAX_BYTES = 24 * 1024 * 1024;
/** D1 refuses a statement over 100,000 bytes; one synced row may hold 900,000 characters. */
const MAX_LITERAL = 20_000;

const name = (n) => `"${n.replaceAll('"', '""')}"`;
const text = (v) => `'${v.replaceAll("'", "''")}'`;

/** The dump loaded into a database in memory. A damaged dump fails here. */
function load(sql) {
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  const [{ integrity_check: ok }] = db.prepare('PRAGMA integrity_check').all();
  if (ok !== 'ok') throw new Error(`the copy is damaged: ${ok}`);
  return db;
}

const tables = (db) => db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid").all();

/** Rows per table. */
export function countRows(sql) {
  const db = load(sql);
  return Object.fromEntries(tables(db).map((t) => [t.name, db.prepare(`SELECT COUNT(*) AS n FROM ${name(t.name)}`).get().n]));
}

/** Dump → what is stored: compressed text, its fingerprint and the rows it holds. */
export function pack(sql) {
  const rows = countRows(sql);
  const missing = REQUIRED.filter((t) => !(t in rows));
  if (missing.length) throw new Error(`the export lacks the tables ${missing.join(', ')}`);
  const value = gzipSync(sql).toString('base64');
  if (value.length > MAX_BYTES) throw new Error(`the copy is ${value.length} bytes; one KV value holds ${MAX_BYTES}. Split it or move the copies to R2`);
  return { value, meta: { rows, sha256: createHash('sha256').update(sql).digest('hex') } };
}

/** Stored value → dump. Fails when it is not byte for byte what was packed. */
export function unpack(value, meta) {
  const sql = gunzipSync(Buffer.from(value.trim(), 'base64')).toString('utf8');
  if (createHash('sha256').update(sql).digest('hex') !== meta.sha256) throw new Error('the stored copy differs from what was saved');
  return sql;
}

/** Splits a text without cutting a character made of two halves. */
function* pieces(v) {
  for (let i = 0; i < v.length;) {
    let end = Math.min(i + MAX_LITERAL, v.length);
    if (end < v.length && v.charCodeAt(end - 1) >= 0xd800 && v.charCodeAt(end - 1) <= 0xdbff) end--;
    yield v.slice(i, end);
    i = end;
  }
}

/**
 * Dump → SQL that brings a D1 database to exactly this content. The dump itself will not do: it has no DROP, and a
 * long row is a statement longer than D1 takes. So a long text goes in piece by piece.
 * `present` = the tables the target has now; they are dropped.
 */
export function restoreSql(sql, present = []) {
  const db = load(sql);
  const out = ['PRAGMA defer_foreign_keys = true;', ...present.map((t) => `DROP TABLE IF EXISTS ${name(t)};`)];
  for (const t of tables(db)) {
    out.push(`${t.sql};`);
    for (const { __rowid: rowid, ...row } of db.prepare(`SELECT rowid AS __rowid, * FROM ${name(t.name)} ORDER BY rowid`).iterate()) {
      const later = [];
      const values = Object.entries(row).map(([column, v]) => {
        if (v === null) return 'NULL';
        if (typeof v !== 'string') return String(v);
        if (v.length <= MAX_LITERAL) return text(v);
        const [first, ...rest] = pieces(v);
        for (const p of rest) later.push(`UPDATE ${name(t.name)} SET ${name(column)} = ${name(column)} || ${text(p)} WHERE rowid = ${rowid};`);
        return text(first);
      });
      out.push(`INSERT INTO ${name(t.name)} (rowid, ${Object.keys(row).map(name).join(', ')}) VALUES (${[rowid, ...values].join(', ')});`, ...later);
    }
  }
  for (const i of db.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger', 'view') AND sql IS NOT NULL ORDER BY rowid").all()) out.push(`${i.sql};`);
  return out.join('\n');
}
