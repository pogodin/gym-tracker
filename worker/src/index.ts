// gym-api: Cloudflare Worker for sync, the AI layout assistant and account deletion.
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import type { Env, Vars } from './env';
import { verifyRequest } from './auth';
import { deleteAccountData, MAX_ROW_CHARS, MAX_SYNC_BYTES, sync, syncRequest } from './sync';
import { aiRequest, answerRequest, addUsage, honestSummary, layoutTooLarge, MAX_AI_BYTES, quotaDay, retryAt, takeGlobalQuota, takeQuota } from './ai';
import { claimRequest, deliveredRequest, deliverRequest, finishRequest, pendingRequests } from './deliver';
import { fileUnmetRequest } from './issues';
import { deleteAccountPage, privacyPage } from './pages';
import { classifyMuscles, lookUpMuscles, MAX_MUSCLES_BYTES, musclesRequest } from './muscles';

export const app = new Hono<{ Bindings: Env; Variables: Vars }>();

// The app runs at http(s)://localhost inside Capacitor; no cookies are used.
app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type', 'x-ai-mode'], allowMethods: ['GET', 'POST', 'DELETE'] }));

/** Also reads the database: a version that answers but cannot reach its data must not pass a deploy (worker.yml). */
app.get('/health', async (c) => {
  const env = c.env.ENVIRONMENT ?? 'dev';
  try {
    await c.env.DB.prepare('SELECT 1 FROM row LIMIT 1').all();
    return c.json({ ok: true, env });
  } catch {
    return c.json({ ok: false, env, error: 'database' }, 503);
  }
});

// AC-11: public pages, linked from Google Play and from the app's Profile.
for (const [path, render] of [['/privacy', privacyPage], ['/delete-account', deleteAccountPage]] as const) {
  app.get(path, (c) => (c.env.CONTACT_EMAIL ? c.html(render(c.env.CONTACT_EMAIL)) : c.text('This page is not set up yet.', 503)));
}

const auth = createMiddleware<{ Bindings: Env; Variables: Vars }>(async (c, next) => {
  const who = await verifyRequest(c.req.header('authorization'), c.env, c.env.AI_MODE === 'recorded' || c.req.header('x-ai-mode') === 'recorded');
  if (!who) return c.json({ error: 'unauthorized' }, 401);
  c.set('uid', who.uid);
  c.set('anonymous', who.anonymous);
  await next();
});

app.use('/sync', auth);
app.use('/ai/*', auth);
app.use('/exercises/*', auth);
app.use('/account', auth);

const tooLarge = (c: Context) => c.json({ error: 'too large' }, 413);
app.use('/sync', bodyLimit({ maxSize: MAX_SYNC_BYTES, onError: tooLarge }));
app.use('/ai/*', bodyLimit({ maxSize: MAX_AI_BYTES, onError: tooLarge }));
app.use('/exercises/*', bodyLimit({ maxSize: MAX_MUSCLES_BYTES, onError: tooLarge }));

/** Keeps the Worker alive until the work is done. On Node (tests, local runs) there is nothing to keep alive. */
function afterResponse(c: Context, work: Promise<unknown>) {
  let ctx: { waitUntil(p: Promise<unknown>): void } | undefined;
  try { ctx = c.executionCtx; } catch { /* Hono throws when there is none */ }
  ctx?.waitUntil(work);
}

app.post('/sync', async (c) => {
  // The app syncs only after the user signs in. Anonymous logins are free to create, so they get no storage.
  if (c.get('anonymous')) return c.json({ error: 'sign in to sync' }, 403);
  const parsed = syncRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad request' }, 400);
  if (parsed.data.changes.some((x) => JSON.stringify(x).length > MAX_ROW_CHARS)) return tooLarge(c);
  return c.json(await sync(c.env.DB, c.get('uid'), parsed.data));
});

app.post('/ai/layout', async (c) => {
  const parsed = aiRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad request' }, 400);
  const req = parsed.data;
  if (layoutTooLarge(req.layoutConfig)) return tooLarge(c);
  const uid = c.get('uid');
  const day = quotaDay(Date.now(), req.tzOffsetMin);
  if (!(await takeQuota(c.env.DB, uid, day))) {
    return c.json({ kind: 'limit', retryAt: retryAt(day, req.tzOffsetMin) }, 429);
  }
  if (!(await takeGlobalQuota(c.env.DB))) return c.json({ error: 'assistant busy' }, 503);
  // Acceptance flows ask for recorded answers; honoured only outside prod.
  const recorded = c.env.ENVIRONMENT !== 'prod' && c.req.header('x-ai-mode') === 'recorded';
  let result;
  try {
    result = await answerRequest({ ...c.env, recorded }, req);
  } catch {
    return c.json({ error: 'assistant unavailable' }, 503);
  }
  await addUsage(c.env.DB, uid, day, result.usage);
  const { answer } = result;
  if (answer.kind === 'cannot' && answer.noIssue) {
    return c.json({ kind: 'cannot', partialOps: [], summary: answer.summary });
  }
  if (answer.kind === 'cannot') {
    // Acceptance runs against a real deployment (recorded header, live Worker) must not file real issues,
    // yet they check the answer a user gets when filing works: GitHub is played by a stand-in.
    const pretend = recorded && c.env.AI_MODE !== 'recorded';
    const filed = await fileUnmetRequest(pretend ? { ...c.env, GH_ISSUES_TOKEN: 'pretend' } : c.env, c.env.DB, uid, {
      text: req.text, screen: req.screen, missing: answer.missing, catalogVersion: req.catalogVersion, appVersion: req.appVersion,
    }, Date.now(), pretend ? async () => ({}) : undefined);
    const sent = filed.status !== 'not_filed';
    return c.json({ kind: 'cannot', partialOps: answer.partialOps ?? [], summary: honestSummary(answer.summary, sent), requestId: filed.id, sent });
  }
  return c.json({ kind: 'apply', ops: answer.ops, summary: answer.summary });
});

// AI-6, on app start: what this user asked for earlier and this app version can do.
app.get('/ai/pending', async (c) => {
  const version = Number(c.req.query('catalogVersion'));
  if (!Number.isInteger(version)) return c.json({ error: 'bad request' }, 400);
  return c.json({ requests: await pendingRequests(c.env.DB, c.get('uid'), version) });
});

/** Answers one of them against the phone's current layout. Nothing is filed: the block exists. */
app.post('/ai/deliver', async (c) => {
  const parsed = deliverRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad request' }, 400);
  if (layoutTooLarge(parsed.data.layoutConfig)) return tooLarge(c);
  const req = parsed.data;
  const uid = c.get('uid');
  // It costs a model call like any request, so it counts like one (AI-10). Over a limit the request keeps waiting.
  const day = quotaDay(Date.now(), req.tzOffsetMin);
  if (!(await takeQuota(c.env.DB, uid, day))) return c.json({ error: 'limit' }, 429);
  if (!(await takeGlobalQuota(c.env.DB))) return c.json({ error: 'assistant busy' }, 503);
  const claimed = await claimRequest(c.env.DB, uid, req);
  if (!claimed) return c.json({ error: 'not waiting' }, 404);
  const recorded = c.env.ENVIRONMENT !== 'prod' && c.req.header('x-ai-mode') === 'recorded';
  try {
    const { answer, usage } = await answerRequest({ ...c.env, recorded }, { ...req, ...claimed });
    await addUsage(c.env.DB, uid, day, usage);
    return c.json(answer.kind === 'apply' ? { kind: 'apply', ops: answer.ops } : { kind: 'cannot' });
  } catch {
    return c.json({ error: 'assistant unavailable' }, 503);
  }
});

app.post('/ai/delivered', async (c) => {
  const parsed = deliveredRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad request' }, 400);
  await finishRequest(c.env.DB, c.get('uid'), parsed.data.id);
  return c.json({ ok: true });
});

app.post('/exercises/muscles', async (c) => {
  const parsed = musclesRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad request' }, 400);
  // Anonymous logins are free to create, so they only read answers that exist: a limit per person would mean
  // nothing. Acceptance runs against a live Worker only read too, so test names never reach the shared table.
  const testRun = c.env.AI_MODE !== 'recorded' && c.req.header('x-ai-mode') === 'recorded';
  const { answers, claimed } = await lookUpMuscles(c.env.DB, parsed.data.names, c.get('uid'), !c.get('anonymous') && !testRun);
  if (claimed.length) {
    const work = classifyMuscles(c.env, claimed).catch((e: unknown) => console.error('muscles:', e instanceof Error ? e.message : e));
    afterResponse(c, work);
  }
  return c.json({ answers });
});

app.delete('/account', async (c) => {
  await deleteAccountData(c.env.DB, c.get('uid'));
  return c.json({ ok: true });
});

export default app;
