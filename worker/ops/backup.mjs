// Copies of the server's database (docs/ops/server-rescue.md).
//   node worker/ops/backup.mjs take <database>            save a copy; it disappears after 30 days
//   node worker/ops/backup.mjs check <database>           restore the newest copy into a throwaway database, compare
//   node worker/ops/backup.mjs restore <database> <key>   put a copy in place of the live content
//   node worker/ops/backup.mjs resend <database>          after going back to a restore point
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as d1 from './d1.mjs';
import { countRows, pack, restoreSql, unpack } from './copy.mjs';

/** Also how long data of a deleted account can live on in copies. */
export const KEEP_DAYS = 30;
const THROWAWAY = 'gym-tracker-restore-check';

export function say(line) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
}

const total = (rows) => Object.values(rows).reduce((a, b) => a + b, 0);

export function take(db, now = new Date()) {
  const { value, meta } = pack(d1.exportSql(db));
  const key = `${db}/${now.toISOString()}`;
  d1.save(key, value, meta, KEEP_DAYS * 24 * 60 * 60);
  // Read it back: a copy nobody can read is not a copy.
  unpack(d1.read(key), meta);
  say(`Saved a copy of ${db}: \`${key}\`, ${total(meta.rows)} rows, ${value.length} bytes`);
  return key;
}

function open(db, key) {
  const copies = d1.saved(`${db}/`);
  const copy = key ? copies.find((c) => c.name === key) : copies.at(-1);
  if (!copy) throw new Error(`no copy ${key ?? ''} of ${db}. There are: ${copies.map((c) => c.name).join(', ') || 'none'}`);
  return { key: copy.name, meta: copy.metadata, sql: unpack(d1.read(copy.name), copy.metadata) };
}

/** Puts the copy into `target` and compares every table with what was counted when the copy was made. */
export function restoreInto(target, { sql, meta }) {
  const present = d1.query(target, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").map((t) => t.name);
  d1.execute(target, restoreSql(sql, present));
  const now = countRows(d1.exportSql(target));
  if (JSON.stringify(now) !== JSON.stringify(meta.rows)) throw new Error(`restored ${JSON.stringify(now)}, the copy had ${JSON.stringify(meta.rows)}`);
}

/** Tells every phone, at its next sync, to send again what the server may have lost by going back. */
export function askPhonesToResend(db, now = new Date()) {
  d1.execute(db, `CREATE TABLE IF NOT EXISTS server_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO server_state (key, value) VALUES ('restored_at', '${now.toISOString()}') ON CONFLICT (key) DO UPDATE SET value = excluded.value;`);
}

export function check(db) {
  const copy = open(db);
  if (d1.databases().includes(THROWAWAY)) d1.deleteDatabase(THROWAWAY); // left by a run that was cut off
  d1.createDatabase(THROWAWAY);
  try { restoreInto(THROWAWAY, copy); } finally { d1.deleteDatabase(THROWAWAY); }
  say(`Restored \`${copy.key}\` into an empty database: all ${total(copy.meta.rows)} rows are there`);
}

export function restore(db, key) {
  const copy = open(db, key);
  say(`Before the restore ${db} was at the restore point \`${d1.bookmark(db)}\` (undo: action restore-point with it)`);
  restoreInto(db, copy);
  askPhonesToResend(db);
  say(`${db} now holds the copy \`${copy.key}\``);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action, db, key] = process.argv.slice(2);
  if (!db || !['take', 'check', 'restore', 'resend'].includes(action) || (action === 'restore' && !key)) {
    console.error('usage: backup.mjs take|check|resend <database> | restore <database> <key>');
    process.exit(2);
  }
  if (action === 'take') take(db);
  else if (action === 'check') check(db);
  else if (action === 'resend') askPhonesToResend(db);
  else restore(db, key);
}
