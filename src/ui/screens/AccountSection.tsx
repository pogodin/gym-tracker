// AC-1, AC-2, AC-6: back up and sync with Google or email, sign out, delete the account.
// Shown only in builds with Firebase sign-in (Android); the app works fully without signing in.
import { useState } from 'react';
import { useAction } from '../../features/data';
import {
  accountsAvailable, requestSync, useAccount,
  authErrorText, continueWithGoogle, deleteFirebaseUser, sendPasswordReset, signInWithEmail, signOut, signUpWithEmail,
} from '../../features/identity';
import { apiConfigured, apiFetch } from '../../features/api';
import {
  DELETE_ACCOUNT_MESSAGE, SIGNED_OUT_LOST_MESSAGE, SIGNED_OUT_MESSAGE, deleteAccount as deleteAccountFlow, signOutAccount, type DeleteAccountResult,
} from '../../features/account';
import { pendingChanges, wipeLocalData } from '../../data/repos/account';
import { Confirm, Sheet } from '../kit/Sheet';
import { tid } from '../kit/tid';

const inputCls = 'mt-1 w-full rounded-xl bg-gray-100 px-3 py-2 text-base text-gray-900 dark:bg-gray-800 dark:text-gray-100';

export function AccountSection({ onMessage }: { onMessage: (m: string) => void }) {
  const account = useAccount();
  const run = useAction();
  const [sheet, setSheet] = useState<'signin' | 'email' | 'account' | 'delete' | 'unsynced' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hasAccount, setHasAccount] = useState(false);

  if (!accountsAvailable()) return null;
  const linked = !!account && !account.anonymous;

  const attempt = async (fn: () => Promise<unknown>, done: string | ((result: unknown) => string)) => {
    setBusy(true);
    setError('');
    try {
      const result = await fn();
      setSheet(null);
      setPassword('');
      onMessage(typeof done === 'string' ? done : done(result));
      await requestSync();
    } catch (e) {
      setError(authErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async () => {
    setBusy(true);
    setError('');
    try {
      if (await requestSync()) {
        setSheet(null);
        onMessage('Synced.');
      } else {
        setError('Could not sync. Your changes are safe on this phone, and the app will try again by itself.');
      }
    } finally {
      setBusy(false);
    }
  };

  // Sign-out saves to the account first, then clears the phone. Offline with unsaved changes: ask before losing them.
  const signOutNow = async (force: boolean) => {
    setBusy(true);
    setError('');
    try {
      const result = await signOutAccount({
        sync: requestSync, pendingChanges: () => run(pendingChanges), signOut, wipeLocalData: () => run(wipeLocalData),
      }, force);
      if (result.kind === 'unsynced') {
        setSheet('unsynced');
      } else {
        setSheet(null);
        onMessage(result.lost > 0 ? SIGNED_OUT_LOST_MESSAGE : SIGNED_OUT_MESSAGE);
      }
    } catch (e) {
      setError(authErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = () => attempt(() => deleteAccountFlow({
    deleteCloudData: async () => {
      if (!apiConfigured()) return;
      const res = await apiFetch('/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('network');
    },
    wipeLocalData: () => run(wipeLocalData),
    deleteLogin: deleteFirebaseUser,
    signOut,
  }), (result) => DELETE_ACCOUNT_MESSAGE[result as DeleteAccountResult]);

  return (
    <div className="border-b border-gray-100 dark:border-gray-800">
      {linked ? (
        <button {...tid('account')} onClick={() => { setError(''); setSheet('account'); }} className="flex w-full items-center justify-between px-4 py-3.5 text-left">
          <span>Account</span>
          <span className="truncate pl-4 text-gray-500">{account.email ?? 'Signed in'}</span>
        </button>
      ) : (
        <button {...tid('account-signin')} onClick={() => { setError(''); setSheet('signin'); }} className="flex w-full items-center justify-between px-4 py-3.5 text-left">
          <span>Back up and sync</span>
          <span className="text-accent-600">Sign in</span>
        </button>
      )}

      <Sheet open={sheet === 'signin'} onClose={() => setSheet(null)} title="Back up and sync">
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
          Sign in to keep your workouts safe and see them on another phone. Everything you already logged stays.
        </p>
        <div className="flex flex-col gap-2">
          <button {...tid('account-google')} disabled={busy} className="rounded-xl bg-accent-600 py-3 font-semibold text-white disabled:opacity-50"
            onClick={() => attempt(continueWithGoogle, 'Signed in. Your data now syncs.')}>Continue with Google</button>
          <button {...tid('account-email')} disabled={busy} className="rounded-xl bg-gray-100 py-3 font-semibold dark:bg-gray-800"
            onClick={() => { setError(''); setSheet('email'); }}>Use email</button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </Sheet>

      <Sheet open={sheet === 'email'} onClose={() => setSheet(null)} title={hasAccount ? 'Sign in with email' : 'Create an account'}>
        <form onSubmit={(e) => {
          e.preventDefault();
          void attempt(() => (hasAccount ? signInWithEmail(email.trim(), password) : signUpWithEmail(email.trim(), password)),
            'Signed in. Your data now syncs.');
        }}>
          <label className="block text-sm text-gray-500">Email
            <input {...tid('account-email-input')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </label>
          <label className="mt-3 block text-sm text-gray-500">Password
            <input {...tid('account-password-input')} type="password" autoComplete={hasAccount ? 'current-password' : 'new-password'}
              value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </label>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <button {...tid('account-email-submit')} type="submit" disabled={busy || !email || !password}
            className="mt-4 w-full rounded-xl bg-accent-600 py-3 font-semibold text-white disabled:opacity-50">
            {hasAccount ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <div className="mt-3 flex justify-between text-sm">
          <button className="text-accent-600" onClick={() => { setError(''); setHasAccount(!hasAccount); }}>
            {hasAccount ? 'New here? Create an account' : 'I have an account'}
          </button>
          {hasAccount && (
            <button className="text-gray-500" disabled={!email} onClick={() => attempt(() => sendPasswordReset(email.trim()), 'Password reset email sent.')}>
              Forgot password?
            </button>
          )}
        </div>
      </Sheet>

      <Sheet open={sheet === 'account'} onClose={() => setSheet(null)} title="Account">
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
          Signed in{account?.email ? ` as ${account.email}` : ''}{account?.provider === 'google' ? ' with Google' : ''}. Your data syncs automatically. Signing out removes it from this phone; it stays in your account.
        </p>
        <div className="flex flex-col gap-2">
          <button {...tid('account-sync')} disabled={busy} className="rounded-xl bg-gray-100 py-3 font-semibold dark:bg-gray-800"
            onClick={() => void syncNow()}>Sync now</button>
          <button {...tid('account-signout')} disabled={busy} className="rounded-xl bg-gray-100 py-3 font-semibold dark:bg-gray-800"
            onClick={() => void signOutNow(false)}>Sign out</button>
          <button {...tid('account-delete')} disabled={busy} className="rounded-xl py-3 font-semibold text-red-600"
            onClick={() => { setError(''); setSheet('delete'); }}>Delete account</button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </Sheet>

      <Confirm open={sheet === 'unsynced'} danger title="Some changes are not saved yet" confirmLabel={busy ? 'Signing out…' : 'Sign out anyway'} cancelLabel="Stay signed in"
        message={error || "Your latest changes could not be saved to your account (no connection). If you sign out now they will be lost. Connect to the internet and try again to keep them."}
        onCancel={() => setSheet(null)} onConfirm={() => { if (!busy) void signOutNow(true); }} />

      <Confirm open={sheet === 'delete'} danger title="Delete account?" confirmLabel={busy ? 'Deleting…' : 'Delete everything'}
        message={error || "This permanently deletes your account, every workout, template and setting, on this phone and in the cloud. It can't be undone."}
        onCancel={() => setSheet(null)} onConfirm={() => { if (!busy) void deleteAccount(); }} />
    </div>
  );
}
