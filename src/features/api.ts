// Worker API client. The base URL comes from the build (VITE_API_URL); auth is added once sign-in lands.
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const apiConfigured = () => BASE !== '';

type TokenProvider = () => Promise<string | null>;
let tokenProvider: TokenProvider = async () => null;
export function setTokenProvider(p: TokenProvider) { tokenProvider = p; }

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await tokenProvider();
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
}
