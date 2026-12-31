// @vitest-environment happy-dom
// What a flow can't do on a phone: pick a file from another phone, use up a day's 20 assistant requests, change the
// phone's language. The real
// screens on a real (in-memory) database; the file dialog and the server are stand-ins.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Db } from '../../data/db';
import { createContext } from '../../data/context';
import { migrate } from '../../data/migrate';
import { exportAll } from '../../data/repos/exportImport';
import { createTemplate, listTemplates } from '../../data/repos/templates';
import { openTestDb } from '../../data/testing/openTestDb';
import { useAssistantStore } from '../../features/assistant';
import { DataProvider } from '../../features/data';
import { AssistantPanel } from './Assistant';
import { Profile } from './Profile';

const io = vi.hoisted(() => ({ json: null as string | null }));
const server = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../platform/files', () => ({
  saveJsonFile: async (_name: string, json: string) => { io.json = json; },
  pickJsonFile: async () => io.json,
}));
vi.mock('../../features/api', () => ({ apiConfigured: () => true, apiFetch: server.fetch, PRIVACY_URL: 'http://api/privacy' }));
vi.mock('../../features/identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('../../features/muscles', () => ({ requestMuscles: vi.fn(async () => false) }));
vi.mock('../../platform/lifecycle', () => ({ onResume: () => () => {} }));
vi.mock('./AccountSection', () => ({ AccountSection: () => null }));

let db: Db; // one phone for the whole file: the app opens its database once per run
let host: HTMLElement;
let root: Root;
const phone = async () => { const { db } = await openTestDb(); await migrate(db); return db; };
const names = async () => (await listTemplates(await createContext(db, Date.now))).map((t) => t.name);
async function show(screen: ReactNode) {
  await act(async () => { root.render(<MemoryRouter><DataProvider open={async () => db}>{screen}</DataProvider></MemoryRouter>); });
}
const see = (what: string | RegExp) => vi.waitFor(async () => { await act(async () => {}); expect(document.body.textContent).toMatch(what); });
async function press(label: string) {
  await vi.waitFor(async () => {
    await act(async () => {});
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
    if (!button) throw new Error(`No button "${label}"`);
    await act(async () => { button.click(); });
  });
}

beforeAll(async () => { db = await phone(); });
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  io.json = null;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); vi.unstubAllGlobals(); });

it('AC-5: a file that is not an export is refused with a message', async () => {
  io.json = '{"some":"file"}';
  await show(<Profile />);
  await press('Export or import data');
  await press('Import from a file');
  await see('not a Gym Tracker export');
  expect(await names()).toEqual([]);
});

it('AC-5: the buttons in the profile export everything and import it on another phone', async () => {
  await createTemplate(await createContext(db, Date.now), 'Leg Day', [{ name: 'Squat' }]);
  await show(<Profile />);
  await press('Export or import data');
  await press('Export all data');
  await vi.waitFor(() => expect(io.json).toContain('Leg Day'));

  const other = await createContext(await phone(), Date.now);
  await createTemplate(other, 'Push Day', [{ name: 'Bench Press' }]);
  io.json = JSON.stringify(await exportAll(other));
  await press('Export or import data');
  await press('Import from a file');
  await see('Import finished.');
  expect((await names()).sort()).toEqual(['Leg Day', 'Push Day']);
});

it('AC-7: the profile is in English on a phone set to Russian', async () => {
  vi.stubGlobal('navigator', new Proxy(navigator, { get: (n, k) => (k === 'language' ? 'ru-RU' : k === 'languages' ? ['ru-RU'] : Reflect.get(n, k, n)) }));
  await show(<Profile />);
  await see('Trash');
  expect(document.body.textContent).toMatch(/Units.*Theme.*Bar and plates/);
  expect(document.body.textContent).not.toMatch(/[^\P{L}\p{Script=Latin}]/u);
});

it('AI-10: after the last request of the day the assistant says when it works again', async () => {
  server.fetch.mockResolvedValue(new Response(JSON.stringify({ retryAt: new Date(2026, 11, 21, 0, 0).toISOString() }), { status: 429 }));
  useAssistantStore.setState({ open: true, lines: [] });
  await show(<AssistantPanel />);
  await vi.waitFor(async () => { await act(async () => {}); expect(document.querySelector('input')).not.toBeNull(); });
  const input = document.querySelector('input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'bigger buttons');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('Send');
  await see(/used today's 20 requests\. The assistant is available again Monday/);
});
