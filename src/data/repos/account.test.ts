import { describe, expect, it } from 'vitest';
import { testContext } from '../testing/testContext';
import { createTemplate } from './templates';
import { addSet, finishWorkout, startWorkout } from './workouts';
import { listJournal } from './history';
import { listTemplates } from './templates';
import { setSetting, getSettings } from './settings';
import { wipeLocalData } from './account';

describe('AC-6 delete account: local wipe', () => {
  it('removes templates, workouts, settings and the outbox but keeps the device id', async () => {
    const ctx = await testContext();
    const t = await createTemplate(ctx, 'Push Day', [{ name: 'Bench Press', kind: 'barbell' }]);
    const w = await startWorkout(ctx, t);
    await addSet(ctx, w.exercises[0].id, 100_000);
    await finishWorkout(ctx, w.id);
    await setSetting(ctx, 'unit', 'kg');

    await wipeLocalData(ctx);

    expect(await listTemplates(ctx)).toEqual([]);
    expect(await listJournal(ctx)).toEqual([]);
    expect((await getSettings(ctx)).unit).toBe('lb');
    expect(await ctx.db.all('SELECT * FROM sync_outbox')).toEqual([]);
    expect(await ctx.db.all("SELECT * FROM sync_state WHERE key = 'device_id'")).toHaveLength(1);
  });
});
