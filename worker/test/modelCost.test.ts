// AI-10: what the model really used counts towards the day's total for everybody, on every path that asks the model.
// Recorded answers cost nothing, so these requests carry real signed tokens and the model is a stand-in that says what it used.
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { app } from '../src/index';
import { GLOBAL_DAILY_TOKENS } from '../src/ai';
import type { Env } from '../src/env';
import { DEFAULT_LAYOUT } from '../../src/ui/layout/defaultLayout';
import { fakeD1 } from './fakeD1';

vi.mock('../../src/ui/blocks/catalog', () => ({ GENERATED_CATALOG: [
  { id: 'week-count', slots: ['journal.footer'], description: 'Workouts this week', issue: 501 },
] }));

const PROJECT = 'gym-test';
let privateKey: CryptoKey;
let env: Env;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (String(url) === 'https://api.anthropic.com/v1/messages'
    ? Response.json({
      content: [{ type: 'tool_use', name: 'apply', input: { ops: [{ op: 'replace', path: '/theme/accent', value: 'green' }], summary: 'Done.' } }],
      usage: { input_tokens: GLOBAL_DAILY_TOKENS - 500, output_tokens: 500 }, // one answer that uses up the whole day
    })
    : Response.json({ keys: [jwk] })));
});
afterAll(() => { vi.restoreAllMocks(); });
beforeEach(async () => { env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: PROJECT, AI_MODE: 'live', ENVIRONMENT: 'prod' }; });

async function post(path: string, uid: string, body: Record<string, unknown>) {
  const token = await new SignJWT({ firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['1'] } } })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject(uid).setIssuer(`https://securetoken.google.com/${PROJECT}`).setAudience(PROJECT)
    .setIssuedAt().setExpirationTime('1h').sign(privateKey);
  return app.request(path, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ layoutConfig: DEFAULT_LAYOUT, catalogVersion: 2, appVersion: '0.2.0', tzOffsetMin: 0, ...body }),
  }, env);
}
const ask = (uid: string) => post('/ai/layout', uid, { text: 'make the app green', screen: 'journal' });

it('AI-10: the tokens of a request count: once the day has used them, the assistant is busy for everybody', async () => {
  expect((await ask('alice')).status).toBe(200);
  const next = await ask('bob');
  expect([next.status, await next.json()]).toEqual([503, { error: 'assistant busy' }]);
});

it('AI-10: the tokens of a delivered request count towards the day\'s total too', async () => {
  await env.DB.prepare("INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, status, issue_number, created_at) VALUES ('r1', 'alice', 'x', 'x', 'x', 'journal', 'filed', 501, 1)").run();
  const delivered = await post('/ai/deliver', 'alice', { id: 'r1' });
  expect([delivered.status, ((await delivered.json()) as { kind: string }).kind]).toEqual([200, 'apply']);
  const next = await ask('bob');
  expect([next.status, await next.json()]).toEqual([503, { error: 'assistant busy' }]);
});
