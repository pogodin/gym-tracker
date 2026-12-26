// @vitest-environment happy-dom
// AI-6 from end to end: the real screens and database of a phone after an update, and the real server code. Only the
// catalogue is made up, because no requested block has been built yet.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { app } from '../../../worker/src/index';
import { RECORDED } from '../../../worker/src/recorded';
import { fakeD1 } from '../../../worker/test/fakeD1';
import { createContext, type DataContext } from '../../data/context';
import type { Db } from '../../data/db';
import { migrate } from '../../data/migrate';
import { finishWorkout, startWorkout } from '../../data/repos/workouts';
import { openTestDb } from '../../data/testing/openTestDb';

const server = vi.hoisted(() => {
  vi.stubEnv('VITE_API_URL', 'http://api');
  vi.stubEnv('VITE_AUTH_MODE', 'test');
  return { offline: '' };
});
vi.mock('../blocks/catalog', () => ({ GENERATED_CATALOG: [{ id: 'week-count', slots: ['journal.footer'], description: 'Workouts this week', issue: 501 }] }));
vi.mock('../blocks/renderers', () => ({ GENERATED_RENDERERS: { 'week-count': () => <div id="week-count">Workouts this week: 3</div> } }));
vi.mock('../../platform/lifecycle', () => ({ onResume: (fn: () => void) => { resume = fn; return () => {}; } }));

const WORDS = 'Show my workouts this week';
let resume = () => {};
let db: Db;
let ctx: DataContext;
let d1: D1Database;
let host: HTMLElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  server.offline = '';
  RECORDED['show my workouts this week'] = { kind: 'apply', summary: 'Done.', ops: [{ op: 'add', path: '/screens/journal/footer/-', value: { block: 'week-count', props: {} } }] };
  ({ db } = await openTestDb());
  await migrate(db);
  ctx = await createContext(db);
  d1 = await fakeD1();
  const env = { DB: d1, FIREBASE_PROJECT_ID: 'test', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.replace('http://api', '');
    if (server.offline && path.startsWith(server.offline)) throw new TypeError('Failed to fetch');
    return app.request(path, init, env);
  });
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); vi.unstubAllGlobals(); });

const asked = (user = `test:${ctx.deviceId}`) =>
  d1.prepare("INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, status, issue_number, created_at) VALUES ('r1', ?, 'x', ?, 'x', 'journal', 'filed', 501, 1)").bind(user, WORDS).run();
const status = async () => (await d1.prepare('SELECT status FROM ai_request').first<{ status: string }>())?.status;

/** Starts the app as after an update. The modules are fresh, like in a new process. */
async function startApp() {
  const [{ DataProvider }, { Journal }] = await Promise.all([import('../../features/data'), import('./Journal')]);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<MemoryRouter><DataProvider open={async () => db}><Journal /></DataProvider></MemoryRouter>); });
  await vi.waitFor(async () => { await act(async () => {}); expect(host.textContent).toContain('Journal'); });
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
const notice = () => document.getElementById('delivered-notice')?.textContent ?? '';
const block = () => document.getElementById('week-count');

it('AI-6: after the update the block is on the screen of the user who asked, and the app says so until OK', async () => {
  await asked();
  await startApp();
  await vi.waitFor(async () => { await act(async () => {}); expect(notice()).toContain(`You asked: “${WORDS}”`); expect(block()).not.toBeNull(); });
  expect(notice()).toContain('I added it for you');
  await vi.waitFor(async () => expect(await status()).toBe('applied'));
  await act(async () => { document.querySelector<HTMLButtonElement>('#delivered-notice button')!.click(); });
  await settle();
  expect(notice()).toBe('');
  expect(block()).not.toBeNull();
});

it('AI-6: another user sees no change', async () => {
  await asked('test:somebody-else');
  await startApp();
  await settle();
  expect([notice(), block()]).toEqual(['', null]);
  expect(await status()).toBe('filed');
});

it('AI-6: nothing changes during a workout; it comes after it', async () => {
  await asked();
  const { id } = await startWorkout(ctx, null);
  await startApp();
  await settle();
  expect([notice(), block()]).toEqual(['', null]);
  await finishWorkout(ctx, id);
  await act(async () => { resume(); });
  await vi.waitFor(async () => { await act(async () => {}); expect(block()).not.toBeNull(); });
});

it('AI-6: when the confirmation is lost, the block is not added a second time', async () => {
  await asked();
  server.offline = '/ai/delivered';
  await startApp();
  await vi.waitFor(async () => { await act(async () => {}); expect(block()).not.toBeNull(); });
  await settle();
  expect(await status()).toBe('fulfilled');
  server.offline = '';
  await d1.prepare('UPDATE ai_request SET claimed_at = 0').run();
  await act(async () => { resume(); });
  await vi.waitFor(async () => expect(await status()).toBe('applied'));
  await settle();
  expect(document.querySelectorAll('#week-count')).toHaveLength(1);
});

it('AI-6: when the assistant cannot add it alone, the user is told that the app can do it now', async () => {
  RECORDED['show my workouts this week'] = { kind: 'cannot', missing: 'x', summary: 'x' };
  await asked();
  await startApp();
  await vi.waitFor(async () => { await act(async () => {}); expect(notice()).toContain('Ask the assistant again to add it'); });
  expect(block()).toBeNull();
});
