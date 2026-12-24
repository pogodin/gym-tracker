// AC-2: "Deleting the app and signing in again restores everything." One phone does everything the app can do
// to its data, in a random order, syncing now and then; a new phone that signs in afterwards must hold exactly
// the same rows. A write that forgets to tell the server (a missing outbox entry) shows up here.
// The rules that must hold after every single step are checked on the way (WR-5, WR-6, WR-8, WR-10, PR-4).
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce } from './engine';
import { loadWorkout } from '../data/repos/workouts';
import { listJournal } from '../data/repos/history';
import { possibleSteps } from './testing/steps';
import { dump, rng, seeds, server, SYNCED, type Device } from './testing/twoPhones';

async function invariants(ctx: Device, log: string[]) {
  const after = `after: ${log.join(', ')}`;
  const active = await ctx.db.all('SELECT id FROM workout WHERE finished_at IS NULL AND deleted_at IS NULL');
  expect(active.length, `WR-8: more than one unfinished workout ${after}`).toBeLessThanOrEqual(1);
  const workouts = await ctx.db.all<{ id: string }>('SELECT id FROM workout');
  for (const { id } of workouts) {
    const w = await loadWorkout(ctx.db, id);
    expect(w.exercises.map((e) => e.position), `WR-6: positions of workout ${id} ${after}`).toEqual(w.exercises.map((_, i) => i));
    for (const e of w.exercises) {
      const working = e.sets.filter((s) => !s.isWarmup).map((s) => s.setNumber);
      expect(new Set(working).size, `WR-5: two sets share a number ${after}`).toBe(working.length);
      for (const s of e.sets) if (s.done) expect((s.reps ?? 0) > 0 || (s.durationS ?? 0) > 0, `WR-10: a done set without reps ${after}`).toBe(true);
    }
  }
  for (const j of await listJournal(ctx)) {
    const w = await loadWorkout(ctx.db, j.id);
    expect(w.deletedAt, `HI-5: a trashed workout in the journal ${after}`).toBeNull();
    expect(w.finishedAt, `HI-1: an unfinished workout in the journal ${after}`).not.toBeNull();
  }
}

const SEEDS = seeds(60);

describe('everything one phone does reaches a new phone (AC-2)', () => {
  it.each(SEEDS)('seed %i', async (seed) => {
    const r = rng(seed);
    const send = (await server()).as('alice');
    const a = await testContext();
    const log: string[] = [];
    const world = { send, advance: a.advance, file: null };

    for (let step = 0; step < 60; step++) {
      a.advance(1000 * (1 + r.int(900)));
      const [name, run] = r.pick(await possibleSteps(a, r, world));
      log.push(name);
      try { await run(); } catch (e) { throw new Error(`${name} failed with "${String(e)}" after: ${log.join(', ')}`, { cause: e }); }
      await invariants(a, log);
    }

    for (let i = 0; i < 6; i++) if ((await syncOnce(a, send)).pushed === 0) break;
    const b = await testContext();
    await syncOnce(b, send);
    expect(await syncOnce(b, send), `the new phone is not settled after: ${log.join(', ')}`).toEqual({ pushed: 0, pulled: 0, more: false });
    const [da, db] = [await dump(a), await dump(b)];
    for (const table of SYNCED) expect(db[table], `${table} differs on the new phone after: ${log.join(', ')}`).toEqual(da[table]);
  });
});
