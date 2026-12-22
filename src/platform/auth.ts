// AC-1: Firebase Auth through the native plugin. Every install signs in anonymously on first launch
// (architecture §5); Google or email links that anonymous user so the uid, and its AI quota, stay the same.
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication, type User } from '@capacitor-firebase/authentication';

export interface Account {
  uid: string;
  anonymous: boolean;
  email: string | null;
  provider: 'google' | 'email' | null;
}

/** Native Firebase is used only in Android/iOS builds made with VITE_AUTH_MODE=firebase. */
export const firebaseEnabled = () => Capacitor.isNativePlatform() && import.meta.env.VITE_AUTH_MODE === 'firebase';

function toAccount(u: User | null): Account | null {
  if (!u) return null;
  const ids = u.providerData.map((p) => p.providerId);
  return {
    uid: u.uid,
    anonymous: u.isAnonymous,
    email: u.email,
    provider: ids.includes('google.com') ? 'google' : ids.includes('password') ? 'email' : null,
  };
}

export async function currentAccount(): Promise<Account | null> {
  return toAccount((await FirebaseAuthentication.getCurrentUser()).user);
}

/** Signs in anonymously when nobody is signed in yet. */
export async function ensureSignedIn(): Promise<Account | null> {
  const existing = await currentAccount();
  if (existing) return existing;
  return toAccount((await FirebaseAuthentication.signInAnonymously()).user);
}

export async function idToken(fresh = false): Promise<string | null> {
  try {
    return (await FirebaseAuthentication.getIdToken({ forceRefresh: fresh })).token ?? null;
  } catch {
    return null;
  }
}

export function onAccountChange(fn: (a: Account | null) => void): () => void {
  const handle = FirebaseAuthentication.addListener('authStateChange', (e) => fn(toAccount(e.user)));
  return () => { void handle.then((h) => h.remove()); };
}

const code = (e: unknown) => (e as { code?: string })?.code ?? (e instanceof Error ? e.message : String(e));
const alreadyUsed = (e: unknown) => /credential-already-in-use|email-already-in-use|account-exists/i.test(code(e));

/**
 * Google: link the anonymous user; if that Google account already has a Gym Tracker user (second phone, reinstall),
 * sign in to it instead. Local data stays on the phone and is pushed by the next sync (AC-2).
 */
export async function continueWithGoogle(): Promise<Account | null> {
  const me = await currentAccount();
  if (me?.anonymous) {
    try {
      return toAccount((await FirebaseAuthentication.linkWithGoogle()).user);
    } catch (e) {
      if (!alreadyUsed(e)) throw e;
    }
  }
  return toAccount((await FirebaseAuthentication.signInWithGoogle()).user);
}

export async function signUpWithEmail(email: string, password: string): Promise<Account | null> {
  const me = await currentAccount();
  if (me?.anonymous) return toAccount((await FirebaseAuthentication.linkWithEmailAndPassword({ email, password })).user);
  return toAccount((await FirebaseAuthentication.createUserWithEmailAndPassword({ email, password })).user);
}

export async function signInWithEmail(email: string, password: string): Promise<Account | null> {
  return toAccount((await FirebaseAuthentication.signInWithEmailAndPassword({ email, password })).user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await FirebaseAuthentication.sendPasswordResetEmail({ email });
}

/** Sign out, then come back as a fresh anonymous user so the assistant keeps working. */
export async function signOut(): Promise<Account | null> {
  await FirebaseAuthentication.signOut();
  return toAccount((await FirebaseAuthentication.signInAnonymously()).user);
}

export async function deleteFirebaseUser(): Promise<void> {
  await FirebaseAuthentication.deleteUser();
}

/** Human-readable message for the common Firebase errors. */
export function authErrorText(e: unknown): string {
  const c = code(e);
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/i.test(c)) return 'Wrong email or password.';
  if (/email-already-in-use/i.test(c)) return 'This email already has an account. Choose “I have an account”.';
  if (/weak-password/i.test(c)) return 'Use at least 6 characters for the password.';
  if (/invalid-email/i.test(c)) return 'That email address doesn’t look right.';
  if (/network/i.test(c)) return 'No internet connection. Try again when online.';
  if (/requires-recent-login/i.test(c)) return 'Please sign in again, then repeat.';
  if (/cancel/i.test(c)) return '';
  return 'Something went wrong. Please try again.';
}
