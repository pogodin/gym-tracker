// For tests of sync: a server that several phones and several people can use, a seeded generator, a dump of what syncs.
import { app } from '../../../worker/src/index';
import { fakeD1 } from '../../../worker/test/fakeD1';
import type { Env } from '../../../worker/src/env';
import type { DataContext } from '../../data/context';
import type { Transport } from '../engine';

export type Device = DataContext & { advance(ms: number): void };
export const SYNCED = ['exercise', 'template', 'template_version', 'workout', 'workout_exercise', 'workout_set',
  'workout_version', 'setting', 'layout_version'] as const;

/** Small seeded generator (mulberry32), so a failing seed can be replayed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}

/** One server; `as(user)` gives that user's connection to it. */
export async function server() {
  const env: Env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  const as = (user: string): Transport => async (body) => {
    const res = await app.request('/sync', { method: 'POST', headers: { authorization: `Bearer test:${user}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
    if (!res.ok) throw new Error(`sync ${res.status}: ${await res.text()}`);
    return res.json();
  };
  return { env, as };
}

/** Everything that syncs, as comparable text. `without` leaves out columns that legitimately differ. */
export async function dump(ctx: DataContext, without: string[] = []): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const table of SYNCED) {
    const rows = await ctx.db.all<Record<string, unknown>>(`SELECT * FROM ${table}`);
    out[table] = rows.map((r) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !without.includes(k)).sort(([x], [y]) => x.localeCompare(y))))).sort();
  }
  return out;
}

/**
 * The seeds of a random test. Always the same first `n`, so that a pull request never fails by chance. RANDOM_FROM and
 * RANDOM_COUNT give others: the nightly run tries new ones, and one failing seed is replayed with RANDOM_FROM=<seed> RANDOM_COUNT=1.
 */
export function seeds(n: number): number[] {
  const from = Number(process.env.RANDOM_FROM ?? 1);
  return Array.from({ length: Number(process.env.RANDOM_COUNT ?? n) }, (_, i) => from + i);
}
