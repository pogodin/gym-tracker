// Two simulated devices syncing through the real Worker code with an in-memory D1 (AC-2).
import { describe, expect, it } from 'vitest';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';
import { testContext } from '../data/testing/testContext';
import { syncOnce, type Transport } from './engine';
import { createTemplate, getTemplate, listTemplates, saveTemplate } from '../data/repos/templates';
import { addSet, finishWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { listJournal, trashWorkout } from '../data/repos/history';
import { appendLayout, currentLayout } from '../data/repos/layout';
import { getSettings, setSetting } from '../data/repos/settings';

async function server(): Promise<(uid: string) => Transport> {
  const env: Env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', ENVIRONMENT: 'dev' };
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
    await createTemplate(a, 'A', [{ name: 'Squat' }]);
    await createTemplate(b, 'B', [{ name: 'squat' }]);
    await syncOnce(a, send);
    await syncOnce(b, send);
    await syncOnce(a, send);
    for (const ctx of [a, b]) {
      const ex = await ctx.db.all<{ id: string }>('SELECT id FROM exercise');
      expect(ex).toHaveLength(1);
      const names = (await listTemplates(ctx)).map((t) => [t.name, t.exercises.map((e) => e.id)]);
      expect(names).toEqual([['A', [ex[0].id]], ['B', [ex[0].id]]]);
    }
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
