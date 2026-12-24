// @vitest-environment happy-dom
// What depends on dates in the past, which a flow can't arrange on a phone: the real screens on a real (in-memory)
// database, pressed in a DOM. Only the clock, the network and the phone's database are stand-ins.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createContext } from '../../data/context';
import type { Db } from '../../data/db';
import { migrate } from '../../data/migrate';
import { addSet, addWorkoutExercise, finishWorkout, startWorkout, updateSet } from '../../data/repos/workouts';
import { openTestDb } from '../../data/testing/openTestDb';
import { toGrams } from '../../domain/units';
import { DataProvider } from '../../features/data';
import { Analytics } from './Analytics';
import { WorkoutDetail } from './History';
import { Journal } from './Journal';

vi.mock('../../features/identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('../../features/muscles', () => ({ requestMuscles: vi.fn(async () => false) }));
vi.mock('../../platform/lifecycle', () => ({ onResume: () => () => {} }));

const NOW = new Date(2026, 11, 20, 12).getTime();
const DAY = 86_400_000;
let db: Db;
let host: HTMLElement;
let root: Root;

/** A workout with one set (bench press unless said otherwise) of `weight` lb, `ago` ms before now. */
async function log(ago: number, weight: number, finish = true, exercise = 'Bench Press') {
  const ctx = await createContext(db, () => NOW - ago);
  const w = await startWorkout(ctx, null);
  const set = await addSet(ctx, await addWorkoutExercise(ctx, w.id, exercise, 'barbell'));
  await updateSet(ctx, set, { weightG: toGrams(weight, 'lb'), reps: 5 });
  if (finish) await finishWorkout(ctx, w.id);
  return w.id;
}

async function show(path: string, screen: ReactNode, at = path) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[at]}><DataProvider open={async () => db}><Routes><Route path={path} element={screen} /></Routes></DataProvider></MemoryRouter>);
  });
}
const text = () => host.textContent ?? '';
const see = (what: string | RegExp) => vi.waitFor(async () => { await act(async () => {}); expect(text()).toMatch(what); });
async function press(label: string) {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label || b.getAttribute('aria-label') === label);
  if (!button) throw new Error(`No button "${label}"`);
  await act(async () => { button.click(); });
}

let recent = '';
beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  ({ db } = await openTestDb());
  await migrate(db);
  await log(60 * DAY, 100);
  recent = await log(5 * DAY, 120);
  await log(3 * DAY, 125);
  await log(30 * 60_000, 130, false); // left open half an hour ago
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => { host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

it('WR-20: a workout left open is finished on the next start, and the journal says so until it is read', async () => {
  await show('/', <Journal />);
  await see('finished and saved automatically');
  await press('OK');
  await vi.waitFor(async () => { await act(async () => {}); expect(text()).not.toContain('finished and saved automatically'); });
});

it('PR-2: the period decides which workouts count', async () => {
  await show('/', <Analytics />);
  await see(/\+30 lb this period/);   // 3 months: from 100 to 130
  await press('Week');
  await see(/\+10 lb this period/);   // from 120 to 130
  await press('Max');
  await see(/\+30 lb this period/);
});

it('HI-1: the calendar marks the days with workouts and opens them', async () => {
  await show('/', <Journal />);
  await see('Workout');
  await press('Calendar view');
  await press('16');                  // nothing on this day
  expect(text()).not.toContain('1 sets');
  await press('15');
  await see('1 sets');
});

it('HI-2: a finished workout moves to another date', async () => {
  await show('/history/:id', <WorkoutDetail />, `/history/${recent}`);
  await see('Dec 15');
  await press('Edit');
  const input = host.querySelector<HTMLInputElement>('input[type=date]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2026-12-10');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await see('Dec 10');
  const [row] = await db.all<{ started_at: number }>('SELECT started_at FROM workout WHERE id = ?', [recent]);
  expect(new Date(row.started_at).getDate()).toBe(10);
});

it('PR-1: until the user picks, the three exercises done last are shown; a fourth cannot be picked', async () => {
  await log(9 * DAY, 200, true, 'Squat');
  await log(8 * DAY, 90, true, 'Row');
  await log(7 * DAY, 60, true, 'Curl');
  await show('/', <Analytics />);
  const charts = () => [...host.querySelectorAll('section a')].map((a) => a.textContent);
  await vi.waitFor(async () => { await act(async () => {}); expect(charts()).toEqual(['Bench Press', 'Curl', 'Row']); });
  await press('Exercises');
  await press('Squat');
  expect(charts()).toEqual(['Bench Press', 'Curl', 'Row']);
  await press('✓ Row');
  await press('Squat');
  expect(charts()).toEqual(['Bench Press', 'Curl', 'Squat']);
});

it('HI-1: the calendar shows every workout of a day with two of them', async () => {
  const noon = await log(18 * DAY, 105); // Dec 2
  const later = await log(18 * DAY - 3 * 3_600_000, 110);
  await show('/', <Journal />);
  await see('Workout');
  await press('Calendar view');
  const opened = () => [...host.querySelectorAll('#journal-calendar a')].map((a) => a.getAttribute('href'));
  expect(opened()).toEqual([]);
  await vi.waitFor(async () => { await press('2'); expect(opened()).toEqual([`/history/${later}`, `/history/${noon}`]); });
});
