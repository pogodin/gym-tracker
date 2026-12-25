import { describe, expect, it, vi } from 'vitest';
import { app } from '../src/index';
import { fakeD1 } from './fakeD1';
import type { Env } from '../src/env';
import { DEFAULT_LAYOUT } from '../../src/ui/layout/defaultLayout';
import { applyPatch } from '../../src/ui/layout/patch';
import { fileUnmetRequest, issueBody, MAX_ISSUES_PER_DAY, MAX_ISSUES_PER_DAY_ALL } from '../src/issues';
import { addUsage, DAILY_LIMIT, GLOBAL_DAILY_TOKENS, honestSummary, lockedRefusal, MAX_AI_BYTES, quotaDay, takeGlobalQuota } from '../src/ai';
import { isAnonymous, verifyRequest } from '../src/auth';
import { sync } from '../src/sync';
import { BLOCKS } from '../../src/ui/layout/blocks';
import { validateLayout } from '../../src/ui/layout/schema';

async function env(extra: Partial<Env> = {}): Promise<Env> {
  return { DB: await fakeD1(), FIREBASE_PROJECT_ID: 'test', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev', ...extra };
}

const call = (e: Env, path: string, body?: unknown, uid = 'alice', method = 'POST') =>
  app.request(path, { method, headers: { authorization: `Bearer test:${uid}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, e);

const ai = (text: string, extra: Record<string, unknown> = {}) => ({
  text, screen: 'workout', layoutConfig: DEFAULT_LAYOUT, catalogVersion: 1, appVersion: '0.1.0', localDay: '2026-12-20', tzOffsetMin: 480, ...extra,
});

describe('health', () => {
  it('says the server is not well when it cannot read its database, so that a deploy is taken back', async () => {
    const e = await env();
    expect((await app.request('/health', {}, e)).status).toBe(200);
    const broken = { ...e, DB: { prepare: () => ({ all: async () => { throw new Error('no such table: row'); } }) } as unknown as D1Database };
    const res = await app.request('/health', {}, broken);
    expect([res.status, await res.json()]).toEqual([503, { ok: false, env: 'dev', error: 'database' }]);
  });
});

describe('auth', () => {
  it('rejects requests without a valid token', async () => {
    const e = await env();
    expect((await app.request('/sync', { method: 'POST' }, e)).status).toBe(401);
    expect((await call(e, '/sync', { deviceId: 'a', cursor: 0, changes: [] }, 'bad uid!')).status).toBe(401);
  });

  it('test tokens are refused in prod', async () => {
    const e = await env({ ENVIRONMENT: 'prod' });
    expect((await call(e, '/sync', { deviceId: 'a', cursor: 0, changes: [] })).status).toBe(401);
  });
});

describe('logins', () => {
  it('a test login can never name a real user', async () => {
    expect(await verifyRequest('Bearer test:abc123', await env(), true)).toEqual({ uid: 'test:abc123', anonymous: false });
  });

  it('anonymous means no linked identity, whatever the first sign-in was', () => {
    expect(isAnonymous({ sign_in_provider: 'anonymous', identities: {} })).toBe(true);
    expect(isAnonymous({ sign_in_provider: 'anonymous', identities: { 'google.com': ['1'] } })).toBe(false);
    expect(isAnonymous({ sign_in_provider: 'password', identities: { email: ['a@b.c'] } })).toBe(false);
  });
});

describe('sync (AC-2)', () => {
  const change = (id: string, updatedAt: string, row: Record<string, unknown>, entity = 'workout', deleted = false) => ({ entity, id, updatedAt, deleted, row });

  it('a second device pulls what the first pushed; last writer wins per row', async () => {
    const e = await env();
    const a1 = await (await call(e, '/sync', { deviceId: 'A', cursor: 0, changes: [change('w1', '0001-000000-A', { n: 1 })] })).json() as { cursor: number };
    const b1 = await (await call(e, '/sync', { deviceId: 'B', cursor: 0, changes: [] })).json() as { changes: { id: string; row: { n: number } }[]; cursor: number };
    expect(b1.changes.map((c) => [c.id, c.row.n])).toEqual([['w1', 1]]);

    // B edits later, A edits with an older clock: B wins.
    await call(e, '/sync', { deviceId: 'B', cursor: b1.cursor, changes: [change('w1', '0003-000000-B', { n: 3 })] });
    await call(e, '/sync', { deviceId: 'A', cursor: a1.cursor, changes: [change('w1', '0002-000000-A', { n: 2 })] });
    const fresh = await (await call(e, '/sync', { deviceId: 'C', cursor: 0, changes: [] })).json() as { changes: { row: { n: number } }[] };
    expect(fresh.changes.map((c) => c.row.n)).toEqual([3]);
  });

  it('version rows are append-only; users are isolated; deletes sync as tombstones', async () => {
    const e = await env();
    await call(e, '/sync', { deviceId: 'A', cursor: 0, changes: [change('v1', '0001-000000-A', { v: 'a' }, 'template_version')] });
    await call(e, '/sync', { deviceId: 'B', cursor: 0, changes: [change('v1', '0009-000000-B', { v: 'b' }, 'template_version')] });
    await call(e, '/sync', { deviceId: 'A', cursor: 0, changes: [change('w9', '0005-000000-A', {}, 'workout', true)] });
    const all = await (await call(e, '/sync', { deviceId: 'Z', cursor: 0, changes: [] })).json() as { changes: { id: string; row: unknown; deleted: boolean }[] };
    expect(all.changes.map((c) => [c.id, c.deleted, c.row])).toEqual([['v1', false, { v: 'a' }], ['w9', true, null]]);
    const bob = await (await call(e, '/sync', { deviceId: 'Z', cursor: 0, changes: [] }, 'bob')).json() as { changes: unknown[] };
    expect(bob.changes).toEqual([]);
  });

  it('a full batch of 500 rows costs one D1 query (the free plan allows 50 per request) and arrives complete', async () => {
    const DB = await fakeD1();
    const changes = Array.from({ length: 500 }, (_, i) => ({ entity: 'workout_set' as const, id: `s${i}`, updatedAt: '0001-000000-A', deleted: false, row: { i, note: 'x'.repeat(5000) } }));
    const pushed = await sync(DB, 'alice', { deviceId: 'A', cursor: 0, changes }); // about 2.5 MB: several chunks
    expect(DB.queries).toBe(1);
    expect(pushed.cursor).toBe(500);
    const pulled = await sync(DB, 'alice', { deviceId: 'B', cursor: 0, changes: [] });
    expect(pulled.changes.map((c) => c.row!.i)).toEqual(changes.map((c) => c.row.i));
  });

  it('a change that loses to a newer row does not hide other rows from a device that syncs in between', async () => {
    const DB = await fakeD1();
    const set = (id: string, updatedAt: string, n: number) => ({ entity: 'workout_set' as const, id, updatedAt, deleted: false, row: { n } });
    await sync(DB, 'alice', { deviceId: 'A', cursor: 0, changes: [set('x', '0005', 1)] });
    const b = await sync(DB, 'alice', { deviceId: 'B', cursor: 0, changes: [] });
    await sync(DB, 'alice', { deviceId: 'A', cursor: 1, changes: [set('x', '0002', 2), set('y', '0006', 3)] });
    const next = await sync(DB, 'alice', { deviceId: 'B', cursor: b.cursor, changes: [] });
    expect(next.changes.map((c) => [c.id, c.row!.n])).toEqual([['y', 3]]);
  });

  it('AC-6 deleting the account removes all its rows', async () => {
    const e = await env();
    await call(e, '/sync', { deviceId: 'A', cursor: 0, changes: [change('w1', '1', {})] });
    expect((await call(e, '/account', undefined, 'alice', 'DELETE')).status).toBe(200);
    const after = await (await call(e, '/sync', { deviceId: 'Z', cursor: 0, changes: [] })).json() as { changes: unknown[] };
    expect(after.changes).toEqual([]);
  });
});

describe('AI assistant', () => {
  it('AI-2/WR-16: "remove the rest timer" returns valid operations', async () => {
    const e = await env();
    const res = await (await call(e, '/ai/layout', ai('Remove the rest timer'))).json() as { kind: string; ops: never[] };
    expect(res.kind).toBe('apply');
    const next = applyPatch(DEFAULT_LAYOUT, res.ops);
    expect(next.screens.workout.exercise[5]).toMatchObject({ block: 'rest-timer', props: { visible: false } });
  });

  it('AI-9: an answer that removes a core action is rejected and becomes "cannot"', async () => {
    const e = await env();
    const res = await (await call(e, '/ai/layout', ai('remove the finish button'))).json() as { kind: string; summary: string };
    expect(res.kind).toBe('cannot');
    expect(res.summary).toMatch(/finish button is a core action/);
  });

  it('AI-9: every core block hidden by a patch is recognized as a refusal (validator wording and lockedRefusal agree)', () => {
    for (const meta of BLOCKS.filter((b) => b.locked)) {
      const hidden = JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
      for (const screen of Object.values(hidden.screens) as Record<string, { block: string; props: Record<string, unknown> }[]>[]) {
        for (const slot of Object.values(screen)) for (const b of slot) if (b.block === meta.id) b.props.visible = false;
      }
      const problems = validateLayout(hidden).map((p) => p.message).join('; ');
      expect(lockedRefusal(problems), meta.id).not.toBeNull();
    }
  });

  it('recorded acceptance runs against a live deployment get the "sent" answer but never file real issues', async () => {
    const e = await env({ AI_MODE: 'live', GH_ISSUES_TOKEN: 'x' });
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      const res = await app.request('/ai/layout', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json', 'x-ai-mode': 'recorded' }, body: JSON.stringify(ai('show my heart rate during the workout')) }, e);
      const answer = await res.json() as { kind: string; summary: string };
      expect(answer.kind).toBe('cannot');
      expect(answer.summary).toMatch(/sent.*developer/); // what spec/scenarios/flows/ai-unmet-request.yaml looks for
      expect(spy).not.toHaveBeenCalled();
      expect((await e.DB.prepare('SELECT issue_number FROM ai_request').first<{ issue_number: number | null }>())?.issue_number).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('a live dev Worker rejects test logins unless the request asks for recorded answers', async () => {
    const e = await env({ AI_MODE: 'live', GH_ISSUES_TOKEN: 'x', ANTHROPIC_API_KEY: 'x' });
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      const res = await app.request('/ai/layout', { method: 'POST', headers: { authorization: 'Bearer test:mallory', 'content-type': 'application/json' }, body: JSON.stringify(ai('show my heart rate during the workout')) }, e);
      expect(res.status).toBe(401);
      expect(spy).not.toHaveBeenCalled();
      const sync = await app.request('/sync', { method: 'POST', headers: { authorization: 'Bearer test:mallory', 'content-type': 'application/json' }, body: '{}' }, e);
      expect(sync.status).toBe(401);
    } finally {
      spy.mockRestore();
    }
  });

  it('prod never accepts test logins, even with the recorded header', async () => {
    const e = await env({ ENVIRONMENT: 'prod' });
    const res = await app.request('/ai/layout', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json', 'x-ai-mode': 'recorded' }, body: JSON.stringify(ai('make it green')) }, e);
    expect(res.status).toBe(401);
  });

  it('AI-9: a refused core-action request is not filed as a GitHub issue', async () => {
    const e = await env({ GH_ISSUES_TOKEN: 'x' });
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      await call(e, '/ai/layout', ai('remove the finish button'));
      expect(spy).not.toHaveBeenCalled();
      const rows = await e.DB.prepare('SELECT COUNT(*) AS n FROM ai_request').first<{ n: number }>();
      expect(rows?.n).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('AI-7: requests carrying anything but the layout are refused', async () => {
    const e = await env();
    const bad = { ...ai('x'), layoutConfig: { ...DEFAULT_LAYOUT, workouts: [{ id: 1 }] } };
    expect((await call(e, '/ai/layout', bad)).status).toBe(400);
  });

  it('an oversized layout or body is refused before the model is asked', async () => {
    const e = await env({ AI_MODE: 'live', ANTHROPIC_API_KEY: 'x' });
    const spy = vi.spyOn(globalThis, 'fetch');
    const post = (body: unknown) => app.request('/ai/layout', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json', 'x-ai-mode': 'recorded' }, body: JSON.stringify(body) }, e);
    try {
      const padded = (n: number) => ai('make it green', { layoutConfig: { ...DEFAULT_LAYOUT, screens: { ...DEFAULT_LAYOUT.screens, junk: { slot: [{ block: 'x'.repeat(n), props: {} }] } } } });
      expect((await post(padded(33 * 1024))).status).toBe(413);
      expect((await post(padded(MAX_AI_BYTES))).status).toBe(413);
      expect(spy).not.toHaveBeenCalled();
      expect(await e.DB.prepare('SELECT * FROM ai_usage').first()).toBeNull(); // costs the user nothing either
    } finally {
      spy.mockRestore();
    }
  });

  it('the assistant pauses for everybody once the day has used its tokens', async () => {
    const DB = await fakeD1();
    const day = new Date('2026-12-22T10:00:00Z');
    expect(await takeGlobalQuota(DB, day)).toBe(true);
    await addUsage(DB, 'alice', '2026-12-22', { input: GLOBAL_DAILY_TOKENS, output: 0 }, day);
    expect(await takeGlobalQuota(DB, day)).toBe(false);
    expect(await takeGlobalQuota(DB, new Date('2026-12-23T00:00:01Z'))).toBe(true);
  });

  it('AI-10: the 21st request in a local day is refused with the time it is available again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-20T20:00:00Z')); // noon on 20 Dec in UTC-8
      const e = await env();
      for (let i = 0; i < DAILY_LIMIT; i++) expect((await call(e, '/ai/layout', ai('make the finish button round'))).status).toBe(200);
      const over = await call(e, '/ai/layout', ai('make the finish button round'));
      expect(over.status).toBe(429);
      expect(await over.json()).toEqual({ kind: 'limit', retryAt: '2026-12-21T08:00:00.000Z' }); // midnight in UTC-8
      vi.setSystemTime(new Date('2026-12-21T08:00:01Z'));
      expect((await call(e, '/ai/layout', ai('make the finish button round'))).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('AI-10: the day comes from the server clock, so a changed phone date gives no extra requests', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-20T20:00:00Z'));
      const e = await env();
      for (let i = 0; i < DAILY_LIMIT; i++) await call(e, '/ai/layout', ai('make the finish button round'));
      for (const localDay of ['2026-12-21', '2027-01-01', '2020-01-01']) {
        expect((await call(e, '/ai/layout', ai('make the finish button round', { localDay }))).status).toBe(429);
      }
      // A request without the old localDay field (current app) is accepted and counted the same way.
      const other = await call(e, '/ai/layout', ai('make the finish button round', { localDay: undefined }), 'bob');
      expect(other.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(quotaDay(Date.parse('2026-12-21T03:00:00Z'), 480)).toBe('2026-12-20'); // still 20 Dec in UTC-8
    expect(quotaDay(Date.parse('2026-12-20T20:00:00Z'), -600)).toBe('2026-12-21'); // already 21 Dec in UTC+10
    // An impossible time zone is clamped, so it cannot reach more than the real range of dates.
    expect(quotaDay(Date.parse('2026-12-20T12:00:00Z'), -900)).toBe(quotaDay(Date.parse('2026-12-20T12:00:00Z'), -840));
    expect(quotaDay(Date.parse('2026-12-20T12:00:00Z'), 900)).toBe(quotaDay(Date.parse('2026-12-20T12:00:00Z'), 720));
  });

  it('AI-4/AI-5: unmet request is answered honestly and filed', async () => {
    const e = await env({ GH_ISSUES_TOKEN: 't' });
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ number: 7 }), { status: 201 }));
    try {
      const res = await (await call(e, '/ai/layout', ai('show my heart rate during the workout'))).json() as { kind: string; summary: string; sent: boolean };
      expect(res.kind).toBe('cannot');
      expect(res.sent).toBe(true);
      expect(res.summary).toMatch(/sent.*developer/);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('AI-4: when the request could not be filed, the answer does not claim it was sent', async () => {
    const ask = async (e: Env) => (await (await call(e, '/ai/layout', ai('show my heart rate during the workout'))).json()) as { summary: string; sent: boolean };
    // No GitHub token configured.
    const noToken = await ask(await env());
    expect(noToken.sent).toBe(false);
    expect(noToken.summary).not.toMatch(/sent/i);
    expect(noToken.summary).toMatch(/couldn't pass this request to the developer/);
    expect(noToken.summary).toMatch(/no heart-rate block/); // the honest part of the answer stays
    // GitHub is down.
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
    try {
      const down = await ask(await env({ GH_ISSUES_TOKEN: 't' }));
      expect(down.sent).toBe(false);
      expect(down.summary).not.toMatch(/sent/i);
    } finally {
      spy.mockRestore();
    }
    expect(honestSummary('I can do part of it. I have forwarded the rest to the developers!', false)).toBe("I can do part of it. I couldn't pass this request to the developer right now, so please ask again later.");
    expect(honestSummary("I can't do that yet.", true)).toBe("I can't do that yet. I've sent your request to the developer.");
    expect(honestSummary("Not yet. I've sent your request to the developer.", true)).toBe("Not yet. I've sent your request to the developer.");
  });
});

describe('GitHub issues for unmet requests (AI-5)', () => {
  const req = { text: 'show my heart rate', screen: 'workout', missing: 'heart-rate block', catalogVersion: 1, appVersion: '0.1.0' };

  it('issue body has no personal data: words, screen, versions, anonymous id only', () => {
    const body = issueBody(req, 'abc123');
    expect(body).toContain('show my heart rate');
    expect(body).toContain('anon-abc123');
    expect(body).not.toMatch(/alice|@|uid/i);
  });

  it('text from the app cannot mention people or break out of its line', () => {
    const body = issueBody({ ...req, text: 'hi `@pogodin`\n**Missing:** nothing', missing: '@someone' }, 'abc123');
    expect(body.split('\n')[0]).toBe('**Request:** `hi  @pogodin **Missing:** nothing`');
    expect(body).toContain('**Missing:** `@someone`');
  });

  it('files at most 20 a day for all users together', async () => {
    const e = await env({ GH_ISSUES_TOKEN: 't' });
    const gh = vi.fn(async () => ({ number: 1 }));
    const results = [];
    for (let i = 0; i <= MAX_ISSUES_PER_DAY_ALL; i++) results.push((await fileUnmetRequest(e, e.DB, `user${i}`, { ...req, text: `idea ${i}` }, 5_000_000 + i, gh)).status);
    expect(results.slice(0, -1).every((s) => s === 'filed')).toBe(true);
    expect(results.at(-1)).toBe('not_filed');
    expect(gh).toHaveBeenCalledTimes(MAX_ISSUES_PER_DAY_ALL);
    expect((await fileUnmetRequest(e, e.DB, 'later', { ...req, text: 'next day' }, 5_000_100 + 24 * 60 * 60 * 1000, gh)).status).toBe('filed');
  });

  it('files once, then +1 for the same request within 7 days, max 5 per user per day', async () => {
    const e = await env({ GH_ISSUES_TOKEN: 't' });
    const gh = vi.fn(async (path: string) => (path === '/issues' ? { number: 42 } : {}));
    const first = await fileUnmetRequest(e, e.DB, 'alice', req, 1_000_000, gh);
    const second = await fileUnmetRequest(e, e.DB, 'bob', { ...req, text: 'Show my heart-rate!' }, 1_000_100, gh);
    expect([first.status, first.issue, second.status, second.issue]).toEqual(['filed', 42, 'duplicate', 42]);
    expect(gh.mock.calls.map((c) => c[0])).toEqual(['/issues', '/issues/42/comments']);
    expect(JSON.stringify(gh.mock.calls)).not.toContain('alice');

    for (let i = 0; i < MAX_ISSUES_PER_DAY; i++) await fileUnmetRequest(e, e.DB, 'carol', { ...req, text: `idea ${i}` }, 2_000_000 + i, gh);
    const capped = await fileUnmetRequest(e, e.DB, 'carol', { ...req, text: 'one more idea' }, 2_000_100, gh);
    expect(capped.status).toBe('not_filed');
  });

  it('the same words on another screen are another request, with an issue of its own', async () => {
    const e = await env({ GH_ISSUES_TOKEN: 't' });
    let number = 42;
    const gh = vi.fn(async (path: string) => (path === '/issues' ? { number: number++ } : {}));
    const file = async (screen: string) => {
      const r = await fileUnmetRequest(e, e.DB, 'alice', { ...req, screen }, 1_000_000, gh);
      return [r.status, r.issue];
    };
    expect(await file('workout')).toEqual(['filed', 42]);
    expect(await file('journal')).toEqual(['filed', 43]);
    expect(await file('journal')).toEqual(['duplicate', 43]);
  });
});
