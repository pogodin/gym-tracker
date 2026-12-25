// Rehearsal of every way back on a real, throwaway server and database at Cloudflare (docs/ops/server-rescue.md).
// It never names the dev or prod server. Everything it makes is removed at the end, and leftovers at the start.
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as d1 from './d1.mjs';
import { restoreInto, say } from './backup.mjs';
import { pack, unpack } from './copy.mjs';
import { back, current, healthy } from './release.mjs';

const NAME = 'gym-tracker-rehearsal';
const SERVER = 'gym-api-rehearsal';
const CONFIG = fileURLToPath(new URL('../wrangler.rehearsal.toml', import.meta.url));

function cleanUp() {
  try { d1.wrangler('delete', SERVER, '--force'); } catch { console.log(`${SERVER} was not there`); }
  if (d1.databases().includes(NAME)) d1.deleteDatabase(NAME);
  rmSync(CONFIG, { force: true });
}

function deploy(release) {
  const out = d1.wrangler('deploy', '--config', CONFIG, '--var', `ENVIRONMENT:${release}`);
  const url = /https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(out)?.[0];
  if (!url) throw new Error(`no address in: ${out}`);
  return url;
}

/** One phone's sync, through the front door. A test login works because this server is not prod and its AI is recorded. */
async function sync(url, changes = []) {
  const res = await fetch(`${url}/sync`, {
    method: 'POST', headers: { authorization: 'Bearer test:rehearsal', 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId: changes.length ? 'phone-1' : 'phone-2', cursor: 0, changes }),
  });
  if (!res.ok) throw new Error(`sync ${res.status}: ${await res.text()}`);
  return (await res.json()).changes.map((c) => c.id).sort().join();
}
const workout = (id) => ({ entity: 'workout', id, updatedAt: `1-${id}`, deleted: false, row: { id, note: `workout ${id}` } });
async function expectWorkouts(url, ids, when) {
  let seen;
  for (let i = 0; i < 10; i++) {
    try { seen = await sync(url); } catch (e) { seen = String(e); }
    if (seen === ids) return;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`${when}: a phone sees "${seen}" instead of "${ids}"`);
}

cleanUp();
try {
  d1.createDatabase(NAME);
  const id = d1.json(d1.wrangler('d1', 'list', '--json')).find((d) => d.name === NAME).uuid;
  writeFileSync(CONFIG, `name = "${SERVER}"
main = "src/index.ts"
compatibility_date = "2026-12-01"
compatibility_flags = ["nodejs_compat"]
vars = { AUTH_MODE = "test", AI_MODE = "recorded", FIREBASE_PROJECT_ID = "none" }
d1_databases = [{ binding = "DB", database_name = "${NAME}", database_id = "${id}", migrations_dir = "migrations" }]
`);
  d1.wrangler('d1', 'migrations', 'apply', NAME, '--remote', '--config', CONFIG);

  // 1. A bad release: the code goes back, what people wrote meanwhile stays.
  const url = deploy('good');
  await healthy(url, (h) => h.env === 'good');
  const good = current(SERVER);
  await sync(url, [workout('w1')]);
  deploy('bad');
  await healthy(url, (h) => h.env === 'bad');
  await sync(url, [workout('w2')]);
  await back(SERVER, good, url, (h) => h.env === 'good');
  await expectWorkouts(url, 'w1,w2', 'after the code went back');
  say('1. Bad release: the previous version is back, and a workout saved during the bad one is still there.');

  // 2. Damaged data, noticed within 7 days: the database goes back to a restore point.
  const { value, meta } = pack(d1.exportSql(NAME));
  const mark = d1.bookmark(NAME);
  d1.execute(NAME, 'DELETE FROM row;');
  await expectWorkouts(url, '', 'after the damage');
  d1.travelTo(NAME, mark);
  await expectWorkouts(url, 'w1,w2', 'after going back to the restore point');
  say('2. Damaged data: going back to the restore point brought every workout back.');

  // 3. Damaged data, noticed later: a saved copy replaces the content.
  d1.execute(NAME, 'DROP TABLE row;');
  restoreInto(NAME, { meta, sql: unpack(value, meta) });
  await expectWorkouts(url, 'w1,w2', 'after restoring the copy');
  say('3. A lost table: restoring the copy brought every workout back.');
} finally {
  cleanUp();
}
