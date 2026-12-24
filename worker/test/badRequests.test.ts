// Whatever a broken or hostile client sends, the server answers with a refusal (4xx), never with a crash (5xx),
// and stores nothing from a request it refused (AC-1, AI-10).
import { describe, expect, it } from 'vitest';
import { app } from '../src/index';
import type { Env } from '../src/env';
import { fakeD1 } from './fakeD1';

const env = async (): Promise<Env> => ({ DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' });
const post = (e: Env, path: string, body: string, headers: Record<string, string> = { authorization: 'Bearer test:alice' }) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }, e);
const rows = async (e: Env) => (await e.DB.prepare('SELECT COUNT(*) AS n FROM row').first<{ n: number }>())?.n;

const change = { entity: 'workout', id: 'w1', updatedAt: '0000000000001-000000-A', deleted: false, row: { id: 'w1' } };
const sync = (over: Record<string, unknown>) => JSON.stringify({ deviceId: 'A', cursor: 0, changes: [change], ...over });

const BAD_SYNC: [string, string][] = [
  ['an empty body', ''],
  ['text that is not JSON', '{"deviceId": '],
  ['null', 'null'],
  ['a list', '[]'],
  ['a number', '7'],
  ['no device', JSON.stringify({ cursor: 0, changes: [] })],
  ['an empty device id', sync({ deviceId: '' })],
  ['a device id of 65 characters', sync({ deviceId: 'x'.repeat(65) })],
  ['a negative cursor', sync({ cursor: -1 })],
  ['a cursor that is not a whole number', sync({ cursor: 1.5 })],
  ['a cursor as text', sync({ cursor: '0' })],
  ['changes that are not a list', sync({ changes: {} })],
  ['501 changes', sync({ changes: Array.from({ length: 501 }, (_, i) => ({ ...change, id: `w${i}` })) })],
  ['a table that does not sync', sync({ changes: [{ ...change, entity: 'sync_state' }] })],
  ['a table name with SQL in it', sync({ changes: [{ ...change, entity: "workout'; DROP TABLE row;--" }] })],
  ['an empty row id', sync({ changes: [{ ...change, id: '' }] })],
  ['a row id of 129 characters', sync({ changes: [{ ...change, id: 'x'.repeat(129) }] })],
  ['a missing time stamp', sync({ changes: [{ ...change, updatedAt: undefined }] })],
  ['deleted as text', sync({ changes: [{ ...change, deleted: 'no' }] })],
  ['a row that is a list', sync({ changes: [{ ...change, row: [1, 2] }] })],
  ['a row that is text', sync({ changes: [{ ...change, row: 'x' }] })],
];

describe('requests the server must refuse', () => {
  it.each(BAD_SYNC)('/sync with %s: refused with 400 and nothing stored', async (_name, body) => {
    const e = await env();
    const res = await post(e, '/sync', body);
    expect(res.status).toBe(400);
    expect(await rows(e)).toBe(0);
  });

  it.each(['/sync', '/ai/layout', '/exercises/muscles'])('%s without a login, or with a made-up one, is refused with 401', async (path) => {
    const e = { ...(await env()), AUTH_MODE: undefined } as Env;
    expect((await post(e, path, sync({}), {})).status).toBe(401);
    expect((await post(e, path, sync({}), { authorization: 'Bearer test:alice' })).status).toBe(401);
    expect((await post(e, path, sync({}), { authorization: 'Bearer not.a.token' })).status).toBe(401);
    expect((await post(e, path, sync({}), { authorization: 'Basic abc' })).status).toBe(401);
  });

  it.each(['/ai/layout', '/exercises/muscles'])('%s with a body of the wrong shape is refused with 400', async (path) => {
    const e = await env();
    for (const body of ['', 'null', '[]', '{}', '{"text": 5}', '{"names": "Squat"}', '{"names": [1, 2]}']) {
      expect((await post(e, path, body)).status, `${path} with ${body.slice(0, 30)}`).toBe(400);
    }
    const huge = JSON.stringify({ names: Array.from({ length: 5000 }, (_, i) => `n${i}`), text: 'x'.repeat(100_000) });
    expect((await post(e, path, huge)).status, `${path} with a huge body`).toBe(413);
  });

  it('strange but well-formed rows are stored and given back unchanged, and never break the next request', async () => {
    const e = await env();
    const odd = { id: 'w1', note: 'quote \' " \\ and \u0000 and 🏋️', nested: { a: [1, { b: null }] }, n: 1e308, empty: '', nil: null };
    const res = await post(e, '/sync', sync({ changes: [{ ...change, row: odd }] }));
    expect(res.status).toBe(200);
    const other = await post(e, '/sync', JSON.stringify({ deviceId: 'B', cursor: 0, changes: [] }));
    expect(other.status).toBe(200);
    const { changes } = await other.json() as { changes: { row: unknown }[] };
    expect(changes.map((c) => c.row)).toEqual([odd]);
  });

  it('the same push sent twice (the answer was lost) is stored once and reaches another device once', async () => {
    const e = await env();
    await post(e, '/sync', sync({}));
    await post(e, '/sync', sync({}));
    expect(await rows(e)).toBe(1);
    const other = await (await post(e, '/sync', JSON.stringify({ deviceId: 'B', cursor: 0, changes: [] }))).json() as { changes: unknown[]; more: boolean };
    expect(other.changes).toHaveLength(1);
    expect(other.more).toBe(false);
  });
});
