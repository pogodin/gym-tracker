// AI-6 on the server: which requests an app version can do, and that each is done once.
import { beforeEach, expect, it, vi } from 'vitest';
import { app } from '../src/index';
import { CLAIM_MS } from '../src/deliver';
import { RECORDED } from '../src/recorded';
import { DAILY_LIMIT } from '../src/ai';
import type { Env } from '../src/env';
import { DEFAULT_LAYOUT } from '../../src/ui/layout/defaultLayout';
import { fakeD1 } from './fakeD1';

vi.mock('../../src/ui/blocks/catalog', () => ({ GENERATED_CATALOG: [
  { id: 'week-count', slots: ['journal.footer'], description: 'Workouts this week', issue: 501 },
  { id: 'heart-rate', slots: ['workout.header'], description: 'Heart rate', issue: 502 },
] }));

let env: Env;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  RECORDED['show my workouts this week'] = { kind: 'apply', summary: 'Done.', ops: [{ op: 'add', path: '/screens/journal/footer/-', value: { block: 'week-count', props: {} } }] };
});

const ask = (id: string, { user = 'alice', issue = 501 as number | null, status = 'filed', at = Date.now() - DAY, text = 'Show my workouts this week' } = {}) =>
  env.DB.prepare('INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, status, issue_number, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, `test:${user}`, 'x', text, text.toLowerCase(), 'journal', status, issue, at).run();
const call = (path: string, body?: unknown, user = 'alice') =>
  app.request(path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer test:${user}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, env);
const pending = async (catalogVersion = 3, user = 'alice') =>
  ((await (await call(`/ai/pending?catalogVersion=${catalogVersion}`, undefined, user)).json()) as { requests: { id: string }[] }).requests.map((r) => r.id);
const deliver = (id: string, user = 'alice', catalogVersion = 3) =>
  call('/ai/deliver', { id, layoutConfig: DEFAULT_LAYOUT, catalogVersion, appVersion: '0.2.0', tzOffsetMin: 0 }, user);
const status = async (id: string) => (await env.DB.prepare('SELECT status FROM ai_request WHERE id = ?').bind(id).first<{ status: string }>())?.status;

it('AI-6: a request waits until the app version has the block built for it', async () => {
  await ask('week');
  await ask('heart', { issue: 502 });
  await ask('other', { issue: 777 });
  await ask('unfiled', { issue: null, status: 'not_filed' });
  expect(await pending(1)).toEqual([]);
  expect(await pending(2)).toEqual(['week']);
  expect((await pending(3)).sort()).toEqual(['heart', 'week']);
  expect((await deliver('heart', 'alice', 2)).status).toBe(404);
});

it('AI-6: only the person who asked gets it', async () => {
  await ask('week');
  expect(await pending(3, 'bob')).toEqual([]);
  expect((await deliver('week', 'bob')).status).toBe(404);
  await call('/ai/delivered', { id: 'week' }, 'bob');
  expect(await status('week')).toBe('filed');
});

it('AI-6: it is done once, also when it was asked twice or two phones start together', async () => {
  await ask('first', { at: Date.now() - 2 * DAY });
  await ask('again', { status: 'duplicate' });
  expect(await pending()).toEqual(['again']);
  const answers = await Promise.all([deliver('again'), deliver('again')]);
  expect(answers.map((r) => r.status).sort()).toEqual([200, 404]);
  expect(await pending()).toEqual([]); // the earlier one is not offered to the second phone meanwhile
  await call('/ai/delivered', { id: 'again' });
  expect([await status('first'), await status('again')]).toEqual(['applied', 'applied']);
});

it('AI-6: a phone that died before confirming does not lose the request', async () => {
  await ask('week');
  expect((await deliver('week')).status).toBe(200);
  expect(await pending()).toEqual([]);
  await env.DB.prepare('UPDATE ai_request SET claimed_at = claimed_at - ?').bind(CLAIM_MS + 1).run();
  expect(await pending()).toEqual(['week']);
});

it('AI-6: when the assistant cannot place the block, it is not saved a second time', async () => {
  await ask('week', { text: 'something it has no recorded answer for' });
  expect(await (await deliver('week')).json()).toEqual({ kind: 'cannot' });
  expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_request').first<{ n: number }>())?.n).toBe(1);
});

it('AI-10: a delivery counts as a request of the day; over the limit it keeps waiting', async () => {
  await ask('week');
  const layout = { text: 'make the app green', screen: 'journal', layoutConfig: DEFAULT_LAYOUT, catalogVersion: 3, appVersion: '0.2.0', tzOffsetMin: 0 };
  for (let i = 0; i < DAILY_LIMIT; i++) await call('/ai/layout', layout);
  expect((await deliver('week')).status).toBe(429);
  expect(await pending()).toEqual(['week']);
});

it('an app without the new block is told to update, and nothing is filed', async () => {
  const res = await call('/ai/layout', { text: 'Show my workouts this week', screen: 'journal', layoutConfig: DEFAULT_LAYOUT, catalogVersion: 1, appVersion: '0.1.0', tzOffsetMin: 0 });
  expect(await res.json()).toEqual({ kind: 'cannot', partialOps: [], summary: 'A newer version of the app can do this. Please update the app and ask me again.' });
  expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_request').first<{ n: number }>())?.n).toBe(0);
});
