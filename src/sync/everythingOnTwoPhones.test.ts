// AC-1, AC-2: two phones of one person do everything the app can do, in a random order, on a connection that loses
// requests and answers; their clocks differ. Once the connection is back both phones and a new one hold exactly the same data.
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce, type Transport } from './engine';
import { possibleSteps } from './testing/steps';
import { dump, rng, seeds, server, SYNCED } from './testing/twoPhones';

describe('everything two phones do ends in the same data (AC-1, AC-2)', () => {
  it.each(seeds(40))('seed %i', async (seed) => {
    const r = rng(seed);
    const good = (await server()).as('alice');
    const bad: Transport = async (body) => {
      const luck = r.int(6);
      if (luck === 0) throw new Error('network: request lost');
      const answer = await good(body);
      if (luck === 1) throw new Error('network: answer lost');
      return answer;
    };
    // The second phone's clock is up to twenty minutes ahead or behind.
    const start = Date.UTC(2026, 11, 20, 10);
    const phones = [await testContext(start), await testContext(start + 60_000 * (r.int(41) - 20))];
    const advance = (ms: number) => phones.forEach((p) => p.advance(ms));
    const worlds = phones.map(() => ({ send: bad, advance, file: null }));
    const log: string[] = [];
    for (let step = 0; step < 50; step++) {
      const i = r.int(2);
      advance(1000 * (1 + r.int(900)));
      const [name, run] = r.int(5) ? r.pick(await possibleSteps(phones[i], r, worlds[i])) : ['sync', () => syncOnce(phones[i], bad)] as const;
      log.push(`${'ab'[i]}:${name}`);
      try { await run(); } catch (e) {
        if (!String(e).includes('network:')) throw new Error(`${name} failed with "${String(e)}" after: ${log.join(', ')}`, { cause: e });
      }
    }
    const after = `after: ${log.join(', ')}`;
    let moved = 1;
    for (let round = 0; round < 12 && moved; round++) {
      moved = 0;
      for (const p of phones) { const x = await syncOnce(p, good); moved += x.pushed + x.pulled; }
    }
    expect(moved, `the phones never settle ${after}`).toBe(0);
    const c = await testContext();
    while ((await syncOnce(c, good)).more);
    const [da, db, dc] = [await dump(phones[0]), await dump(phones[1]), await dump(c)];
    for (const table of SYNCED) {
      expect(db[table], `${table} differs between the phones ${after}`).toEqual(da[table]);
      expect(dc[table], `${table} differs on a new phone ${after}`).toEqual(da[table]);
    }
  });
});
