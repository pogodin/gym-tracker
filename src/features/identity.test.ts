// AC-1: linking the anonymous user to Google or email keeps the same Firebase user, so Firebase sends
// no auth-state change. The app must still show the account as signed in and start syncing.
import { describe, expect, it, vi } from 'vitest';

const anon = { uid: 'u1', anonymous: true, email: null, provider: null };
const linked = { uid: 'u1', anonymous: false, email: 'sergey@example.com', provider: 'google' as const };

vi.mock('../platform/auth', () => ({
  firebaseEnabled: () => true,
  ensureSignedIn: vi.fn(async () => anon),
  idToken: vi.fn(async () => 'token'),
  onAccountChange: vi.fn(() => () => {}),   // Firebase does not fire on link
  continueWithGoogle: vi.fn(async () => linked),
  signUpWithEmail: vi.fn(async () => linked),
  signInWithEmail: vi.fn(async () => linked),
  signOut: vi.fn(async () => anon),
  authErrorText: () => '',
  deleteFirebaseUser: vi.fn(),
  sendPasswordReset: vi.fn(),
}));
vi.mock('./api', () => ({ apiConfigured: () => true, apiFetch: vi.fn(), setTokenProvider: vi.fn() }));
const syncOnce = vi.fn(async () => ({ pulled: 0 }));
vi.mock('../sync/engine', () => ({ syncOnce: (...a: unknown[]) => syncOnce(...(a as [])) }));

describe('sign-in updates the account and starts sync (AC-1)', () => {
  it('after linking with Google the account is linked and a sync runs', async () => {
    const id = await import('./identity');
    id.initIdentity({} as never, () => {});
    await vi.waitFor(() => expect(id.syncEnabled()).toBe(false)); // anonymous at start: no sync
    await id.continueWithGoogle();
    expect(id.syncEnabled()).toBe(true);
    await vi.waitFor(() => expect(syncOnce).toHaveBeenCalledTimes(1));
    await id.signOut();
    expect(id.syncEnabled()).toBe(false);
  });
});
