import { describe, expect, it } from 'vitest';
import { testContext } from '../testing/testContext';
import {
  createTemplate, duplicateTemplate, getTemplate, listTemplates, listTemplateVersions, restoreTemplateVersion,
  saveTemplate, trashTemplate, describeChange,
} from './templates';
import {
  addSet, addWorkoutExercise, applyTemplateChoice, autoFinishIfIdle, cancelWorkout, finishWorkout, getActiveWorkout,
  loadWorkout, moveWorkoutExercise, previousSets, removeSet, removeWorkoutExercise, setWarmups, startWorkout, updateSet,
  workoutTemplateChanges,
} from './workouts';
import {
  beginEdit, changeWorkoutDate, deleteWorkoutForever, endEdit, listJournal, listTrash, listWorkoutVersions, purgeTrash,
  restoreWorkout, restoreWorkoutVersion, trashWorkout,
} from './history';
import { bestWeightSeries, exerciseHistory } from './progress';
import { getSettings, setSetting } from './settings';
import { suggestExercises, suggestForPicker, suggestWithRest, getOrCreateExercise, trainedSince } from './exercises';
import type { DataContext } from '../context';
import { previousForSet } from '../../domain/workoutRules';

const MIN = 60_000;

async function pushDay(ctx: DataContext) {
  return createTemplate(ctx, 'Push Day', [{ name: 'Bench Press', kind: 'barbell' }, { name: 'Overhead Press', kind: 'barbell' }]);
}

async function logOneWorkout(ctx: DataContext & { advance(ms: number): void }, templateId: string, weightG = 61235, reps = 8) {
  const w = await startWorkout(ctx, templateId);
  const setId = await addSet(ctx, w.exercises[0].id, weightG);
  await updateSet(ctx, setId, { reps });
  ctx.advance(30 * MIN);
  await finishWorkout(ctx, w.id);
  ctx.advance(24 * 60 * MIN);
  return w.id;
}

describe('recently trained (TP-7)', () => {
  it('counts working sets marked done in finished workouts since a moment', async () => {
    const ctx = await testContext();
    const start = ctx.now();
    const w = await startWorkout(ctx, await pushDay(ctx));
    const [bench, press] = w.exercises;
    for (const done of [1, 1, 0]) await ctx.db.run('UPDATE workout_set SET done = ? WHERE id = ?', [done, await addSet(ctx, bench.id, 60000)]);
    await setWarmups(ctx, bench.id, [{ weightG: 20000, reps: 10 }]);
    await addSet(ctx, press.id, 30000);
    expect(await trainedSince(ctx, 0)).toEqual([]); // not finished yet
    await finishWorkout(ctx, w.id);
    expect(await trainedSince(ctx, start)).toEqual([{ name: 'Bench Press', date: w.startedAt, sets: 2 }]);
    expect(await trainedSince(ctx, w.startedAt + 1)).toEqual([]);
    ctx.advance(24 * 60 * MIN);
    expect((await suggestWithRest(ctx, 'dumbbell fly'))[0]).toMatchObject({ name: 'Dumbbell Fly', rest: { level: 'rest', reason: 'Chest: Bench Press, yesterday' } });
    expect((await suggestWithRest(ctx, 'squat'))[0].rest).toBeUndefined();
    await trashWorkout(ctx, w.id);
    expect(await trainedSince(ctx, 0)).toEqual([]);
  });
});

describe('templates (TP)', () => {
  it('TP-1/TP-5 creates a template and reuses exercises case-insensitively', async () => {
    const ctx = await testContext();
    await pushDay(ctx);
    await createTemplate(ctx, 'Push B', [{ name: 'bench press' }]);
    const [a, b] = await listTemplates(ctx);
    expect(a.exercises[0].id).toBe(b.exercises[0].id);
    expect((await suggestExercises(ctx, 'pre')).map((e) => e.name)).toEqual(['Bench Press', 'Overhead Press']);
  });

  it('TP-3 each saved change is a version; restore makes a new version', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    expect(await saveTemplate(ctx, id, 'Push Day', [{ name: 'Bench Press' }, { name: 'Overhead Press' }])).toBeNull();
    await saveTemplate(ctx, id, 'Push Day', [{ name: 'Bench Press' }, { name: 'Dips', kind: 'bodyweight' }]);
    const versions = await listTemplateVersions(ctx, id);
    expect(versions.map((v) => [v.versionNo, v.changeNote])).toEqual([[2, 'added Dips, removed Overhead Press'], [1, 'created']]);
    await restoreTemplateVersion(ctx, id, 1);
    const t = await getTemplate(ctx, id);
    expect(t.versionNo).toBe(3);
    expect(t.exercises.map((e) => e.name)).toEqual(['Bench Press', 'Overhead Press']);
    expect((await listTemplateVersions(ctx, id))[0].changeNote).toBe('restored v1');
  });

  it('describes renames and reorders', () => {
    expect(describeChange({ name: 'A', names: ['x', 'y'] }, { name: 'B', names: ['y', 'x'] })).toBe('renamed to B, reordered');
  });

  it('TP-2 duplicate is independent', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const copy = await duplicateTemplate(ctx, id);
    await saveTemplate(ctx, copy, 'Push Day (copy)', [{ name: 'Bench Press' }]);
    expect((await getTemplate(ctx, id)).exercises).toHaveLength(2);
    expect((await getTemplate(ctx, copy)).name).toBe('Push Day (copy)');
  });

  it('TP-4 deleting a template keeps its workouts and their name', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    await logOneWorkout(ctx, id);
    await trashTemplate(ctx, id);
    expect(await listTemplates(ctx)).toEqual([]);
    const journal = await listJournal(ctx);
    expect(journal).toHaveLength(1);
    expect(journal[0].templateName).toBe('Push Day');
    expect((await listTrash(ctx)).map((t) => [t.kind, t.title])).toEqual([['template', 'Push Day']]);
  });
  it('TP-6 suggests the user\'s exercises first, then the catalogue, without offering one exercise twice', async () => {
    const ctx = await testContext();
    expect((await suggestForPicker(ctx, 'leg press'))[0]).toEqual({ name: 'Leg Press', kind: 'dumbbell_machine', label: 'Machine', own: false });
    await ctx.db.transaction((tx) => getOrCreateExercise(ctx, tx, 'bench press'));
    await ctx.db.transaction((tx) => getOrCreateExercise(ctx, tx, 'OHP'));
    const bench = await suggestForPicker(ctx, 'bench');
    expect(bench.map((s) => [s.name, s.own])).toEqual([['bench press', true], ['Bench Dip', false], ['Dumbbell Bench Press', false], ['Incline Bench Press', false], ['Close-Grip Bench Press', false]]);
    const overhead = (await suggestForPicker(ctx, 'overhead press')).map((s) => s.name);
    expect(overhead[0]).toBe('OHP');
    expect(overhead).not.toContain('Overhead Press');
  });
});

describe('workouts (WR)', () => {
  it('WR-2 then WR-1: first workout has template exercises without sets, the next copies sets', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const first = await startWorkout(ctx, id);
    expect(first.exercises.map((e) => [e.exercise.name, e.sets.length])).toEqual([['Bench Press', 0], ['Overhead Press', 0]]);
    await cancelWorkout(ctx, first.id);
    await logOneWorkout(ctx, id);
    const next = await startWorkout(ctx, id);
    expect(next.exercises[0].sets.map((s) => [s.setNumber, s.weightG, s.reps, s.done])).toEqual([[1, 61235, 8, false]]);
  });

  it('WR-3/WR-7 empty workout; WR-8 resumes instead of duplicating', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    expect(w.exercises).toEqual([]);
    expect((await startWorkout(ctx, null)).id).toBe(w.id);
    expect((await getActiveWorkout(ctx))?.id).toBe(w.id);
  });

  it('WR-4/WR-5 new set takes the last weight and the next number', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const we = await addWorkoutExercise(ctx, w.id, 'Squat');
    await addSet(ctx, we, 100000);
    await addSet(ctx, we);
    const sets = (await loadWorkout(ctx.db, w.id)).exercises[0].sets;
    expect(sets.map((s) => [s.setNumber, s.weightG])).toEqual([[1, 100000], [2, 100000]]);
  });

  it('WR-10/WR-6 reorder and remove keep positions 0..n-1', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    for (const n of ['A', 'B', 'C']) await addWorkoutExercise(ctx, w.id, n);
    await moveWorkoutExercise(ctx, w.id, 2, 0);
    let loaded = await loadWorkout(ctx.db, w.id);
    expect(loaded.exercises.map((e) => [e.exercise.name, e.position])).toEqual([['C', 0], ['A', 1], ['B', 2]]);
    await removeWorkoutExercise(ctx, loaded.exercises[1].id);
    loaded = await loadWorkout(ctx.db, w.id);
    expect(loaded.exercises.map((e) => [e.exercise.name, e.position])).toEqual([['C', 0], ['B', 1]]);
  });

  it('WR-17 warm-ups go before working sets and do not affect numbering', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const we = await addWorkoutExercise(ctx, w.id, 'Squat');
    await addSet(ctx, we, 102058);
    await setWarmups(ctx, we, [{ weightG: 20412, reps: 10 }, { weightG: 49895, reps: 5 }]);
    await addSet(ctx, we);
    const sets = (await loadWorkout(ctx.db, w.id)).exercises[0].sets;
    expect(sets.map((s) => [s.isWarmup, s.setNumber, s.weightG])).toEqual([
      [true, 1, 20412], [true, 2, 49895], [false, 1, 102058], [false, 2, 102058]]);
  });

  it('WR-9 previous sets come from the last finished workout with that exercise', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    await logOneWorkout(ctx, id, 61235, 8);
    const w = await startWorkout(ctx, id);
    const prev = await previousSets(ctx, w.exercises.map((e) => e.exercise.id), w.id);
    expect(prev.get(w.exercises[0].exercise.id)?.map((s) => [s.weightG, s.reps])).toEqual([[61235, 8]]);
    expect(prev.get(w.exercises[1].exercise.id) ?? []).toEqual([]);
  });

  /** Bench Press outside the template: 3 sets with their own weight and 5, 4, 3 reps. */
  async function benchFiveFourThree(ctx: Awaited<ReturnType<typeof testContext>>) {
    const w = await startWorkout(ctx, null);
    const we = await addWorkoutExercise(ctx, w.id, 'Bench Press', 'barbell');
    for (const s of (await loadWorkout(ctx.db, w.id)).exercises[0].sets) await removeSet(ctx, s.id);
    for (const [weightG, reps] of [[100000, 5], [100000, 4], [90000, 3]]) {
      await updateSet(ctx, await addSet(ctx, we, weightG), { reps });
    }
    ctx.advance(30 * MIN);
    await finishWorkout(ctx, w.id);
    ctx.advance(24 * 60 * MIN);
    return w.id;
  }
  const rowsOf = async (ctx: DataContext, workoutId: string, i = 0) =>
    (await loadWorkout(ctx.db, workoutId)).exercises[i].sets.map((s) => [s.setNumber, s.weightG, s.reps, s.done]);
  const suggested = [[1, 100000, 5, false], [2, 100000, 4, false], [3, 90000, 3, false]];

  it('WR-1 an exercise added by hand arrives with the weight and reps of each set from last time', async () => {
    const ctx = await testContext();
    const past = await benchFiveFourThree(ctx);
    const w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'bench press');
    await addWorkoutExercise(ctx, w.id, 'Squat', 'barbell');
    expect(await rowsOf(ctx, w.id)).toEqual(suggested);
    expect(await rowsOf(ctx, w.id, 1)).toEqual([]); // never done before

    // Adding an exercise while editing a finished workout suggests nothing.
    await addWorkoutExercise(ctx, past, 'Bench Press');
    expect(await rowsOf(ctx, past, 1)).toEqual([]);
  });

  it('WR-1 a template takes the sets from the last time the exercise was done, even in another workout', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    await logOneWorkout(ctx, id, 61235, 8);
    await benchFiveFourThree(ctx);
    const w = await startWorkout(ctx, id);
    expect(await rowsOf(ctx, w.id)).toEqual(suggested);
  });

  it('WR-9 changing a suggested set leaves last time as it was', async () => {
    const ctx = await testContext();
    await benchFiveFourThree(ctx);
    const w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'Bench Press');
    const { exercise, sets } = (await loadWorkout(ctx.db, w.id)).exercises[0];
    await updateSet(ctx, sets[0].id, { weightG: 110000, reps: 2 });
    expect((await previousSets(ctx, [exercise.id], w.id)).get(exercise.id)?.map((s) => [s.weightG, s.reps]))
      .toEqual([[100000, 5], [100000, 4], [90000, 3]]);
  });

  it('WR-1 a skipped set is offered again; only removing a set changes the count', async () => {
    const ctx = await testContext();
    const past = await benchFiveFourThree(ctx);
    let w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'Bench Press');
    let ex = (await loadWorkout(ctx.db, w.id)).exercises[0];
    await updateSet(ctx, ex.sets[0].id, { reps: 6 }); // sets 2 and 3 skipped
    await finishWorkout(ctx, w.id);
    ctx.advance(24 * 60 * MIN);

    w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'Bench Press');
    expect(await rowsOf(ctx, w.id)).toEqual([[1, 100000, 6, false], [2, 100000, 4, false], [3, 90000, 3, false]]);
    ex = (await loadWorkout(ctx.db, w.id)).exercises[0];
    const previous = (await previousSets(ctx, [ex.exercise.id], w.id)).get(ex.exercise.id)!;
    expect(ex.sets.map((s) => previousForSet(s, previous)?.reps)).toEqual([6, undefined, undefined]);
    await removeSet(ctx, ex.sets[2].id);
    await updateSet(ctx, ex.sets[0].id, { reps: 6 });
    await finishWorkout(ctx, w.id);
    ctx.advance(24 * 60 * MIN);

    w = await startWorkout(ctx, null);
    await addWorkoutExercise(ctx, w.id, 'Bench Press');
    expect(await rowsOf(ctx, w.id)).toHaveLength(2);
    expect(await rowsOf(ctx, past)).toHaveLength(3);
  });

  it('WR-10 entering reps marks a set done, emptying them or typing 0 clears it; a new weight alone does not', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const s = await addSet(ctx, await addWorkoutExercise(ctx, w.id, 'Squat', 'barbell'), 100000);
    const done = async () => (await rowsOf(ctx, w.id))[0][3];
    await updateSet(ctx, s, { weightG: 110000 });
    expect(await done()).toBe(false);
    await updateSet(ctx, s, { reps: 5 });
    expect(await done()).toBe(true);
    await updateSet(ctx, s, { weightG: 120000 });
    expect(await done()).toBe(true);
    for (const reps of [0, null]) {
      await updateSet(ctx, s, { reps });
      expect(await done()).toBe(false);
    }
  });

  it('WR-22/WR-1 a suggestion that was filled in and emptied again is kept as a suggestion', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const s = await addSet(ctx, await addWorkoutExercise(ctx, w.id, 'Squat', 'barbell'), 100000);
    await updateSet(ctx, s, { reps: 5 });
    await updateSet(ctx, s, { reps: 5, done: false });
    expect((await loadWorkout(ctx.db, w.id)).exercises[0].sets[0]).toMatchObject({ reps: 5, done: false });
  });

  it('WR-12 detects template changes and applies each answer', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const w = await startWorkout(ctx, id);
    await addWorkoutExercise(ctx, w.id, 'Dips', 'bodyweight');
    await removeWorkoutExercise(ctx, w.exercises[1].id);
    const loaded = await loadWorkout(ctx.db, w.id);
    expect(await workoutTemplateChanges(ctx, loaded)).toEqual({ added: ['Dips'], removed: ['Overhead Press'] });

    await applyTemplateChoice(ctx, loaded, 'once');
    expect((await getTemplate(ctx, id)).versionNo).toBe(1);
    await applyTemplateChoice(ctx, loaded, 'update');
    expect((await getTemplate(ctx, id)).exercises.map((e) => e.name)).toEqual(['Bench Press', 'Dips']);
    await applyTemplateChoice(ctx, loaded, 'new', 'Push B');
    expect((await listTemplates(ctx)).map((t) => t.name)).toEqual(['Push B', 'Push Day']);
    expect((await loadWorkout(ctx.db, w.id)).templateName).toBe('Push B');
  });

  it('WR-11 bodyweight sets need no weight (added weight is optional); timed sets record a duration instead of reps', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const dips = await addWorkoutExercise(ctx, w.id, 'Dips', 'bodyweight');
    const plank = await addWorkoutExercise(ctx, w.id, 'Plank', 'timed');
    const plain = await addSet(ctx, dips);
    await updateSet(ctx, plain, { reps: 12 });
    const weighted = await addSet(ctx, dips, 11340);
    await updateSet(ctx, weighted, { reps: 8 });
    const hold = await addSet(ctx, plank);
    await updateSet(ctx, hold, { durationS: 90 });
    await finishWorkout(ctx, w.id);

    const saved = await loadWorkout(ctx.db, w.id);
    expect(saved.exercises.map((e) => e.exercise.kind)).toEqual(['bodyweight', 'timed']);
    expect(saved.exercises[0].sets.map((x) => [x.weightG, x.reps, x.durationS])).toEqual([[null, 12, null], [11340, 8, null]]);
    expect(saved.exercises[1].sets.map((x) => [x.weightG, x.reps, x.durationS])).toEqual([[null, null, 90]]);
  });

  it('WR-19 finish records duration; cancel sends to the trash', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    ctx.advance(45 * MIN);
    await finishWorkout(ctx, w.id);
    const done = await loadWorkout(ctx.db, w.id);
    expect(done.finishedAt! - done.startedAt).toBe(45 * MIN);
    const c = await startWorkout(ctx, null);
    await cancelWorkout(ctx, c.id);
    expect(await getActiveWorkout(ctx)).toBeNull();
    expect((await listTrash(ctx)).map((t) => t.reason)).toEqual(['cancelled']);
  });

  it('WR-20 auto-finishes after 20 idle minutes at the last activity time', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const we = await addWorkoutExercise(ctx, w.id, 'Squat');
    const lastActivity = ctx.now();
    await addSet(ctx, we, 100000);
    ctx.advance(19 * MIN);
    expect(await autoFinishIfIdle(ctx)).toBeNull();
    ctx.advance(MIN);
    expect(await autoFinishIfIdle(ctx)).toBe(w.id);
    const done = await loadWorkout(ctx.db, w.id);
    expect([done.finishReason, done.finishedAt, done.exercises[0].sets.length]).toEqual(['auto_inactive', lastActivity, 1]);
  });

  it.each([{ reps: 5 }, { weightG: 105000 }])('WR-20 entering a number is activity: %o keeps the workout open for 20 more minutes', async (entered) => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, null);
    const set = await addSet(ctx, await addWorkoutExercise(ctx, w.id, 'Squat'), 100000);
    ctx.advance(15 * MIN);
    await updateSet(ctx, set, entered);
    const lastActivity = ctx.now();
    ctx.advance(15 * MIN); // half an hour after the set was added
    expect(await autoFinishIfIdle(ctx)).toBeNull();
    expect((await getActiveWorkout(ctx))?.id).toBe(w.id);
    ctx.advance(5 * MIN);
    expect(await autoFinishIfIdle(ctx)).toBe(w.id);
    expect((await loadWorkout(ctx.db, w.id)).finishedAt).toBe(lastActivity);
  });
});

describe('history and trash (HI)', () => {
  it('HI-1 journal lists finished workouts newest first with date, template name, exercises and set count', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const first = await logOneWorkout(ctx, id);
    const second = await logOneWorkout(ctx, id);
    await startWorkout(ctx, id); // an unfinished workout is not in the journal
    const journal = await listJournal(ctx);
    expect(journal.map((j) => j.id)).toEqual([second, first]);
    expect(journal[1].templateName).toBe('Push Day');
    expect(journal[1].exerciseNames).toEqual(['Bench Press', 'Overhead Press']);
    expect(journal[1].setCount).toBe(1);
    expect(journal[1].finishedAt - journal[1].startedAt).toBe(30 * MIN);
    expect(journal.every((j) => !j.edited)).toBe(true);
  });

  it('HI-2/HI-3 edits keep the previous version; no-op edits leave no version', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const wid = await logOneWorkout(ctx, id);

    const noop = await beginEdit(ctx, wid);
    await endEdit(ctx, wid, noop);
    expect(await listWorkoutVersions(ctx, wid)).toEqual([]);
    expect((await listJournal(ctx))[0].edited).toBe(false);

    const token = await beginEdit(ctx, wid);
    const set = (await loadWorkout(ctx.db, wid)).exercises[0].sets[0];
    await updateSet(ctx, set.id, { reps: 10 });
    await endEdit(ctx, wid, token);
    expect((await listJournal(ctx))[0].edited).toBe(true);
    const versions = await listWorkoutVersions(ctx, wid);
    expect(versions.map((v) => v.snapshot.exercises[0].sets[0].reps)).toEqual([8]);

    await restoreWorkoutVersion(ctx, wid, 1);
    expect((await loadWorkout(ctx.db, wid)).exercises[0].sets[0].reps).toBe(8);
    expect((await listWorkoutVersions(ctx, wid)).map((v) => v.versionNo)).toEqual([2, 1]);
  });

  it('HI-2 change date keeps duration', async () => {
    const ctx = await testContext();
    const wid = await logOneWorkout(ctx, await pushDay(ctx));
    const before = await loadWorkout(ctx.db, wid);
    await changeWorkoutDate(ctx, wid, before.startedAt - 3 * 24 * 60 * MIN);
    const after = await loadWorkout(ctx.db, wid);
    expect(after.finishedAt! - after.startedAt).toBe(before.finishedAt! - before.startedAt);
  });

  it('HI-3 restoring a version brings back the date the workout had', async () => {
    const ctx = await testContext();
    const wid = await logOneWorkout(ctx, await pushDay(ctx));
    const { startedAt, finishedAt } = await loadWorkout(ctx.db, wid);
    const token = await beginEdit(ctx, wid);
    await changeWorkoutDate(ctx, wid, startedAt - 3 * 24 * 60 * MIN);
    await endEdit(ctx, wid, token);
    expect((await loadWorkout(ctx.db, wid)).startedAt).toBe(startedAt - 3 * 24 * 60 * MIN);
    await restoreWorkoutVersion(ctx, wid, 1);
    expect(await loadWorkout(ctx.db, wid)).toMatchObject({ startedAt, finishedAt });
  });

  it('HI-4/HI-5 trash, restore, delete forever, 30-day purge', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const a = await logOneWorkout(ctx, id);
    const b = await logOneWorkout(ctx, id);
    await trashWorkout(ctx, a);
    expect((await listJournal(ctx)).map((j) => j.id)).toEqual([b]);
    await restoreWorkout(ctx, a);
    expect(await listJournal(ctx)).toHaveLength(2);

    await trashWorkout(ctx, a);
    await deleteWorkoutForever(ctx, a);
    expect(await listTrash(ctx)).toEqual([]);

    await trashWorkout(ctx, b);
    ctx.advance(29 * 24 * 60 * MIN);
    expect(await purgeTrash(ctx)).toBe(0);
    ctx.advance(2 * 24 * 60 * MIN);
    expect(await purgeTrash(ctx)).toBe(1);
    expect(await listTrash(ctx)).toEqual([]);
  });
});

describe('progress (PR) and settings (AC)', () => {
  it('PR-1/PR-4 best working weight per workout, no warm-ups, no trashed workouts', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    await logOneWorkout(ctx, id, 61235);
    const w2 = await startWorkout(ctx, id);
    const we = w2.exercises[0].id;
    await setWarmups(ctx, we, [{ weightG: 200000, reps: 1 }]);
    await updateSet(ctx, w2.exercises[0].sets[0].id, { weightG: 63503, reps: 8 });
    await finishWorkout(ctx, w2.id);
    ctx.advance(24 * 60 * MIN);
    const w3 = await logOneWorkout(ctx, id, 90000);
    await trashWorkout(ctx, w3);
    const exerciseId = w2.exercises[0].exercise.id;
    expect((await bestWeightSeries(ctx, exerciseId)).map((p) => p.bestG)).toEqual([61235, 63503]);
    expect((await exerciseHistory(ctx, exerciseId)).map((h) => h.sets.length)).toEqual([1, 1]);
  });

  it('PR-1/PR-4 the heaviest of several sets counts, a warm-up never does', async () => {
    const ctx = await testContext();
    const w = await startWorkout(ctx, await pushDay(ctx));
    const [bench] = w.exercises;
    for (const weightG of [50000, 70000, 60000]) await updateSet(ctx, await addSet(ctx, bench.id, weightG), { reps: 5 });
    await setWarmups(ctx, bench.id, [{ weightG: 90000, reps: 1 }]);
    const warmup = (await loadWorkout(ctx.db, w.id)).exercises[0].sets[0];
    await updateSet(ctx, warmup.id, { reps: 1 });
    await finishWorkout(ctx, w.id);
    expect((await bestWeightSeries(ctx, bench.exercise.id)).map((p) => p.bestG)).toEqual([70000]);
  });

  it('PR-1/HI-1/WR-9 only done sets count: a suggested set, or one with only a weight typed, is not a result', async () => {
    const ctx = await testContext();
    const id = await pushDay(ctx);
    const first = await logOneWorkout(ctx, id, 61235, 8);
    // Second workout: the set is pre-filled from the first one and a heavier weight is typed, but no reps are entered.
    const w2 = await startWorkout(ctx, id);
    expect(w2.exercises[0].sets.map((s) => [s.weightG, s.done])).toEqual([[61235, false]]);
    const typed = await addSet(ctx, w2.exercises[0].id, 100000);
    await finishWorkout(ctx, w2.id);
    ctx.advance(24 * 60 * MIN);
    const exerciseId = w2.exercises[0].exercise.id;

    expect((await bestWeightSeries(ctx, exerciseId)).map((p) => [p.workoutId, p.bestG])).toEqual([[first, 61235]]);
    expect((await exerciseHistory(ctx, exerciseId)).map((h) => h.workoutId)).toEqual([first]);
    expect((await listJournal(ctx)).map((j) => [j.id, j.setCount])).toEqual([[w2.id, 0], [first, 1]]);
    // The sets are still stored as entered (WR-20) and shown in the workout's details.
    expect((await loadWorkout(ctx.db, w2.id)).exercises[0].sets).toHaveLength(2);

    // "Previous" for the next workout comes from the last workout where the exercise was really done.
    const w3 = await startWorkout(ctx, id);
    const prev = await previousSets(ctx, [exerciseId], w3.id);
    expect(prev.get(exerciseId)?.map((s) => [s.weightG, s.reps])).toEqual([[61235, 8]]);

    // Entering its reps afterwards (editing the past workout) makes it count.
    await updateSet(ctx, typed, { reps: 5 });
    expect((await bestWeightSeries(ctx, exerciseId)).map((p) => p.bestG)).toEqual([61235, 100000]);
    expect((await listJournal(ctx)).find((j) => j.id === w2.id)?.setCount).toBe(1);
  });

  it('AC-3 lb by default; settings persist', async () => {
    const ctx = await testContext();
    expect((await getSettings(ctx)).unit).toBe('lb');
    await setSetting(ctx, 'unit', 'kg');
    expect((await getSettings(ctx)).unit).toBe('kg');
  });

  it('AC-4 theme follows the phone by default; the choice persists', async () => {
    const ctx = await testContext();
    expect((await getSettings(ctx)).theme).toBe('system');
    await setSetting(ctx, 'theme', 'dark');
    expect((await getSettings(ctx)).theme).toBe('dark');
  });

  it('AC-8 bar weight and available plates are editable per unit and persist', async () => {
    const ctx = await testContext();
    const before = await getSettings(ctx);
    expect(before.plates.lb).toEqual({ bar: 45, plates: [45, 35, 25, 10, 5, 2.5] });
    expect(before.plates.kg).toEqual({ bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] });
    await setSetting(ctx, 'plates', { ...before.plates, lb: { bar: 35, plates: [45, 25, 10] } });
    const after = await getSettings(ctx);
    expect(after.plates.lb).toEqual({ bar: 35, plates: [45, 25, 10] });
    expect(after.plates.kg).toEqual(before.plates.kg);
  });

  it('every write lands in the sync outbox', async () => {
    const ctx = await testContext();
    await pushDay(ctx);
    const rows = await ctx.db.all<{ entity: string }>('SELECT DISTINCT entity FROM sync_outbox ORDER BY entity');
    expect(rows.map((r) => r.entity)).toEqual(['exercise', 'template', 'template_version']);
  });
});

describe('export / import (AC-5)', () => {
  it('round-trips all data into a fresh install', async () => {
    const a = await testContext();
    const id = await pushDay(a);
    await logOneWorkout(a, id);
    const { exportAll, importAll } = await import('./exportImport');
    const file = JSON.stringify(await exportAll(a));
    const b = await testContext();
    await importAll(b, file);
    expect((await listJournal(b)).map((j) => [j.templateName, j.setCount])).toEqual([['Push Day', 1]]);
    expect((await listTemplates(b)).map((t) => t.exercises.length)).toEqual([2]);
  });

  it('importing over existing data keeps what the file does not have', async () => {
    const { exportAll, importAll } = await import('./exportImport');
    const a = await testContext();
    const w = await startWorkout(a, await pushDay(a));
    await addSet(a, w.exercises[0].id, 60000);
    const file = JSON.stringify(await exportAll(a));
    a.advance(1000);
    await addSet(a, w.exercises[0].id, 70000); // logged after the export
    await a.db.run('DELETE FROM sync_outbox');
    await importAll(a, file);
    const weights = (await loadWorkout(a.db, w.id)).exercises[0].sets.map((s) => s.weightG);
    expect(weights).toContain(60000);
    expect(weights).toContain(70000);
    const queued = await a.db.all<{ entity: string }>('SELECT DISTINCT entity FROM sync_outbox');
    expect(queued.map((q) => q.entity)).toContain('workout_set');
  });

  it('importing on a phone that already has the same exercises reuses them', async () => {
    const { exportAll, importAll } = await import('./exportImport');
    const a = await testContext();
    await logOneWorkout(a, await pushDay(a));
    const b = await testContext();
    await logOneWorkout(b, await pushDay(b));
    await importAll(b, JSON.stringify(await exportAll(a)));
    const names = (await b.db.all<{ name: string }>('SELECT name FROM exercise WHERE deleted_at IS NULL')).map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(await listJournal(b)).toHaveLength(2);
    expect(await b.db.all('PRAGMA foreign_key_check')).toEqual([]);
    const versions = await b.db.all<{ version_no: number }>('SELECT version_no FROM template_version');
    expect(versions.every((v) => v.version_no > 0)).toBe(true);
  });

  it('an imported template keeps its exercises when the phone already has them under another id', async () => {
    const { exportAll, importAll } = await import('./exportImport');
    const a = await testContext();
    const pull = await createTemplate(a, 'Pull Day', [{ name: 'Deadlift' }, { name: 'Curl' }]);
    const b = await testContext();
    await createTemplate(b, 'Mine', [{ name: 'curl' }]);
    await importAll(b, JSON.stringify(await exportAll(a)));
    expect((await getTemplate(b, pull)).exercises.map((e) => e.name)).toEqual(['Deadlift', 'curl']);
    const started = await startWorkout(b, pull);
    expect(started.exercises.map((e) => e.exercise.name)).toEqual(['Deadlift', 'curl']);
  });

  it('imports the pre-spec app export (weights in lb)', async () => {
    const ctx = await testContext();
    const { importAll } = await import('./exportImport');
    await importAll(ctx, JSON.stringify({
      version: 1, exportedAt: 0,
      templates: [{ id: 1, name: 'Day A', createdAt: 0, updatedAt: 0, exercises: [{ id: 1, name: 'Squat', orderIndex: 0 }] }],
      sessions: [{ id: 1, templateId: 1, startedAt: 1000, completedAt: 2000, exercises: [{ id: 1, name: 'Squat', orderIndex: 0, sets: [{ id: 1, setNumber: 1, weight: 135, reps: 5, completed: true }] }] }],
    }));
    const [j] = await listJournal(ctx);
    const w = await loadWorkout(ctx.db, j.id);
    expect([j.templateName, w.exercises[0].sets[0].weightG]).toEqual(['Day A', 61235]);
  });

  it('rejects other files and changes nothing', async () => {
    const ctx = await testContext();
    const { importAll } = await import('./exportImport');
    await expect(importAll(ctx, '{"hello":1}')).rejects.toThrow('not a Gym Tracker export');
  });
});
