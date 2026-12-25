// The few wrangler commands the server scripts need. Runs on GitHub with CLOUDFLARE_API_TOKEN; with LOCAL_D1=<folder>
// the same commands work on local databases, which is how the tests run them. The folder is `.wrangler/state` next to
// WRANGLER_CONFIG: `d1 export` cannot be told another one.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER = fileURLToPath(new URL('..', import.meta.url));
const LOCAL = process.env.LOCAL_D1;
const where = LOCAL ? ['--local', '--persist-to', LOCAL] : ['--remote'];
const config = process.env.WRANGLER_CONFIG ? ['--config', process.env.WRANGLER_CONFIG] : [];

export function wrangler(...args) {
  return execFileSync('npx', ['wrangler', ...args, ...config], { cwd: WORKER, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
}

/** Wrangler may print a notice before its JSON. */
export function json(out) {
  const start = out.search(/^\s*[[{]/m);
  if (start < 0) throw new Error(`no JSON in: ${out.slice(0, 300)}`);
  return JSON.parse(out.slice(start));
}

function withFile(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'd1-'));
  try { return fn(join(dir, 'file')); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export const databases = () => json(wrangler('d1', 'list', '--json')).map((d) => d.name);
export const createDatabase = (db) => { wrangler('d1', 'create', db); };
export const deleteDatabase = (db) => { wrangler('d1', 'delete', db, '--skip-confirmation'); };
export const query = (db, sql) => json(wrangler('d1', 'execute', db, ...where, '--json', '--command', sql))[0].results;
export const execute = (db, sql) => withFile((f) => { writeFileSync(f, sql); wrangler('d1', 'execute', db, ...where, '--yes', '--file', f); });
/** While it runs the database answers nobody else, so the nightly copy runs when few people train. */
export const exportSql = (db) => withFile((f) => { wrangler('d1', 'export', db, LOCAL ? '--local' : '--remote', '--skip-confirmation', '--output', f); return readFileSync(f, 'utf8'); });
export const bookmark = (db) => {
  const mark = json(wrangler('d1', 'time-travel', 'info', db, '--json')).bookmark;
  if (!mark) throw new Error(`no restore point for ${db}`);
  return mark;
};
export const travelTo = (db, mark) => { wrangler('d1', 'time-travel', 'restore', db, `--bookmark=${mark}`, '--json'); };

const TITLE = 'gym-tracker-backups';
let namespace = process.env.KV_NAMESPACE_ID;
/** The place of the copies: a KV namespace in the same Cloudflare account, made on first use. */
function kv() {
  if (namespace) return namespace;
  const find = () => json(wrangler('kv', 'namespace', 'list')).find((n) => n.title === TITLE)?.id;
  namespace = find();
  if (!namespace) { wrangler('kv', 'namespace', 'create', TITLE); namespace = find(); }
  if (!namespace) throw new Error(`could not create the KV namespace ${TITLE}`);
  return namespace;
}
export const save = (key, value, meta, ttl) => withFile((f) => {
  writeFileSync(f, value);
  wrangler('kv', 'key', 'put', key, '--path', f, '--metadata', JSON.stringify(meta), '--ttl', String(ttl), '--namespace-id', kv(), ...where);
});
/** Copies whose key starts with `prefix`, oldest first. */
export const saved = (prefix) => json(wrangler('kv', 'key', 'list', '--prefix', prefix, '--namespace-id', kv(), ...where)).sort((a, b) => a.name.localeCompare(b.name));
export const read = (key) => wrangler('kv', 'key', 'get', key, '--text', '--namespace-id', kv(), ...where).trim().split('\n').at(-1);
