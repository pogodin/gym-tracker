// What Cloudflare's database refuses and sql.js accepts. Only `npm run test:d1` runs these.
import { describe, expect, it } from 'vitest';
import { app } from '../src/index';
import { fakeD1 } from './fakeD1';

describe.runIf(process.env.D1_ENGINE === 'real')('on Cloudflare\'s own engine', () => {
  it('this run really uses it: a query with 101 values is refused', async () => {
    const db = await fakeD1();
    const query = (n: number) => db.prepare(`SELECT max(${Array.from({ length: n }, (_, i) => `?${i + 1}`).join()}) AS n`).bind(...Array(n).fill(1));
    expect(await query(100).first()).toEqual({ n: 1 });
    await expect(query(101).first()).rejects.toThrow(/variable/i);
  });

  it('the largest push a phone may send is stored whole and read back by another phone (AC-2)', async () => {
    const e = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test' as const, AI_MODE: 'recorded' as const, ENVIRONMENT: 'dev' as const };
    const post = (body: unknown) => app.request('/sync', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json' }, body: JSON.stringify(body) }, e);
    // 500 changes of 7,000 characters in 7 MB (the limit is 8), more than one stored value may hold.
    const changes = Array.from({ length: 500 }, (_, i) => ({ entity: 'workout', id: `w${i}`, updatedAt: `0000000000001-${String(i).padStart(6, '0')}-A`, deleted: false, row: { id: `w${i}`, note: 'я'.repeat(7_000) } }));
    expect((await post({ deviceId: 'A', cursor: 0, changes })).status).toBe(200);
    const seen = new Set<string>();
    for (let cursor = 0, more = true; more;) {
      const page = await (await post({ deviceId: 'B', cursor, changes: [] })).json() as { changes: { id: string; row: { note: string } }[]; cursor: number; more: boolean };
      for (const c of page.changes) { expect(c.row.note).toHaveLength(7_000); seen.add(c.id); }
      ({ cursor, more } = page);
    }
    expect(seen.size).toBe(500);
  });
});
