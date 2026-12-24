// @vitest-environment happy-dom
// WR-22 for a suggestion filled in by a tap: what is stored before the field is left. The browser flow can't check it
// (scripts/flows/device-only.json). The real screen on a real (in-memory) database.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createContext } from '../../data/context';
import type { Db } from '../../data/db';
import { migrate } from '../../data/migrate';
import { addSet, addWorkoutExercise, loadWorkout, startWorkout, updateSet } from '../../data/repos/workouts';
import { openTestDb } from '../../data/testing/openTestDb';
import { toGrams } from '../../domain/units';
import { DataProvider } from '../../features/data';
import { Workout } from './Workout';

vi.mock('../../features/identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('../../features/muscles', () => ({ requestMuscles: vi.fn(async () => false) }));
vi.mock('../../platform/lifecycle', () => ({ onResume: () => () => {} }));

let db: Db;
let workoutId = '';
let host: HTMLElement;
let root: Root;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  ({ db } = await openTestDb());
  await migrate(db);
  const ctx = await createContext(db);
  workoutId = (await startWorkout(ctx, null)).id;
  const set = await addSet(ctx, await addWorkoutExercise(ctx, workoutId, 'Bench Press', 'barbell'));
  await updateSet(ctx, set, { weightG: toGrams(135, 'lb'), reps: 8, done: false }); // suggested, not entered
});
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(async () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/workout']}>
        <DataProvider open={async () => db}><Routes><Route path="/workout" element={<Workout />} /></Routes></DataProvider>
      </MemoryRouter>);
  });
  await vi.waitFor(async () => { await act(async () => {}); expect(document.getElementById('set-0-0-reps')).not.toBeNull(); });
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

it('WR-22: a suggestion filled in by a tap is stored at once, before the field is left', async () => {
  const stored = async () => (await loadWorkout(db, workoutId)).exercises[0].sets.map((s) => [s.reps, s.done]);
  expect(await stored()).toEqual([[8, false]]);
  const input = document.getElementById('set-0-0-reps') as HTMLInputElement;
  expect(input.value).toBe('');
  await act(async () => { input.focus(); });
  expect(input.value).toBe('8');
  await vi.waitFor(async () => { expect(await stored()).toEqual([[8, true]]); });
  expect(document.activeElement).toBe(input);
});
