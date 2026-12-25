// The server's data goes back to an earlier moment (docs/ops/server-rescue.md). Phones hold what was saved since,
// but had already sent it, so without a sign from the server it would never leave them again (AC-2).
import { expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { listJournal } from '../data/repos/history';
import { syncOnce } from './engine';
import { possibleSteps } from './testing/steps';
import { dump, rng, seeds, server, SYNCED, type Device } from './testing/twoPhones';

type Server = Awaited<ReturnType<typeof server>>;
const TABLES = ['row', 'user_seq'];

async function copy({ env }: Server) {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const t of TABLES) out[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all<Record<string, unknown>>()).results;
  return out;
}
async function restore({ env }: Server, saved: Awaited<ReturnType<typeof copy>>, at: string) {
  for (const t of TABLES) {
    await env.DB.prepare(`DELETE FROM ${t}`).run();
    for (const r of saved[t]) {
      const cols = Object.keys(r);
      await env.DB.prepare(`INSERT INTO ${t} (${cols.join()}) VALUES (${cols.map(() => '?').join()})`).bind(...Object.values(r)).run();
    }
  }
  await env.DB.prepare("INSERT INTO server_state VALUES ('restored_at', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(at).run();
}
/** As the app does it: rounds until nothing waits. */
async function syncAll(phone: Device, send: ReturnType<Server['as']>) {
  for (let i = 0; i < 50; i++) if (!(await syncOnce(phone, send)).more) return;
  throw new Error('sync never ends');
}

it.each(seeds(15))('what two phones saved after the copy reaches the server again and a new phone, seed %i', async (seed) => {
  const r = rng(seed);
  const s = await server();
  const send = s.as('alice');
  const [a, b] = [await testContext(), await testContext()];
  const live = async (n: number) => {
    for (let i = 0; i < n; i++) {
      const phone = r.pick([a, b]);
      for (const p of [a, b]) p.advance(1000 * (1 + r.int(900)));
      await r.pick(await possibleSteps(phone, r, { send, advance: phone.advance, file: null }))[1]();
      if (r.int(4) === 0) await syncAll(phone, send);
    }
    for (const p of [a, b, a]) await syncAll(p, send);
  };
  await live(25);
  const saved = await copy(s);
  await live(25);
  const before = new Set([...await listJournal(a), ...await listJournal(b)].map((w) => w.id));

  await restore(s, saved, '2026-12-25T10:00:00.000Z');
  for (const p of [a, b, a, b, a]) await syncAll(p, send);

  const fresh = await testContext();
  await syncAll(fresh, send);
  expect((await listJournal(fresh)).map((w) => w.id)).toEqual(expect.arrayContaining([...before]));
  const [da, db, df] = [await dump(a), await dump(b), await dump(fresh)];
  for (const t of SYNCED) {
    expect(db[t], `${t} differs between the phones`).toEqual(da[t]);
    expect(df[t], `${t} differs on the new phone`).toEqual(da[t]);
  }
  const quiet = await syncOnce(a, send);
  expect(quiet, 'one restore causes one resend').toEqual({ pushed: 0, pulled: 0, more: false });
});
