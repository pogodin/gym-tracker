// Local gym-api for the AI end-to-end flows: the real Worker app on Node, an in-memory D1,
// recorded AI answers. Calls to other servers are refused.
// Usage: npx tsx scripts/e2e-web/ai-server.ts [port]   (GET /__requests lists the saved assistant requests)
import { createServer } from 'node:http';
import { app } from '../../worker/src/index';
import { fakeD1 } from '../../worker/test/fakeD1';
import type { Env } from '../../worker/src/env';

const port = Number(process.argv[2] ?? 8787);

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('https://api.github.com/')) throw new Error('nothing of a user may go to GitHub');
  if (url.startsWith('https://api.anthropic.com/')) throw new Error('live AI call in e2e: use recorded mode');
  return realFetch(input, init);
};

const env: Env = {
  DB: await fakeD1(), FIREBASE_PROJECT_ID: 'e2e', AUTH_MODE: 'test', AI_MODE: 'recorded', ENVIRONMENT: 'dev',
};

createServer(async (req, res) => {
  if (req.url === '/__requests') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify((await env.DB.prepare('SELECT text, screen, status, issue_number FROM ai_request').all()).results));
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
