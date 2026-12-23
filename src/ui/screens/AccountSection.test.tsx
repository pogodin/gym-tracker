// @vitest-environment happy-dom
// AC-1: the account buttons do what they say. Rendered in a DOM and pressed; the features behind them are stand-ins.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../../platform/auth';

const identity = vi.hoisted(() => ({
  account: null as Account | null,
  requestSync: vi.fn(async () => true),
  continueWithGoogle: vi.fn(async (): Promise<Account | null> => null),
}));
vi.mock('../../features/identity', () => ({
  accountsAvailable: () => true,
  useAccount: () => identity.account,
  requestSync: identity.requestSync,
  continueWithGoogle: identity.continueWithGoogle,
  authErrorText: (e: Error) => `Could not sign in: ${e.message}`,
  signUpWithEmail: vi.fn(), signInWithEmail: vi.fn(), signOut: vi.fn(), sendPasswordReset: vi.fn(), deleteFirebaseUser: vi.fn(),
}));
vi.mock('../../features/data', () => ({ useAction: () => vi.fn() }));

import { AccountSection } from './AccountSection';

const linked: Account = { uid: 'u1', anonymous: false, email: 'a@example.com', provider: 'google' };
const onMessage = vi.fn();
let host: HTMLElement;
let root: Root;

const dialog = () => document.querySelector('[role="dialog"]');
async function press(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
  if (!button) throw new Error(`No button "${label}"`);
  await act(async () => { button.click(); });
}
async function show(account: Account | null) {
  identity.account = account;
  await act(async () => { root.render(<AccountSection onMessage={onMessage} />); });
}

describe('account buttons (AC-1)', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.clearAllMocks();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });

  it('"Continue with Google" signs in, closes the sheet and starts a sync', async () => {
    await show(null);
    await press('Back up and sync');
    await press('Continue with Google');
    expect(identity.continueWithGoogle).toHaveBeenCalledTimes(1);
    expect(identity.requestSync).toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('a failed Google sign-in keeps the sheet open and says why', async () => {
    identity.continueWithGoogle.mockRejectedValueOnce(new Error('no network'));
    await show(null);
    await press('Back up and sync');
    await press('Continue with Google');
    expect(dialog()?.textContent).toContain('Could not sign in: no network');
    expect(identity.requestSync).not.toHaveBeenCalled();
  });

  it('"Sync now" runs a sync and says so when it is done', async () => {
    await show(linked);
    await press('Account');
    expect(identity.requestSync).not.toHaveBeenCalled();
    await press('Sync now');
    expect(identity.requestSync).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith('Synced.');
    expect(dialog()).toBeNull();
  });

  it('"Sync now" never says "Synced." when the sync failed, for example offline', async () => {
    identity.requestSync.mockResolvedValueOnce(false);
    await show(linked);
    await press('Account');
    await press('Sync now');
    expect(onMessage).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('Could not sync');
  });
});
