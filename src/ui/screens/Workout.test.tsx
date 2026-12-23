// @vitest-environment happy-dom
// What a browser flow can't check about the live workout: what is stored before a field is left (the flow for WR-22 needs
// a real phone), and what goes to the server after a workout. The real screen on a real (in-memory) database.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createContext, type DataContext } from '../../data/context';
import type { Db } from '../../data/db';
import { migrate } from '../../data/migrate';
import { muscleLookup } from '../../data/repos/muscles';
import { addSet, addWorkoutExercise, getActiveWorkout, loadWorkout, startWorkout } from '../../data/repos/workouts';
import { openTestDb } from '../../data/testing/openTestDb';
import { toGrams } from '../../domain/units';
import { DataProvider } from '../../features/data';
import { Workout } from './Workout';

const api = vi.hoisted(() => ({
  fetch: vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async () => Response.json({
    answers: [{ name: 'Zercher Lunge', status: 'done', primary: ['quads', 'glutes'], secondary: [] }],
  })),
}));
vi.mock('../../features/api', () => ({ apiConfigured: () => true, apiFetch: api.fetch, setTokenProvider: vi.fn() }));
vi.mock('../../features/identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('../../platform/lifecycle', () => ({ onResume: () => () => {} }));

let db: Db;
let ctx: DataContext;
let workoutId = '';
let host: HTMLElement;
let root: Root;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  ({ db } = await openTestDb());
  await migrate(db);
  ctx = await createContext(db);
  workoutId = (await startWorkout(ctx, null)).id;
  await addSet(ctx, await addWorkoutExercise(ctx, workoutId, 'Zercher Lunge', 'barbell'));
});
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(async () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/workout']}>
        <DataProvider open={async () => db}>
          <Routes><Route path="/workout" element={<Workout />} /><Route path="/" element={<p>Journal</p>} /></Routes>
        </DataProvider>
      </MemoryRouter>);
  });
  await vi.waitFor(async () => { await act(async () => {}); expect(document.getElementById('set-0-0-weight')).not.toBeNull(); });
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

it('WR-22: a weight is stored while it is typed, before the field is left', async () => {
  const input = document.getElementById('set-0-0-weight') as HTMLInputElement;
  await act(async () => { input.focus(); });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '145');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await vi.waitFor(async () => {
    expect((await loadWorkout(db, workoutId)).exercises[0].sets.map((s) => [s.weightG, s.done])).toEqual([[toGrams(145, 'lb'), false]]);
  });
  expect(document.activeElement).toBe(input);
});

it('TP-8: finishing a workout asks the server for the muscles of an unknown exercise and keeps the answer', async () => {
  expect(api.fetch).not.toHaveBeenCalled();
  expect((await muscleLookup(ctx))('Zercher Lunge')).toBeUndefined();
  await act(async () => { document.getElementById('finish-workout')!.click(); });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect((await muscleLookup(ctx))('Zercher Lunge')?.primary).toEqual(['quads', 'glutes']);
  });
  expect(await getActiveWorkout(ctx)).toBeNull();
  const [path, init] = api.fetch.mock.calls[0];
  expect([path, JSON.parse(String(init?.body))]).toEqual(['/exercises/muscles', { names: ['Zercher Lunge'] }]);
});
