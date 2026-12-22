// Phones update at different times, so two app versions share one account (AC-2).
// "New" devices here are the current schema plus one field or table that "old" devices do not have.
import { describe, expect, it } from 'vitest';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';
import { recordChange, type DataContext } from '../data/context';
import { testContext } from '../data/testing/testContext';
import { createTemplate } from '../data/repos/templates';
import { syncOnce, type Transport } from './engine';

async function server() {
  const env: Env = { DB: await fakeD1(), FIREBASE_PROJECT_ID: 't', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev' };
  const send: Transport = async (body) => {
    const res = await app.request('/sync', { method: 'POST', headers: { authorization: 'Bearer test:alice', 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
    if (!res.ok) throw new Error(`sync ${res.status}: ${await res.text()}`);
    return res.json();
  };
  return { env, send };
}

/** The app update: the next version adds an optional field to exercises and to template versions. */
const update = async (ctx: DataContext) => {
  await ctx.db.exec('ALTER TABLE exercise ADD COLUMN muscle TEXT');
  await ctx.db.exec('ALTER TABLE template_version ADD COLUMN colour TEXT');
};

async function edit(ctx: DataContext, column: string, value: string | number | null) {
  await ctx.db.run(`UPDATE exercise SET ${column} = ?, updated_at = ?, device_id = ?`, [value, ctx.hlc.now(), ctx.deviceId]);
  const [{ id }] = await ctx.db.all<{ id: string }>('SELECT id FROM exercise');
  await recordChange(ctx.db, 'exercise', id);
}
const exercise = async (ctx: DataContext) => (await ctx.db.all<Record<string, unknown>>('SELECT * FROM exercise'))[0];

/** One account with one exercise on a new and an old phone; the new one has filled the new fields. */
async function twoVersions() {
  const { env, send } = await server();
  const old = await testContext();
  await createTemplate(old, 'Legs', [{ name: 'Squat' }]);
  await syncOnce(old, send);
  const fresh = await testContext();
  await update(fresh);
  await syncOnce(fresh, send);
  fresh.advance(1000);
  await edit(fresh, 'muscle', 'legs');
  return { env, send, old, fresh };
}

describe('two app versions on one account', () => {
  it('an edit on the old app keeps the field only the new app knows', async () => {
    const { send, old, fresh } = await twoVersions();
    await syncOnce(fresh, send);
    await syncOnce(old, send);
    old.advance(5000);
    await edit(old, 'rest_seconds', 90);
    await syncOnce(old, send);

    // A new phone has only the server's copy.
    const phone = await testContext();
    await update(phone);
    await syncOnce(phone, send);
    expect(await exercise(phone)).toMatchObject({ rest_seconds: 90, muscle: 'legs' });
  });

  it('also when the old app edited offline, before it saw the field', async () => {
    const { send, old, fresh } = await twoVersions();
    old.advance(5000);
    await edit(old, 'rest_seconds', 90);
    await syncOnce(fresh, send);
    await syncOnce(old, send);
    const phone = await testContext();
    await update(phone);
    await syncOnce(phone, send);
    expect(await exercise(phone)).toMatchObject({ rest_seconds: 90, muscle: 'legs' });
  });

  it('a field the new app clears stays cleared', async () => {
    const { send, old, fresh } = await twoVersions();
    await syncOnce(fresh, send);
    fresh.advance(1000);
    await edit(fresh, 'muscle', null);
    await syncOnce(fresh, send);
    await syncOnce(old, send);
    const phone = await testContext();
    await update(phone);
    await syncOnce(phone, send);
    expect((await exercise(phone)).muscle).toBeNull();
  });

  it('the old app receives the field after it is updated, even with an edit waiting to be sent', async () => {
    const { send, old, fresh } = await twoVersions();
    await fresh.db.run("UPDATE template_version SET colour = 'red'");
    await syncOnce(fresh, send);
    await syncOnce(old, send);
    old.advance(5000);
    await edit(old, 'rest_seconds', 90);
    await update(old);
    await syncOnce(old, send);
    expect(await exercise(old)).toMatchObject({ rest_seconds: 90, muscle: 'legs' });
    await syncOnce(fresh, send);
    expect(await exercise(fresh)).toMatchObject({ rest_seconds: 90, muscle: 'legs' });
  });

  it('the old app receives a field on a row that it was the last to edit', async () => {
    const { send, old, fresh } = await twoVersions();
    await syncOnce(fresh, send);
    await syncOnce(old, send);
    old.advance(5000);
    await edit(old, 'rest_seconds', 90);
    await syncOnce(old, send);
    await update(old);
    await syncOnce(old, send);
    expect(await exercise(old)).toMatchObject({ rest_seconds: 90, muscle: 'legs' });
  });

  it('skips a table it does not have and keeps syncing the rest', async () => {
    const { env, send, old, fresh } = await twoVersions();
    await syncOnce(fresh, send);
    await env.DB.prepare(`INSERT INTO row (user_id, entity, id, updated_at, deleted, payload_json, device_id, server_seq)
      SELECT user_id, 'photo', 'p1', updated_at, 0, '{"id":"p1"}', 'other', 1000 FROM row LIMIT 1`).run();
    await env.DB.prepare('UPDATE user_seq SET seq = 1000').run();
    await syncOnce(old, send);
    const [{ value }] = await old.db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'cursor'");
    expect(value).toBe('1000');
  });

  it('reads everything again only once after an update', async () => {
    const { send, old } = await twoVersions();
    await update(old);
    let full = 0;
    const counting: Transport = (body) => { if (body.full) full++; return send(body); };
    await syncOnce(old, counting);
    await syncOnce(old, counting);
    expect(full).toBe(1);
  });
});
