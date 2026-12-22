// Verifies the Firebase ID token sent as "Authorization: Bearer <token>" (architecture §5).
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Env } from './env';

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export interface Identity { uid: string; anonymous: boolean }

/**
 * Test logins ("Bearer test:<uid>") are for acceptance runs only: outside prod, with AUTH_MODE=test,
 * and only on requests that get recorded AI answers (a recorded Worker, or the recorded header). Such requests never call the model
 * and never file real issues, so a public dev Worker cannot be used to spend the API key or to
 * file issues with a made-up login. Their ids keep the "test:" prefix, so a made-up login can never
 * name a real user's rows (a Firebase uid is only letters and digits).
 */
export async function verifyRequest(header: string | undefined, env: Env, acceptanceRun = false): Promise<Identity | null> {
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (token.startsWith('test:')) {
    if (!(env.AUTH_MODE === 'test' && env.ENVIRONMENT !== 'prod' && acceptanceRun)) return null;
    const uid = token.slice(5);
    return /^[\w-]{1,128}$/.test(uid) ? { uid: token, anonymous: false } : null;
  }
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      audience: env.FIREBASE_PROJECT_ID,
    });
    return typeof payload.sub === 'string' && payload.sub ? { uid: payload.sub, anonymous: isAnonymous(payload.firebase) } : null;
  } catch {
    return null;
  }
}

/**
 * True for a login nobody has linked to Google or email yet. After linking, `sign_in_provider` may still say
 * "anonymous", so the linked identities decide.
 */
export function isAnonymous(claim: unknown): boolean {
  const { sign_in_provider: provider, identities } = (claim ?? {}) as { sign_in_provider?: string; identities?: Record<string, unknown> };
  return provider === 'anonymous' && Object.keys(identities ?? {}).length === 0;
}

/** Stable anonymous id for issues and logs: never the raw uid (AI-5). */
export async function anonId(uid: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gym-tracker:${uid}`));
  return Array.from(new Uint8Array(digest).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
}
