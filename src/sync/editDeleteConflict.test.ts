// AC-2 when one phone deletes something for good and another, not synced yet, edits it or a part of it. The deletion
// wins, every phone goes on syncing, and a new phone gets the same data (issue #125).
import { describe, expect, it } from 'vitest';
import type { DataContext } from '../data/context';
import { testContext } from '../data/testing/testContext';
import { syncOnce, type Transport } from './engine';
import { createTemplate, deleteTemplateForever, listTemplates, listTemplateVersions, saveTemplate, trashTemplate } from '../data/repos/templates';
import { addSet, addWorkoutExercise, finishWorkout, loadWorkout, removeWorkoutExercise, startWorkout, updateSet } from '../data/repos/workouts';
import { beginEdit, deleteWorkoutForever, endEdit, listJournal, restoreWorkout, restoreWorkoutVersion, trashWorkout } from '../data/repos/history';
import { exportAll, importAll } from '../data/repos/exportImport';
import { setSetting } from '../data/repos/settings';
import { dump, server, type Device } from './testing/twoPhones';

/** Two phones of one person, both holding one finished workout (Squat 1x5, Curl 1x5) of the program "Legs". */
async function twoPhones() {
  const send = (await server()).as('alice');
  const a = await testContext();
  const b = await testContext();
  const template = await createTemplate(a, 'Legs', [{ name: 'Squat' }, { name: 'Curl' }]);
  const w = await startWorkout(a, template);
  const squatSet = await addSet(a, w.exercises[0].id, 100000);
  await updateSet(a, squatSet, { reps: 5 });
  await updateSet(a, await addSet(a, w.exercises[1].id, 20000), { reps: 5 });
  await finishWorkout(a, w.id);
  await syncOnce(a, send);
  await syncOnce(b, send);
  const minute = () => { a.advance(60_000); b.advance(60_000); };
  minute();
  return { send, a, b, template, w, squatSet, minute };
}

/** Both phones sync a few times, then a new phone signs in. Every one of them must manage. */
async function everybodySyncs(send: Transport, a: Device, b: Device): Promise<DataContext> {
  const failures: string[] = [];
  const sync = async (who: string, ctx: DataContext) => { try { await syncOnce(ctx, send); } catch (e) { failures.push(`${who}: ${String(e)}`); } };
  for (let i = 0; i < 3; i++) { await sync('phone A', a); await sync('phone B', b); }
  const fresh = await testContext();
  await sync('new phone', fresh);
  expect([...new Set(failures)]).toEqual([]);
  return fresh;
}

describe('a deletion on one phone and an edit on another (AC-2)', () => {
  it('A removes an exercise from a past workout; B, not synced yet, then corrects a set of that exercise', async () => {
    const { send, a, b, w, squatSet, minute } = await twoPhones();
    await removeWorkoutExercise(a, w.exercises[0].id);
    await syncOnce(a, send);
    minute();
    await updateSet(b, squatSet, { reps: 6 });
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect((await loadWorkout(phone.db, w.id)).exercises.map((e) => e.exercise.name)).toEqual(['Curl']);
  });

  it('B edits a program offline; A then deletes that program for ever and syncs first', async () => {
    const { send, a, b, template, minute } = await twoPhones();
    await saveTemplate(b, template, 'Legs 2', [{ name: 'Squat' }]);
    minute();
    await trashTemplate(a, template);
    await deleteTemplateForever(a, template);
    await syncOnce(a, send);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect(await listTemplates(phone)).toEqual([]);
  });

  it('B edits a past workout offline; A then deletes that workout for ever and syncs first', async () => {
    const { send, a, b, w, squatSet, minute } = await twoPhones();
    const v = await beginEdit(b, w.id);
    await updateSet(b, squatSet, { reps: 7 });
    await endEdit(b, w.id, v);
    minute();
    await trashWorkout(a, w.id);
    await deleteWorkoutForever(a, w.id);
    await syncOnce(a, send);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect(await listJournal(phone)).toEqual([]);
  });

  it('A deletes a workout for ever and syncs; B, not synced yet, then edits it', async () => {
    const { send, a, b, w, squatSet, minute } = await twoPhones();
    await trashWorkout(a, w.id);
    await deleteWorkoutForever(a, w.id);
    await syncOnce(a, send);
    minute();
    const v = await beginEdit(b, w.id);
    await updateSet(b, squatSet, { reps: 7 });
    await endEdit(b, w.id, v);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect(await listJournal(phone)).toEqual([]);
  });

  it('A restores an earlier version of a workout; B, not synced yet, then corrects a set of it', async () => {
    const { send, a, b, w, squatSet, minute } = await twoPhones();
    const v = await beginEdit(a, w.id);
    await updateSet(a, squatSet, { reps: 9 });
    await endEdit(a, w.id, v);
    await syncOnce(a, send);
    await syncOnce(b, send);
    minute();
    await restoreWorkoutVersion(a, w.id, 1);
    await syncOnce(a, send);
    minute();
    const v2 = await beginEdit(b, w.id);
    await updateSet(b, squatSet, { reps: 3 });
    await endEdit(b, w.id, v2);
    await everybodySyncs(send, a, b);
  });

  it('A deletes a workout for ever; B, not synced yet, takes it out of the trash: it stays deleted', async () => {
    const { send, a, b, w, minute } = await twoPhones();
    await trashWorkout(a, w.id);
    await syncOnce(a, send);
    await syncOnce(b, send);
    minute();
    await deleteWorkoutForever(a, w.id);
    await syncOnce(a, send);
    minute();
    await restoreWorkout(b, w.id);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect(await listJournal(phone)).toEqual([]);
  });

  it('a set that B adds to an exercise which A has removed goes with the exercise', async () => {
    const { send, a, b, w, minute } = await twoPhones();
    await updateSet(b, await addSet(b, w.exercises[0].id, 90000), { reps: 4 });
    await syncOnce(b, send); // the server gets the new set before it hears of the removal
    minute();
    await removeWorkoutExercise(a, w.exercises[0].id);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect(await phone.db.all('SELECT id FROM workout_set')).toHaveLength(1);
  });

  it('an import brings a workout back although the news of its deletion arrives while the import waits to be sent', async () => {
    const { send, a, b, w, minute } = await twoPhones();
    const file = JSON.stringify(await exportAll(b));
    await trashWorkout(a, w.id);
    await deleteWorkoutForever(a, w.id);
    await syncOnce(a, send);
    minute();
    for (let i = 0; i < 500; i++) await setSetting(b, 'unit', i % 2 ? 'lb' : 'kg'); // fills the first batch on its own
    await importAll(b, file);
    const fresh = await everybodySyncs(send, a, b);
    for (const phone of [a, b, fresh]) expect((await loadWorkout(phone.db, w.id)).exercises.flatMap((e) => e.sets)).toHaveLength(2);
  });

  // Issue #135, found by the nightly random tests. B drops the workout together with what it added to it, and must say so:
  // otherwise the added rows stay on the server, and the import gives them to every phone except B.
  it('an exercise and a set that B adds to a workout A deleted for good do not return on A alone when A imports the workout back', async () => {
    const { send, a, b, w, minute } = await twoPhones();
    const file = JSON.stringify(await exportAll(a));
    await trashWorkout(a, w.id);
    await deleteWorkoutForever(a, w.id);
    await syncOnce(a, send);
    minute();
    await addWorkoutExercise(b, w.id, 'Plank');
    const plank = (await loadWorkout(b.db, w.id)).exercises[2];
    await addSet(b, plank.id, 30000);
    minute();
    await importAll(a, file);
    await syncOnce(b, send); // sends Plank and hears of the deletion
    const fresh = await everybodySyncs(send, a, b);
    expect(await dump(a)).toEqual(await dump(b));
    expect(await dump(fresh)).toEqual(await dump(a));
    expect((await loadWorkout(a.db, w.id)).exercises.map((e) => e.exercise.name)).toEqual(['Squat', 'Curl']);
  });

  // The clocks of two phones differ by minutes. A rule that compares times must not depend on whose clock is behind.
  describe('when the clock of one phone is ten minutes behind', () => {
    const phones = async () => {
      const send = (await server()).as('alice');
      const ahead = await testContext(Date.UTC(2026, 11, 20, 10, 10));
      const behind = await testContext(Date.UTC(2026, 11, 20, 10));
      return { send, ahead, behind };
    };

    it('"Delete forever" on that phone still wins over an edit made on the other one', async () => {
      const { send, ahead, behind } = await phones();
      const id = await createTemplate(behind, 'Legs', [{ name: 'Squat' }]);
      await syncOnce(behind, send);
      await syncOnce(ahead, send);
      await saveTemplate(ahead, id, 'Legs and back', [{ name: 'Squat' }, { name: 'Row' }]);
      await trashTemplate(behind, id);
      await deleteTemplateForever(behind, id);
      await syncOnce(ahead, send);
      for (let i = 0; i < 2; i++) { await syncOnce(behind, send); await syncOnce(ahead, send); }
      expect(await dump(behind)).toEqual(await dump(ahead));
      expect(await ahead.db.all('SELECT id FROM template')).toEqual([]);
    });

    it('an import on that phone still brings back what the other one deleted, with every version', async () => {
      const { send, ahead, behind } = await phones();
      const id = await createTemplate(behind, 'Legs', [{ name: 'Squat' }]);
      await saveTemplate(behind, id, 'Legs', [{ name: 'Squat' }, { name: 'Row' }]);
      const file = JSON.stringify(await exportAll(behind));
      await syncOnce(behind, send);
      await syncOnce(ahead, send);
      await trashTemplate(ahead, id);
      await deleteTemplateForever(ahead, id);
      await syncOnce(ahead, send);
      await importAll(behind, file); // this phone has not heard of the deletion yet
      for (let i = 0; i < 3; i++) { await syncOnce(behind, send); await syncOnce(ahead, send); }
      expect(await dump(ahead)).toEqual(await dump(behind));
      expect((await listTemplateVersions(ahead, id)).map((v) => v.versionNo)).toEqual([2, 1]);
    });
  });
});
