// Who may use /sync, and how much it accepts (AC-1). Test logins ("Bearer test:…") are never anonymous, so these
// requests carry real signed tokens: only the place the public keys come from is replaced.
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/index';
import { MAX_ROW_CHARS, MAX_SYNC_BYTES } from '../src/sync';
import type { Env } from '../src/env';
import { DEFAULT_LAYOUT } from '../../src/ui/layout/defaultLayout';
import { fakeD1 } from './fakeD1';

const PROJECT = 'gym-test';
let privateKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ keys: [jwk] }));
});
afterAll(() => { vi.restoreAllMocks(); });

const token = (uid: string, provider: string, identities: Record<string, unknown>, issuer = PROJECT, audience = issuer) =>
  new SignJWT({ firebase: { sign_in_provider: provider, identities } })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject(uid).setIssuer(`https://securetoken.google.com/${issuer}`).setAudience(audience)
    .setIssuedAt().setExpirationTime('1h').sign(privateKey);

const prod = async (): Promise<Env> => ({ DB: await fakeD1(), FIREBASE_PROJECT_ID: PROJECT, AI_MODE: 'live', ENVIRONMENT: 'prod' });
const push = (e: Env, bearer: string, changes: unknown[]) => app.request('/sync', {
  method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
  body: JSON.stringify({ deviceId: 'A', cursor: 0, changes }),
}, e);
const ask = (e: Env, bearer: string) => app.request('/ai/layout', {
  method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
  body: JSON.stringify({ text: 'make the finish button round', screen: 'workout', layoutConfig: DEFAULT_LAYOUT, catalogVersion: 1, appVersion: '0.1.0', tzOffsetMin: 0 }),
}, e);
const row = (id: string, note = '') => ({ entity: 'workout', id, updatedAt: '0001-000000-A', deleted: false, row: { note } });
const stored = async (e: Env) => (await e.DB.prepare('SELECT COUNT(*) AS n FROM row').first<{ n: number }>())?.n;

describe('access to /sync (AC-1)', () => {
  it('an anonymous login is refused and nothing is stored', async () => {
    const e = await prod();
    const res = await push(e, await token('anon1', 'anonymous', {}), [row('w1')]);
    expect(res.status).toBe(403);
    expect(await stored(e)).toBe(0);
  });

  it('the same person can sync once the login is linked to Google', async () => {
    const e = await prod();
    const res = await push(e, await token('anon1', 'anonymous', { 'google.com': ['1'] }), [row('w1')]);
    expect(res.status).toBe(200);
    expect(await stored(e)).toBe(1);
  });

  it('a request over the size limit is refused, even when every row in it is small enough', async () => {
    const e = await prod();
    const size = MAX_ROW_CHARS - 1000;
    const rows = Array.from({ length: Math.ceil(MAX_SYNC_BYTES / size) + 1 }, (_, i) => row(`w${i}`, 'x'.repeat(size)));
    const res = await push(e, await token('u1', 'google.com', { 'google.com': ['1'] }), rows);
    expect(res.status).toBe(413);
    expect(await stored(e)).toBe(0);
  });
});

it('a server told about two Firebase projects takes sign-ins of both, and of nothing else', async () => {
  const e = { ...await prod(), FIREBASE_PROJECT_ID: 'new,old' };
  const status = async (...projects: string[]) => (await push(e, await token('u1', 'google.com', { 'google.com': ['1'] }, ...projects), [])).status;
  expect(await status('new')).toBe(200);
  expect(await status('old')).toBe(200);
  expect(await status('other')).toBe(401);
  expect(await status('new', 'old')).toBe(401); // issued by one, meant for the other
});

it('AI-10: the assistant answers people who have not signed in', async () => {
  const res = await ask({ ...(await prod()), AI_MODE: 'recorded' }, await token('anon1', 'anonymous', {}));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ kind: 'apply' });
});

describe('who may add names to the shared muscle table (TP-8)', () => {
  const ask = async (e: Env, bearer: string) => {
    const res = await app.request('/exercises/muscles', {
      method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({ names: ['Zercher Lunge'] }),
    }, e);
    const { results } = await e.DB.prepare('SELECT name FROM exercise_muscles').all<{ name: string }>();
    return [res.status, results.map((r) => r.name)];
  };

  it('an anonymous login gets an answer but its new name is not stored; after linking to Google it is', async () => {
    const e = { ...await prod(), AI_MODE: 'recorded' };
    expect(await ask(e, await token('anon1', 'anonymous', {}))).toEqual([200, []]);
    expect(await ask(e, await token('anon1', 'anonymous', { 'google.com': ['1'] }))).toEqual([200, ['Zercher Lunge']]);
  });
});
