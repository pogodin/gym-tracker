// Worker API client. The base URL comes from the build (VITE_API_URL); auth is added once sign-in lands.
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

/** AC-11: the policy is a page of the same server the app talks to. */
export const PRIVACY_URL = `${BASE}/privacy`;

export const apiConfigured = () => BASE !== '';

type TokenProvider = (fresh?: boolean) => Promise<string | null>;
let tokenProvider: TokenProvider = async () => null;
export function setTokenProvider(p: TokenProvider) { tokenProvider = p; }

/** `freshToken` asks Firebase for a new ID token instead of the cached one (valid up to an hour). */
export async function apiFetch(path: string, init: RequestInit = {}, freshToken = false): Promise<Response> {
  const token = await tokenProvider(freshToken);
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      // Acceptance-test builds ask the dev Worker for recorded AI answers (spec/scenarios/README.md).
      ...(import.meta.env.VITE_AI_MODE === 'recorded' ? { 'x-ai-mode': 'recorded' } : {}),
      ...init.headers,
    },
  });
}
