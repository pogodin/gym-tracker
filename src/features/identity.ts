// Who the app talks to the Worker as, and when sync runs (AC-1, AC-2).
// Android builds with VITE_AUTH_MODE=firebase use Firebase Auth (anonymous first, then Google or email).
// Web and acceptance-test builds use a per-install test identity that only the dev Worker accepts.
import { useSyncExternalStore } from 'react';
import type { DataContext } from '../data/context';
import { apiConfigured, apiFetch, setTokenProvider } from './api';
import { syncOnce, type SyncResponse, type Transport } from '../sync/engine';
import * as auth from '../platform/auth';
import { reportError } from '../platform/crashes';
import { ensureSignedIn, firebaseEnabled, idToken, onAccountChange, type Account } from '../platform/auth';

let account: Account | null = null;
const listeners = new Set<() => void>();
function setAccount(a: Account | null) {
  account = a;
  listeners.forEach((l) => l());
}

export function useAccount(): Account | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => account);
}
export const accountsAvailable = () => firebaseEnabled();

/** Sync runs only for a linked (non-anonymous) account and when the Worker URL is configured. */
export const syncEnabled = () => apiConfigured() && !!account && !account.anonymous;

let onSynced: () => void = () => {};
let ctxRef: DataContext | null = null;
let running: Promise<boolean> | null = null;

async function send(body: Parameters<Transport>[0]): Promise<SyncResponse> {
  const post = (freshToken: boolean) => apiFetch('/sync', { method: 'POST', body: JSON.stringify(body) }, freshToken);
  let res = await post(false);
  // 403: the token is still the anonymous one from before the user signed in.
  if (res.status === 403) res = await post(true);
  if (!res.ok) throw new Error(`sync ${res.status}`);
  return (await res.json()) as SyncResponse;
}

/**
 * Runs one sync now (coalesced). Safe to call often: start, resume, after a workout, every few minutes.
 * Never throws: false means it did not finish (offline, server error, not signed in).
 */
export function requestSync(): Promise<boolean> {
  if (!ctxRef || !syncEnabled()) return Promise.resolve(false);
  const ctx = ctxRef;
  running ??= (async () => {
    try {
      let pulled = 0;
      try {
        // A long history (first sign-in, an import) goes up in several batches, all in this run.
        for (let more = true; more;) {
          const r = await syncOnce(ctx, send);
          pulled += r.pulled;
          more = r.more;
        }
      } finally {
        if (pulled > 0) onSynced();
      }
      return true;
    } catch (e) {
      // Offline or server error: the outbox keeps the changes; the next run retries. The user is not told, so
      // anything but being offline is reported: a sync that never works would otherwise stay unknown.
      void reportError(e, 'sync');
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

/** `onReady` runs whenever the app can talk to the server as someone new: at start and after signing in. */
export function initIdentity(ctx: DataContext, afterPull: () => void, onReady: () => void = () => {}) {
  ctxRef = ctx;
  onSynced = afterPull;
  if (firebaseEnabled()) {
    setTokenProvider(idToken);
    onAccountChange((a) => {
      const wasLinked = account && !account.anonymous;
      setAccount(a);
      if (a && !a.anonymous && !wasLinked) { void requestSync(); onReady(); }
    });
    void ensureSignedIn().then((a) => { setAccount(a); void requestSync(); onReady(); }).catch(() => setAccount(null));
  } else if (import.meta.env.VITE_AUTH_MODE === 'test') {
    setTokenProvider(async () => `test:${ctx.deviceId}`);
    onReady();
  }
}

/**
 * Sign-in actions for screens: screens go through features, not the platform wrappers.
 * Linking the anonymous user to Google or email keeps the same Firebase user, so Firebase sends
 * no auth-state change: the account returned by the action is applied here, and sync starts.
 */
function tracked<A extends unknown[]>(fn: (...args: A) => Promise<Account | null>) {
  return async (...args: A): Promise<Account | null> => {
    const result = await fn(...args);
    const wasLinked = !!account && !account.anonymous;
    setAccount(result);
    if (result && !result.anonymous && !wasLinked) void requestSync();
    return result;
  };
}
export const continueWithGoogle = tracked(auth.continueWithGoogle);
export const signUpWithEmail = tracked(auth.signUpWithEmail);
export const signInWithEmail = tracked(auth.signInWithEmail);
export const signOut = tracked(auth.signOut);
export { authErrorText, deleteFirebaseUser, sendPasswordReset } from '../platform/auth';
