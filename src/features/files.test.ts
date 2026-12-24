// AC-5: what the export writes is what the import reads.
import { beforeEach, expect, it, vi } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { createTemplate, listTemplates } from '../data/repos/templates';
import { beginEdit, endEdit, listWorkoutVersions } from '../data/repos/history';
import { addSet, addWorkoutExercise, finishWorkout, loadWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { exportToFile, importFromFile } from './files';

const io = vi.hoisted(() => ({ name: '', json: '' as string | null }));
vi.mock('../platform/files', () => ({
  saveJsonFile: async (name: string, json: string) => { io.name = name; io.json = json; },
  pickJsonFile: async () => io.json,
}));
beforeEach(() => { io.name = ''; io.json = null; });

it('AC-5: a file exported on one phone brings the data to another', async () => {
  const a = await testContext();
  await createTemplate(a, 'Push Day', [{ name: 'Bench Press' }]);
  await exportToFile(a);
  expect(io.name).toBe('gym-tracker-2026-12-20.json');

  const b = await testContext();
  expect(await importFromFile((f) => f(b))).toBe(true);
  expect((await listTemplates(b)).map((t) => t.name)).toEqual(['Push Day']);
});

it('AC-5: the file also carries the earlier versions of an edited workout', async () => {
  const a = await testContext();
  const { id } = await startWorkout(a, null);
  const set = await addSet(a, await addWorkoutExercise(a, id, 'Bench Press', 'barbell'));
  await updateSet(a, set, { weightG: 60000, reps: 8 });
  await finishWorkout(a, id);
  const edit = await beginEdit(a, id);
  await updateSet(a, set, { reps: 10 });
  await endEdit(a, id, edit);
  await exportToFile(a);

  const b = await testContext();
  await importFromFile((f) => f(b));
  const reps = (exercises: { sets: { reps: number | null }[] }[]) => exercises[0].sets.map((s) => s.reps);
  expect(reps((await loadWorkout(b.db, id)).exercises)).toEqual([10]);
  expect((await listWorkoutVersions(b, id)).map((v) => reps(v.snapshot.exercises))).toEqual([[8]]);
});

it('AC-5: picking no file changes nothing, and an unreadable file is reported', async () => {
  const a = await testContext();
  expect(await importFromFile((f) => f(a))).toBe(false);
  io.json = '{"some":"file"}';
  await expect(importFromFile((f) => f(a))).rejects.toThrow('not a Gym Tracker export');
  expect(await listTemplates(a)).toEqual([]);
});
