// @vitest-environment happy-dom
// What the app does by itself when it starts and when the user returns to it. The rules behind each step have their own
// tests; here it is checked that the running app really takes the step. The database is real (in-memory).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createContext } from '../data/context';
import type { Db } from '../data/db';
import { migrate } from '../data/migrate';
import { trashWorkout } from '../data/repos/history';
import { finishWorkout, startWorkout } from '../data/repos/workouts';
import { openTestDb } from '../data/testing/openTestDb';
import { DataProvider } from './data';

const app = vi.hoisted(() => ({ resume: () => {}, requestMuscles: vi.fn(async () => false) }));
vi.mock('./identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('./muscles', () => ({ requestMuscles: app.requestMuscles }));
vi.mock('../platform/lifecycle', () => ({ onResume: (fn: () => void) => { app.resume = fn; return () => {}; } }));

const DAY = 86_400_000;
let db: Db;
let host: HTMLElement;
let root: Root;

/** A workout put in the trash `days` days ago. */
async function trashed(days: number) {
  const ctx = await createContext(db, () => Date.now() - days * DAY);
  const { id } = await startWorkout(ctx, null);
  await finishWorkout(ctx, id);
  await trashWorkout(ctx, id);
  return id;
}

let recent = '';
beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  ({ db } = await openTestDb());
  await migrate(db);
  await trashed(31);
  recent = await trashed(29);
});
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(async () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<DataProvider open={async () => db}><p>Ready</p></DataProvider>); });
  await vi.waitFor(async () => { await act(async () => {}); expect(host.textContent).toBe('Ready'); });
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

it('HI-5: starting the app removes what has been in the trash for more than 30 days', async () => {
  expect(await db.all('SELECT id FROM workout')).toEqual([{ id: recent }]);
});

it('TP-8: returning to the app asks for the muscles of unknown exercises again', async () => {
  app.requestMuscles.mockClear();
  await act(async () => { app.resume(); });
  expect(app.requestMuscles).toHaveBeenCalledTimes(1);
});
