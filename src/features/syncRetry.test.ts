// AC-1: right after signing in, the cached token can still be the anonymous one, which the server refuses with 403.
// The app must ask for a fresh token and send the same changes again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transport } from '../sync/engine';

const linked = { uid: 'u1', anonymous: false, email: 'a@example.com', provider: 'google' as const };

vi.mock('../platform/auth', () => ({
  firebaseEnabled: () => true,
  ensureSignedIn: vi.fn(async () => linked),
  idToken: vi.fn(async (fresh?: boolean) => (fresh ? 'fresh' : 'cached')),
  onAccountChange: vi.fn(() => () => {}),
  continueWithGoogle: vi.fn(), signUpWithEmail: vi.fn(), signInWithEmail: vi.fn(), signOut: vi.fn(),
  authErrorText: () => '', deleteFirebaseUser: vi.fn(), sendPasswordReset: vi.fn(),
}));

const body: Parameters<Transport>[0] = { deviceId: 'A', cursor: 0, changes: [] };
const outcome = vi.fn();
vi.mock('../sync/engine', () => ({
  syncOnce: async (_ctx: unknown, send: Transport) => {
    try { outcome(await send(body)); } catch (e) { outcome(e); throw e; }
    return { pulled: 0, more: false };
  },
}));

const server = vi.fn<typeof fetch>();
const tokensSent = () => server.mock.calls.map(([, init]) => (init?.headers as Record<string, string>).authorization);

async function syncOnStart() {
  const id = await import('./identity');
  id.initIdentity({} as never, () => {});
  await vi.waitFor(() => expect(outcome).toHaveBeenCalledTimes(1));
  return id;
}

describe('sync with an outdated token (AC-1)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('VITE_API_URL', 'https://api.test');
    vi.stubGlobal('fetch', server);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('a 403 is retried with a fresh token and the same changes', async () => {
    const answer = { cursor: 1, changes: [], more: false };
    server.mockImplementation(async (_url, init) =>
      ((init?.headers as Record<string, string>).authorization === 'Bearer fresh' ? Response.json(answer) : new Response(null, { status: 403 })));
    await syncOnStart();
    expect(tokensSent()).toEqual(['Bearer cached', 'Bearer fresh']);
    expect(server.mock.calls.map(([, init]) => init?.body)).toEqual([JSON.stringify(body), JSON.stringify(body)]);
    expect(outcome).toHaveBeenCalledWith(answer);
  });

  it('a second 403 ends the attempt instead of looping', async () => {
    server.mockImplementation(async () => new Response(null, { status: 403 }));
    await syncOnStart();
    expect(server).toHaveBeenCalledTimes(2);
    expect(outcome.mock.calls[0][0]).toBeInstanceOf(Error);
  });
  it('requestSync tells its caller whether the sync worked', async () => {
    server.mockImplementation(async () => Response.json({ cursor: 1, changes: [], more: false }));
    const id = await syncOnStart();
    await vi.waitFor(async () => expect(await id.requestSync()).toBe(true));
    server.mockRejectedValue(new TypeError('Failed to fetch')); // offline
    expect(await id.requestSync()).toBe(false);
    server.mockImplementation(async () => new Response(null, { status: 500 }));
    expect(await id.requestSync()).toBe(false);
  });
});
