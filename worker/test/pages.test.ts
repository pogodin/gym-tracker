// AC-11: the pages Google Play links to open for anybody, without a login.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { app } from '../src/index';
import type { Env } from '../src/env';

const get = (path: string, email?: string) => app.request(path, {}, { CONTACT_EMAIL: email } as Env);

describe('AC-11: public pages', () => {
  it('the privacy policy opens without a login and names who to write to', async () => {
    const res = await get('/privacy', 'help@example.com');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('<h1>Gym Tracker privacy policy</h1>');
    expect(html).toContain('mailto:help@example.com');
    expect(html).toContain('your request is saved on our server');
  });

  it('the page about deleting an account says how to do it without the app', async () => {
    const res = await get('/delete-account', 'help@example.com');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Without the app');
    expect(html).toContain('mailto:help@example.com');
  });

  it('without an address the pages do not pretend to work', async () => {
    expect((await get('/privacy')).status).toBe(503);
    expect((await get('/delete-account')).status).toBe(503);
  });

  it('both servers are given an address', () => {
    const vars = readFileSync('worker/wrangler.toml', 'utf8').split('\n').filter((l) => l.startsWith('vars ='));
    expect(vars).toHaveLength(2);
    for (const line of vars) expect(line).toMatch(/CONTACT_EMAIL = "[^"@\s]+@[^"@\s]+\.[a-z]+"/);
  });
});
