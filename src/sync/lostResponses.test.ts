// AC-1, AC-2: the app works offline and syncs when online. A phone in a gym loses its connection in the middle of
// a request all the time. Whatever is lost (the request, or the answer after the server has stored the rows),
// the phones must end with the same data once the connection is back, with nothing sent twice or dropped.
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce, type Transport } from './engine';
import { createTemplate, listTemplates, saveTemplate } from '../data/repos/templates';
import { addSet, finishWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { listJournal, trashWorkout } from '../data/repos/history';
import { pendingChanges } from '../data/repos/account';
import { setSetting } from '../data/repos/settings';
import { dump, rng, seeds, server, SYNCED, type Device } from './testing/twoPhones';

const SEEDS = seeds(40);

describe('sync on a bad connection (AC-1, AC-2)', () => {
  it.each(SEEDS)('seed %i: requests and answers get lost, and both phones still end with the same data', async (seed) => {
    const r = rng(seed);
    const good = (await server()).as('alice');
    let lost = 0;
    const bad: Transport = async (body) => {
      const kind = r.int(3);
      if (kind === 0) { lost++; throw new Error('network: request lost'); }
      const answer = await good(body);
      if (kind === 1) { lost++; throw new Error('network: answer lost'); }
      return answer;
    };
    const a = await testContext();
    const b = await testContext();
    const devices: Device[] = [a, b];
    const log: string[] = [];
    for (let step = 0; step < 40; step++) {
      const i = r.int(2);
      const ctx = devices[i];
      ctx.advance(1000 * (1 + r.int(600)));
      const templates = await listTemplates(ctx);
      const journal = await listJournal(ctx);
      const action = templates.length ? r.int(6) : 0;
      if (action === 0) { log.push(`${'ab'[i]}:template`); await createTemplate(ctx, `T${r.int(1000)}`, [{ name: r.pick(['Squat', 'Row', 'Curl']) }]); }
      else if (action === 1) { log.push(`${'ab'[i]}:save`); const t = r.pick(templates); await saveTemplate(ctx, t.id, `${t.name}x`, [{ name: r.pick(['Squat', 'Row', 'Curl']) }]); }
      else if (action === 2) {
        log.push(`${'ab'[i]}:workout`);
        const w = await startWorkout(ctx, r.pick(templates).id);
        for (const we of w.exercises) await updateSet(ctx, await addSet(ctx, we.id, 50000), { reps: 1 + r.int(10) });
        await finishWorkout(ctx, w.id);
      } else if (action === 3 && journal.length) { log.push(`${'ab'[i]}:trash`); await trashWorkout(ctx, r.pick(journal).id); }
      else if (action === 4) { log.push(`${'ab'[i]}:unit`); await setSetting(ctx, 'unit', r.pick(['lb', 'kg'] as const)); }
      else { log.push(`${'ab'[i]}:sync`); await syncOnce(ctx, bad).catch(() => undefined); }
    }
    // A seed in several hundred hardly syncs on the way and loses nothing. It loses an answer now.
    if (!lost) await syncOnce(a, async (body) => { await good(body); lost++; throw new Error('network: answer lost'); }).catch(() => undefined);
    expect(lost, 'this seed lost nothing, so it proves nothing').toBeGreaterThan(0);
    // The connection is back.
    for (let round = 0; round < 10; round++) {
      const moved = [await syncOnce(a, good), await syncOnce(b, good)];
      if (moved.every((x) => x.pushed + x.pulled === 0)) break;
    }
    expect(await pendingChanges(a), `phone A still has unsent changes after: ${log.join(', ')}`).toBe(0);
    expect(await pendingChanges(b), `phone B still has unsent changes after: ${log.join(', ')}`).toBe(0);
    const [da, db] = [await dump(a), await dump(b)];
    for (const table of SYNCED) expect(da[table], `${table} differs after: ${log.join(', ')}`).toEqual(db[table]);
    const c = await testContext();
    await syncOnce(c, good);
    const dc = await dump(c);
    for (const table of SYNCED) expect(dc[table], `${table} differs on a new phone after: ${log.join(', ')}`).toEqual(da[table]);
  });
});
