// Property test (AC-2): whatever two devices do offline and in whatever order they sync,
// after both have synced they hold the same data and no version snapshot is lost.
// Random but repeatable: every run is driven by a seed named in the test title.
import { describe, expect, it } from 'vitest';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';
import type { DataContext } from '../data/context';
import { testContext } from '../data/testing/testContext';
import { syncOnce, type Transport } from './engine';
import { createTemplate, listTemplates, saveTemplate, trashTemplate } from '../data/repos/templates';
import { addSet, finishWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { listJournal, restoreWorkout, trashWorkout } from '../data/repos/history';
import { appendLayout } from '../data/repos/layout';
import { setSetting } from '../data/repos/settings';

type Device = DataContext & { advance(ms: number): void };

const SYNCED = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'] as const;

/** Small seeded generator (mulberry32), so a failing seed can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}

async function server(): Promise<Transport> {
  const env: Env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  return async (body) => {
    const res = await app.request('/sync', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
    if (!res.ok) throw new Error(`sync ${res.status}: ${await res.text()}`);
    return res.json();
  };
}

/** Everything that syncs, as comparable text. Rows sorted by key; device-local tables excluded. */
async function dump(ctx: DataContext): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const table of SYNCED) {
    const rows = await ctx.db.all<Record<string, unknown>>(`SELECT * FROM ${table}`);
    out[table] = rows.map((r) => JSON.stringify(Object.fromEntries(Object.entries(r).sort(([x], [y]) => x.localeCompare(y))))).sort();
  }
  return out;
}

const EXERCISES = ['Squat', 'Bench Press', 'Deadlift', 'Row', 'Dips', 'Curl'];

async function randomAction(r: ReturnType<typeof rng>, ctx: Device, log: string[]) {
  const templates = await listTemplates(ctx);
  const journal = await listJournal(ctx);
  const exercises = () => Array.from({ length: 1 + r.int(3) }, () => ({ name: r.pick(EXERCISES) }))
    .filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i);
  const action = r.int(8);
  if (action === 0 || templates.length === 0) {
    log.push('createTemplate');
    await createTemplate(ctx, `T${r.int(1000)}`, exercises());
  } else if (action === 1) {
    log.push('saveTemplate');
    const t = r.pick(templates);
    await saveTemplate(ctx, t.id, r.int(2) ? t.name : `${t.name}x`, exercises());
  } else if (action === 2 || action === 3) {
    log.push('workout');
    const w = await startWorkout(ctx, r.pick(templates).id);
    for (const we of w.exercises) {
      const s = await addSet(ctx, we.id, 20000 + r.int(80) * 1000);
      await updateSet(ctx, s, { reps: 1 + r.int(12), done: true });
    }
    ctx.advance(60_000 * (5 + r.int(40)));
    await finishWorkout(ctx, w.id);
  } else if (action === 4 && journal.length) {
    log.push('trashWorkout');
    await trashWorkout(ctx, r.pick(journal).id);
  } else if (action === 5 && journal.length) {
    log.push('trash+restore');
    const id = r.pick(journal).id;
    await trashWorkout(ctx, id);
    await restoreWorkout(ctx, id);
  } else if (action === 6) {
    log.push('setting');
    await setSetting(ctx, 'unit', r.pick(['lb', 'kg'] as const));
  } else if (action === 7 && templates.length > 1) {
    log.push('trashTemplate');
    await trashTemplate(ctx, r.pick(templates).id);
  } else {
    log.push('layout');
    await appendLayout(ctx, { marker: r.int(1_000_000) }, 'ai');
  }
}

const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

describe('sync convergence (AC-2), random offline edits on two devices', () => {
  it.each(SEEDS)('seed %i: both devices, and a new one, end with identical data', async (seed) => {
    const r = rng(seed);
    const send = await server();
    const a = await testContext();
    const b = await testContext();
    const devices = [a, b];
    const log: string[] = [];

    for (let step = 0; step < 30; step++) {
      const i = r.int(2);
      const ctx = devices[i];
      ctx.advance(1000 * (1 + r.int(600)));
      if (r.int(4) === 0) {
        log.push(`sync ${'ab'[i]}`);
        await syncOnce(ctx, send);
      } else {
        const before = log.length;
        await randomAction(r, ctx, log);
        log[before] = `${'ab'[i]}:${log[before]}`;
      }
    }

    // Settle: each device pushes its changes and pulls the other's, until nothing moves.
    let idle: { pushed: number; pulled: number }[] = [];
    for (let round = 0; round < 10; round++) {
      idle = [await syncOnce(a, send), await syncOnce(b, send)];
      if (idle.every((x) => x.pushed + x.pulled === 0)) break;
    }
    expect(idle, `not settled after: ${log.join(', ')}`).toEqual([{ pushed: 0, pulled: 0, more: false }, { pushed: 0, pulled: 0, more: false }]);

    const [da, db] = [await dump(a), await dump(b)];
    for (const table of SYNCED) {
      expect(da[table], `${table} differs after: ${log.join(', ')}`).toEqual(db[table]);
    }

    // A phone that signs in later (new install) must end with the same data as well.
    const c = await testContext();
    await syncOnce(c, send);
    expect(await syncOnce(c, send), `new device not settled after: ${log.join(', ')}`).toEqual({ pushed: 0, pulled: 0, more: false });
    const dc = await dump(c);
    for (const table of SYNCED) {
      expect(dc[table], `${table} differs on a new device after: ${log.join(', ')}`).toEqual(da[table]);
    }
  });
});
