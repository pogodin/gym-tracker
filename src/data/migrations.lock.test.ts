// A merged migration has already run on somebody's data, so editing it changes nothing there and makes
// new installs differ from old ones. Add a new migration instead, and its hash here.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const LOCKED: Record<string, string> = {
  'phone/001_legacy.ts': 'e6fb72097bd5defb',
  'phone/002_v2.ts': '21161afc2382737a',
  'phone/003_enqueue_all.ts': '9f635ace7099fa7b',
  'phone/004_exercise_muscles.ts': '0adccf8de2ad69f2',
  'server/0001_init.sql': 'b081aa642cb1aed4',
  'server/0002_exercise_muscles.sql': 'd5c666b66731ba54',
  'server/0003_server_state.sql': '656aa4b36b0e974e',
  'server/0004_request_delivery.sql': '31646221f9b4c743',
  'server/0005_request_queue.sql': 'df8aa7191c2f578e',
};

const dirs = { phone: new URL('./migrations/', import.meta.url), server: new URL('../../worker/migrations/', import.meta.url) };

it('merged migrations are never edited, removed or left out of this list', () => {
  const found: Record<string, string> = {};
  for (const [name, dir] of Object.entries(dirs)) {
    for (const file of readdirSync(dir).filter((f) => /^\d+_/.test(f)).sort()) {
      found[`${name}/${file}`] = createHash('sha256').update(readFileSync(new URL(file, dir))).digest('hex').slice(0, 16);
    }
  }
  expect(found).toEqual(LOCKED);
});
