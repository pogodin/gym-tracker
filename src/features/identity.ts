// Who the app talks to the Worker as. Until Firebase sign-in is configured (AC-1), dev builds use a
// per-install test identity that only the dev Worker accepts; sync stays off without a real account.
import type { DataContext } from '../data/context';
import { setTokenProvider } from './api';

export function initIdentity(ctx: DataContext) {
  if (import.meta.env.VITE_AUTH_MODE === 'test') {
    setTokenProvider(async () => `test:${ctx.deviceId}`);
  }
}

/** Sync runs only for a signed-in (linked) account. */
export const syncEnabled = () => false;
