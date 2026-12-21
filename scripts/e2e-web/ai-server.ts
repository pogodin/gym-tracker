// Local gym-api for the AI end-to-end flows: the real Worker app on Node, an in-memory D1,
// recorded AI answers, and a fake GitHub that only records the issues it would have filed.
// Usage: npx tsx scripts/e2e-web/ai-server.ts [port]   (GET /__github lists recorded GitHub calls)
import { createServer } from 'node:http';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';

const port = Number(process.argv[2] ?? 8787);
const github: { path: string; body: unknown }[] = [];

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('https://api.github.com/')) {
    const path = new URL(url).pathname;
    github.push({ path, body: JSON.parse(String(init?.body ?? 'null')) });
    return new Response(JSON.stringify({ number: 1000 + github.length }), { status: 201, headers: { 'content-type': 'application/json' } });
  }
  if (url.startsWith('https://api.anthropic.com/')) throw new Error('live AI call in e2e: use recorded mode');
  return realFetch(input, init);
};

const env: Env = {
  DB: await fakeD1(), FIREBASE_PROJECT_ID: 'e2e', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev',
  GH_ISSUES_TOKEN: 'e2e-fake', GH_REPO: 'e2e/gym-tracker',
};

createServer(async (req, res) => {
  if (req.url === '/__github') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(github));
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const out = await app.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body }), env);
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log(`gym-api e2e on http://localhost:${port}`));
