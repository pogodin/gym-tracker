import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/index';
import type { Env } from '../src/env';
import { classifyMuscles, lookUpMuscles, NAMES_ALL_USERS, NAMES_PER_USER, type MuscleAnswer } from '../src/muscles';
import { fakeD1 } from './fakeD1';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = Date.parse('2027-03-15T10:00:00Z');

async function env(extra: Partial<Env> = {}): Promise<Env> {
  return { DB: await fakeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev', ...extra };
}

/** One request; resolves when its background work is done too. */
async function ask(e: Env, names: unknown, headers: Record<string, string> = {}) {
  const work: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { work.push(p); }, passThroughOnException: () => {}, props: {} };
  const res = await app.request('/exercises/muscles', {
    method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json', ...headers }, body: JSON.stringify({ names }),
  }, e, ctx);
  await Promise.all(work);
  return { status: res.status, answers: res.ok ? ((await res.json()) as { answers: MuscleAnswer[] }).answers : [] };
}

const model = (answers: unknown, stop_reason = 'end_turn') => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({
    stop_reason, content: [{ type: 'text', text: JSON.stringify({ answers }) }], usage: { input_tokens: 700, output_tokens: 100 },
  })));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
afterEach(() => { vi.unstubAllGlobals(); });

describe('muscles of unknown exercises (TP-8)', () => {
  it('answers "pending" first, then the muscles, for everybody and however the name is written', async () => {
    const e = await env();
    expect((await ask(e, ['Zercher Lunge', 'Bench Press', 'asdf qwer'])).answers.map((a) => [a.name, a.status])).toEqual(
      [['Zercher Lunge', 'pending'], ['Bench Press', 'done'], ['asdf qwer', 'pending']]);
    const again = await ask(e, ['zercher lunges', 'asdf qwer'], { authorization: 'Bearer test:bob' });
    expect(again.answers).toEqual([
      { name: 'zercher lunges', status: 'done', primary: ['quads', 'glutes'], secondary: ['hamstrings', 'upper_back'] },
      { name: 'asdf qwer', status: 'unclear', primary: [], secondary: [] },
    ]);
  });

  it('refuses requests without a login, with long names or with too many', async () => {
    const e = await env();
    expect((await ask(e, ['x'], { authorization: '' })).status).toBe(401);
    expect((await ask(e, ['x'.repeat(61)])).status).toBe(400);
    expect((await ask(e, Array.from({ length: 21 }, (_, i) => `Lift ${i}`))).status).toBe(400);
    expect((await ask(e, [])).status).toBe(400);
  });

  it('stores no user id', async () => {
    const e = await env();
    await ask(e, ['Zercher Lunge']);
    const { results } = await e.DB.prepare('SELECT * FROM exercise_muscles').all();
    expect(JSON.stringify(results)).not.toContain('alice');
  });

  it('signed-out users and acceptance runs on a live Worker read answers but never add names', async () => {
    const DB = await fakeD1();
    expect(await lookUpMuscles(DB, ['Zercher Lunge'], 'anon', false, T0)).toMatchObject({ claimed: [], answers: [{ status: 'pending' }] });
    const fetch = model([]);
    await ask(await env({ DB, AI_MODE: 'live' }), ['Zercher Lunge'], { 'x-ai-mode': 'recorded' });
    expect(fetch).not.toHaveBeenCalled();
    expect((await DB.prepare('SELECT * FROM exercise_muscles').all()).results).toEqual([]);
  });

  it('one request at a time works on a name; a failed one is retried after a minute, and weekly after 3 tries', async () => {
    const DB = await fakeD1();
    const claims = async (now: number, uid = 'alice') => (await lookUpMuscles(DB, ['Zercher Lunge'], uid, true, now)).claimed.length;
    expect(await claims(T0)).toBe(1);
    expect(await claims(T0 + 1000, 'bob')).toBe(0);
    expect(await claims(T0 + MIN)).toBe(1);
    expect(await claims(T0 + 2 * MIN)).toBe(1);
    expect(await claims(T0 + 3 * MIN)).toBe(0);
    expect(await claims(T0 + 2 * MIN + 7 * DAY)).toBe(1);
  });

  it('new names are limited per person and for everybody, per day', async () => {
    const DB = await fakeD1();
    const names = (p: string) => Array.from({ length: 20 }, (_, i) => `${p} move ${String.fromCharCode(97 + i)}`);
    expect((await lookUpMuscles(DB, names('one'), 'alice', true, T0)).claimed).toHaveLength(20);
    expect((await lookUpMuscles(DB, names('two'), 'alice', true, T0)).claimed).toHaveLength(NAMES_PER_USER - 20);
    expect((await lookUpMuscles(DB, names('three'), 'alice', true, T0)).claimed).toHaveLength(0);
    expect((await lookUpMuscles(DB, names('three'), 'alice', true, T0 + DAY)).claimed).toHaveLength(20);
    await DB.prepare("UPDATE ai_usage SET count = ? WHERE user_id = '*' AND day = 'names:2027-03-15'").bind(NAMES_ALL_USERS - 5).run();
    expect((await lookUpMuscles(DB, names('four'), 'bob', true, T0)).claimed).toHaveLength(5);
  });

  it('asks the model once for all names, with a fixed answer form, and cleans the answer', async () => {
    const e = await env({ AI_MODE: 'live' });
    const { claimed } = await lookUpMuscles(e.DB, ['Zercher Lunge', 'Jogging'], 'alice', true, T0);
    const fetch = model([{ n: 0, primary: ['quads', 'quads'], secondary: ['quads', 'abs'] }, { n: 1, primary: [], secondary: ['calves'] }, { n: 7, primary: ['abs'], secondary: [] }]);
    await classifyMuscles(e, claimed, T0);
    expect(fetch).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetch.mock.calls[0][1].body));
    expect(sent.output_config.format.type).toBe('json_schema');
    expect(sent.messages).toEqual([{ role: 'user', content: '[{"n":0,"name":"Zercher Lunge"},{"n":1,"name":"Jogging"}]' }]);
    expect((await lookUpMuscles(e.DB, ['Zercher Lunge', 'Jogging'], 'bob', false, T0)).answers).toEqual([
      { name: 'Zercher Lunge', status: 'done', primary: ['quads'], secondary: ['abs'] },
      { name: 'Jogging', status: 'unclear', primary: [], secondary: [] },
    ]);
    const usage = await e.DB.prepare("SELECT input_tokens, output_tokens FROM ai_usage WHERE user_id = '*'").first();
    expect(usage).toEqual({ input_tokens: 700, output_tokens: 100 });
  });

  it('an answer outside the agreed form, or cut off, changes nothing', async () => {
    const e = await env({ AI_MODE: 'live' });
    const { claimed } = await lookUpMuscles(e.DB, ['Zercher Lunge'], 'alice', true, T0);
    model([{ n: 0, primary: ['heart'], secondary: [] }]);
    await expect(classifyMuscles(e, claimed, T0)).rejects.toThrow();
    model([{ n: 0, primary: ['quads'], secondary: [] }], 'max_tokens');
    await expect(classifyMuscles(e, claimed, T0)).rejects.toThrow('max_tokens');
    expect((await lookUpMuscles(e.DB, ['Zercher Lunge'], 'bob', false, T0)).answers[0].status).toBe('pending');
  });
});
