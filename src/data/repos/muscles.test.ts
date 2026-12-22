import { describe, expect, it } from 'vitest';
import { testContext } from '../testing/testContext';
import { wipeLocalData } from './account';
import { getOrCreateExercise, suggestWithRest } from './exercises';
import { finishWorkout, addSet, addWorkoutExercise, startWorkout, loadWorkout } from './workouts';
import { muscleLookup, namesWithoutMuscles, saveMuscles } from './muscles';

const DAY = 24 * 60 * 60 * 1000;
const lunge = { name: 'Zercher Lunge', status: 'done' as const, primary: ['quads', 'glutes'], secondary: [] };

describe('muscles from the server (TP-8)', () => {
  it('asks only for names outside the catalogue without an answer; unclear ones again after a month', async () => {
    const ctx = await testContext();
    for (const n of ['Bench Press', 'Zercher Lunge', 'Garage Thing', 'x'.repeat(61)]) await getOrCreateExercise(ctx, ctx.db, n);
    expect((await namesWithoutMuscles(ctx)).sort()).toEqual(['Garage Thing', 'Zercher Lunge']);
    expect(await saveMuscles(ctx, [lunge, { name: 'Garage Thing', status: 'pending', primary: [], secondary: [] }])).toBe(1);
    expect(await namesWithoutMuscles(ctx)).toEqual(['Garage Thing']);
    await saveMuscles(ctx, [{ name: 'Garage Thing', status: 'unclear', primary: [], secondary: [] }]);
    expect(await namesWithoutMuscles(ctx)).toEqual([]);
    ctx.advance(31 * DAY);
    expect(await namesWithoutMuscles(ctx)).toEqual(['Garage Thing']);
  });

  it('the catalogue wins over the server, unknown muscles are dropped, and a wipe removes the answers', async () => {
    const ctx = await testContext();
    await saveMuscles(ctx, [{ ...lunge, primary: ['quads', 'neck'] }, { ...lunge, name: 'Bench Press' }]);
    const musclesOf = await muscleLookup(ctx);
    expect(musclesOf('zercher lunges')).toEqual({ primary: ['quads'], secondary: [] });
    expect(musclesOf('Bench Press')?.primary).toEqual(['chest']);
    expect(musclesOf('Garage Thing')).toBeUndefined();
    await wipeLocalData(ctx);
    expect((await muscleLookup(ctx))('Zercher Lunge')).toBeUndefined();
  });

  it('an exercise outside the catalogue gives and gets rest marks once its muscles are known', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'Zercher Lunge', 'barbell');
    const [we] = (await loadWorkout(ctx.db, w.id)).exercises;
    for (let i = 0; i < 2; i++) await ctx.db.run('UPDATE workout_set SET done = 1 WHERE id = ?', [await addSet(ctx, we.id, 60000)]);
    await finishWorkout(ctx, w.id);
    ctx.advance(DAY);
    const reason = async (text: string) => (await suggestWithRest(ctx, text))[0].rest?.reason;
    expect(await reason('leg press')).toBeUndefined();
    await saveMuscles(ctx, [lunge]);
    expect(await reason('leg press')).toBe('Quads: Zercher Lunge, yesterday');
    expect(await reason('zercher lunge')).toBe('Quads: Zercher Lunge, yesterday');
  });
});
