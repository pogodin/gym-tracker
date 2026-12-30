// Import (AC-5) together with sync (AC-2) and the order of exercises and sets (WR-5, WR-6).
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce } from './engine';
import { createTemplate, deleteTemplateForever, listTemplates, trashTemplate } from '../data/repos/templates';
import { addSet, addWorkoutExercise, finishWorkout, loadWorkout, removeSet, removeWorkoutExercise, setWarmups, startWorkout, updateSet } from '../data/repos/workouts';
import { beginEdit, endEdit } from '../data/repos/history';
import { exportAll, importAll } from '../data/repos/exportImport';
import { server } from './testing/twoPhones';

describe('import (AC-5) together with sync (AC-2) and exercise order (WR-6)', () => {
  // The file brings the program back on this phone. Sent with their old date, its versions
  // would lose to the server's newer "deleted" mark, and a second phone would get a program without content.
  it('a program deleted for ever and brought back by an import also comes back on a second phone', async () => {
    const send = (await server()).as('alice');
    const a = await testContext();
    const id = await createTemplate(a, 'Legs', [{ name: 'Squat' }]);
    const file = JSON.stringify(await exportAll(a));
    await syncOnce(a, send);
    a.advance(60_000);
    await trashTemplate(a, id);
    await deleteTemplateForever(a, id);
    await syncOnce(a, send);
    a.advance(60_000);
    await importAll(a, file);
    expect((await listTemplates(a)).map((t) => t.name)).toEqual(['Legs']);
    await syncOnce(a, send);
    await syncOnce(a, send);

    const b = await testContext();
    await syncOnce(b, send);
    expect((await listTemplates(b)).map((t) => t.name)).toEqual(['Legs']);
  });

  // The removed exercise comes back from the file with its old place, which an exercise added later has taken.
  it('after an import no two exercises of a workout share a position', async () => {
    const a = await testContext();
    const t = await createTemplate(a, 'Full', [{ name: 'Squat' }, { name: 'Row' }]);
    const w = await startWorkout(a, t);
    for (const e of w.exercises) await updateSet(a, await addSet(a, e.id, 50000), { reps: 5 });
    await finishWorkout(a, w.id);
    const file = JSON.stringify(await exportAll(a));
    a.advance(60_000);
    const v = await beginEdit(a, w.id);
    await removeWorkoutExercise(a, w.exercises[1].id); // Row goes
    await addWorkoutExercise(a, w.id, 'Plank');        // Plank takes its place, position 1
    await endEdit(a, w.id, v);
    await importAll(a, file);                          // AC-5: Row is in the file and returns; Plank is not and stays
    const after = await loadWorkout(a.db, w.id);
    expect(after.exercises.map((e) => e.exercise.name).sort()).toEqual(['Plank', 'Row', 'Squat']);
    expect(after.exercises.map((e) => e.position)).toEqual([0, 1, 2]); // WR-6
  });

  it('after an import no two working sets of an exercise share a number, and the newer set goes last', async () => {
    const a = await testContext();
    const t = await createTemplate(a, 'Full', [{ name: 'Squat' }]);
    const w = await startWorkout(a, t);
    const we = w.exercises[0].id;
    await updateSet(a, await addSet(a, we, 50000), { reps: 5 });
    const second = await addSet(a, we, 60000);
    await finishWorkout(a, w.id);
    const file = JSON.stringify(await exportAll(a));
    await removeSet(a, second);
    await addSet(a, we, 70000); // takes number 2
    await importAll(a, file);
    const sets = (await loadWorkout(a.db, w.id)).exercises[0].sets;
    expect(sets.map((s) => [s.setNumber, s.weightG])).toEqual([[1, 50000], [2, 60000], [3, 70000]]);
  });

  // Warm-up sets have numbers of their own, so set 1 of the warm-up and working set 1 do not share a place.
  it('after an import the sets of an exercise with warm-ups keep their numbers', async () => {
    const a = await testContext();
    const w = await startWorkout(a, await createTemplate(a, 'Full', [{ name: 'Squat' }]));
    const we = w.exercises[0].id;
    for (const weightG of [80000, 90000]) await updateSet(a, await addSet(a, we, weightG), { reps: 5 });
    await setWarmups(a, we, [{ weightG: 20000, reps: 10 }, { weightG: 40000, reps: 5 }, { weightG: 60000, reps: 3 }]);
    await finishWorkout(a, w.id);
    await importAll(a, JSON.stringify(await exportAll(a)));
    const { sets } = (await loadWorkout(a.db, w.id)).exercises[0];
    expect(sets.map((s) => [s.isWarmup ? 'warm-up' : 'working', s.setNumber, s.weightG])).toEqual([
      ['warm-up', 1, 20000], ['warm-up', 2, 40000], ['warm-up', 3, 60000], ['working', 1, 80000], ['working', 2, 90000]]);
  });
});
