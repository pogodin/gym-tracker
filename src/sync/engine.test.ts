// Two simulated devices syncing through the real Worker code with an in-memory D1 (AC-2).
import { readFileSync } from 'node:fs';
import { wipeLocalData } from '../data/repos/account';
import { describe, expect, it } from 'vitest';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';
import { testContext } from '../data/testing/testContext';
import { openTestDb } from '../data/testing/openTestDb';
import { createContext } from '../data/context';
import { migrate } from '../data/migrate';
import { migrations } from '../data/migrations';
import { sql as legacySql } from '../data/migrations/001_legacy';
import { syncOnce, type Transport } from './engine';
import { createTemplate, getTemplate, listTemplates, saveTemplate } from '../data/repos/templates';
import { addSet, finishWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { changeWorkoutDate, listJournal, trashWorkout } from '../data/repos/history';
import { appendLayout, currentLayout } from '../data/repos/layout';
import { getSettings, setSetting } from '../data/repos/settings';

async function server(): Promise<(uid: string) => Transport> {
  const env: Env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  return (uid) => async (body) => {
    const res = await app.request('/sync', { method: 'POST', headers: { authorization: `Bearer test:${uid}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
    if (!res.ok) throw new Error(`sync ${res.status}: ${await res.text()}`);
    return res.json();
  };
}

describe('sync between two devices (AC-2)', () => {
  it('a new device gets templates, workouts, settings and the personal layout', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const id = await createTemplate(a, 'Push Day', [{ name: 'Bench Press' }]);
    const w = await startWorkout(a, id);
    const s = await addSet(a, w.exercises[0].id, 61235);
    await updateSet(a, s, { reps: 8, done: true });
    await finishWorkout(a, w.id);
    await setSetting(a, 'unit', 'kg');
    await appendLayout(a, { custom: true }, 'ai');
    expect((await syncOnce(a, send)).pushed).toBeGreaterThan(5);

    const b = await testContext();
    await syncOnce(b, send);
    expect((await listJournal(b)).map((j) => [j.templateName, j.setCount])).toEqual([['Push Day', 1]]);
    expect((await listTemplates(b)).map((t) => t.name)).toEqual(['Push Day']);
    expect((await getSettings(b)).unit).toBe('kg');
    expect((await currentLayout(b))?.config).toEqual({ custom: true });
  });

  it('signing out and in again on the same phone brings everything back', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const w = await startWorkout(a, await createTemplate(a, 'Push Day', [{ name: 'Bench Press' }]));
    for (let i = 0; i < 520; i++) await addSet(a, w.exercises[0].id, 1000 + i); // more than one page
    while ((await syncOnce(a, send)).more);
    const count = async () => (await a.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM workout_set'))[0].n;
    const before = await count();
    await wipeLocalData(a); // what sign-out does; the phone keeps its device id
    expect(await count()).toBe(0);
    await syncOnce(a, send);
    expect(await count()).toBe(before);
    expect((await listTemplates(a)).map((t) => t.name)).toEqual(['Push Day']);
  });

  it('history converted from the old app is uploaded, also from a phone that already has v2', async () => {
    const send = (await server())('alice');
    const { db } = await openTestDb();
    await db.exec(legacySql + readFileSync(new URL('../data/fixtures/v1.sql', import.meta.url), 'utf8'));
    await migrate(db, migrations.filter((m) => m.version <= 2));
    await migrate(db);
    await syncOnce(await createContext(db), send);

    const b = await testContext();
    await syncOnce(b, send);
    for (const t of ['exercise', 'template_version', 'workout', 'workout_set']) {
      const count = async (from: typeof db) => (await from.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))[0].n;
      expect(await count(db), t).toBeGreaterThan(0);
      expect(await count(b.db), t).toBe(await count(db));
    }
  });

  it('a history of more than 500 rows goes up in several batches, and says when more is waiting', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const w = await startWorkout(a, await createTemplate(a, 'Push Day', [{ name: 'Bench Press' }]));
    for (let i = 0; i < 520; i++) await addSet(a, w.exercises[0].id, 1000 + i);
    expect((await syncOnce(a, send)).more).toBe(true);
    while ((await syncOnce(a, send)).more);
    const b = await testContext();
    await syncOnce(b, send);
    const [{ n }] = await b.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM workout_set');
    const [{ n: mine }] = await a.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM workout_set');
    expect(n).toBe(mine);
    expect(n).toBeGreaterThanOrEqual(520);
  });

  it('edits and trash flow both ways; offline versions from both devices are kept', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const b = await testContext();
    const id = await createTemplate(a, 'Legs', [{ name: 'Squat' }]);
    await syncOnce(a, send);
    await syncOnce(b, send);

    // Both edit offline: each makes version 2.
    await saveTemplate(a, id, 'Legs', [{ name: 'Squat' }, { name: 'Lunge' }]);
    b.advance(1000);
    await saveTemplate(b, id, 'Legs', [{ name: 'Squat' }, { name: 'Calf Raise' }]);
    await syncOnce(a, send);
    await syncOnce(b, send);
    await syncOnce(a, send);

    // Last writer (b) wins for the current version; no version is lost.
    for (const ctx of [a, b]) {
      expect((await getTemplate(ctx, id)).exercises.map((e) => e.name)).toEqual(['Squat', 'Calf Raise']);
      const [{ n }] = await ctx.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM template_version WHERE template_id = ?', [id]);
      expect(n).toBe(3);
    }

    const w = await startWorkout(b, id);
    await finishWorkout(b, w.id);
    await syncOnce(b, send);
    await syncOnce(a, send);
    await trashWorkout(a, w.id);
    await syncOnce(a, send);
    await syncOnce(b, send);
    expect(await listJournal(b)).toEqual([]);
  });

  it('the same exercise created offline on both devices is merged', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const b = await testContext();
    const ta = await createTemplate(a, 'A', [{ name: 'Squat' }]);
    const tb = await createTemplate(b, 'B', [{ name: 'squat' }]);
    // Each device also logs a workout with its own copy of the exercise.
    for (const [ctx, t] of [[a, ta], [b, tb]] as const) {
      const w = await startWorkout(ctx, t);
      const s = await addSet(ctx, w.exercises[0].id, 60000);
      await updateSet(ctx, s, { reps: 5, done: true });
      await finishWorkout(ctx, w.id);
    }
    // Keep syncing well past the merge: it must settle, not flip between the two ids.
    for (let round = 0; round < 4; round++) {
      await syncOnce(a, send);
      await syncOnce(b, send);
    }
    expect([await syncOnce(a, send), await syncOnce(b, send)]).toEqual([{ pushed: 0, pulled: 0, more: false }, { pushed: 0, pulled: 0, more: false }]);
    const survivors: string[] = [];
    for (const ctx of [a, b]) {
      // One live exercise; the other copy stays as a merged (soft-deleted) row.
      const live = await ctx.db.all<{ id: string }>('SELECT id FROM exercise WHERE deleted_at IS NULL');
      expect(live).toHaveLength(1);
      survivors.push(live[0].id);
      const names = (await listTemplates(ctx)).map((t) => [t.name, t.exercises.map((e) => e.id)]);
      expect(names).toEqual([['A', [live[0].id]], ['B', [live[0].id]]]);
      // Both workouts keep their sets and now count towards the same exercise.
      const used = await ctx.db.all<{ exercise_id: string }>('SELECT DISTINCT exercise_id FROM workout_exercise');
      expect(used).toEqual([{ exercise_id: live[0].id }]);
      expect((await listJournal(ctx)).map((j) => j.setCount)).toEqual([1, 1]);
    }
    expect(survivors[0]).toBe(survivors[1]);
  });

  it('pulling a change to a workout keeps its exercises and sets', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const b = await testContext();
    const t = await createTemplate(a, 'A', [{ name: 'Squat' }]);
    const w = await startWorkout(a, t);
    const s = await addSet(a, w.exercises[0].id, 60000);
    await updateSet(a, s, { reps: 5, done: true });
    await finishWorkout(a, w.id);
    await syncOnce(a, send);
    await syncOnce(b, send);
    expect((await listJournal(b)).map((j) => j.setCount)).toEqual([1]);

    a.advance(5000);
    await changeWorkoutDate(a, w.id, w.startedAt - 86_400_000);
    await syncOnce(a, send);
    await syncOnce(b, send);
    const [onB] = await listJournal(b);
    expect(onB.startedAt).toBe(w.startedAt - 86_400_000);
    expect([onB.exerciseNames, onB.setCount]).toEqual([['Squat'], 1]);
  });

  it('layouts changed offline on both devices: both end on the same current layout', async () => {
    const send = (await server())('alice');
    const a = await testContext();
    const b = await testContext();
    await appendLayout(a, { from: 'a' }, 'ai');
    b.advance(1000);
    await appendLayout(b, { from: 'b' }, 'ai');
    for (let round = 0; round < 2; round++) {
      await syncOnce(a, send);
      await syncOnce(b, send);
    }
    expect((await currentLayout(a))?.config).toEqual({ from: 'b' });
    expect((await currentLayout(b))?.config).toEqual({ from: 'b' });
  });

  it('accounts never see each other', async () => {
    const srv = await server();
    const a = await testContext();
    await createTemplate(a, 'Mine', []);
    await syncOnce(a, srv('alice'));
    const other = await testContext();
    await syncOnce(other, srv('bob'));
    expect(await listTemplates(other)).toEqual([]);
  });
});
