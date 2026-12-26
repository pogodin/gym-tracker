// POST /ai/layout (adaptive-ui.md "Assistant request flow"): quota → model → validate → answer.
import { z } from 'zod';
import { applyPatch, type PatchOp } from '../../src/ui/layout/patch';
import { layoutConfig, MAX_LAYOUT_BYTES, validateLayout } from '../../src/ui/layout/schema';
import { BLOCKS, CATALOG_VERSION } from '../../src/ui/layout/blocks';
import { GENERATED_CATALOG } from '../../src/ui/blocks/catalog';
import type { Env } from './env';
import { RECORDED, normalize } from './recorded';

export const DAILY_LIMIT = 20;
/** Spend guard for the whole Worker (all users), per UTC day. */
export const GLOBAL_DAILY_LIMIT = 1000;
/** The same guard in tokens: requests differ in size, and tokens are what is paid for. */
export const GLOBAL_DAILY_TOKENS = 4_000_000;
/** Largest /ai/layout body: a full-size layout plus the request text. */
export const MAX_AI_BYTES = 2 * MAX_LAYOUT_BYTES;

/** The layout goes into the prompt, so it obeys the size limit the assistant's own output has. */
export const layoutTooLarge = (config: unknown) => new TextEncoder().encode(JSON.stringify(config)).length > MAX_LAYOUT_BYTES;

export const aiRequest = z.object({
  text: z.string().trim().min(1).max(500),
  screen: z.string().max(40),
  layoutConfig,
  catalogVersion: z.number().int(),
  appVersion: z.string().max(40),
  // Sent by older app versions; ignored. The day is worked out here from the server clock (quotaDay).
  localDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tzOffsetMin: z.number().int().min(-900).max(900),
});
/** `builtBlocks`: the blocks built for this very request, when it is done after an update (AI-6). */
export type AiRequest = z.infer<typeof aiRequest> & { builtBlocks?: string[] };

export type ModelAnswer =
  | { kind: 'apply'; ops: PatchOp[]; summary: string }
  | { kind: 'cannot'; partialOps?: PatchOp[]; missing: string; summary: string; noIssue?: boolean };

/** AI-9: a request to remove or hide a core action is refused by design, so it is not sent to the developer. */
export function lockedRefusal(error: string): ModelAnswer | null {
  const m = /(\S+) is a core action/.exec(error);
  if (!m) return null;
  const name = m[1].replace(/-/g, ' ');
  return {
    kind: 'cannot', partialOps: [], missing: '', noIssue: true,
    summary: `The ${name} is a core action, so I can't remove or hide it. I can move it or change its color, size or shape instead.`,
  };
}

/**
 * The server learns a new block before the phones do. An app without the block would refuse the answer, and the
 * developer has nothing to build, so the user is told to update.
 */
export function needsNewerApp(ops: PatchOp[], catalogVersion: number): boolean {
  const newer = new Set(GENERATED_CATALOG.slice(Math.max(0, catalogVersion - 1)).map((b) => b.id));
  return newer.size > 0 && [...JSON.stringify(ops).matchAll(/"block":"([^"]+)"/g)].some((m) => newer.has(m[1]));
}
const UPDATE_FIRST: ModelAnswer = {
  kind: 'cannot', partialOps: [], missing: '', noIssue: true,
  summary: 'A newer version of the app can do this. Please update the app and ask me again.',
};

/**
 * AI-10: the user's local day, from the server clock and the phone's time zone only. The phone's own idea of
 * the date is never trusted: changing the phone's date must not give another 20 requests. Real time zones
 * run from UTC-12 to UTC+14 (getTimezoneOffset 720 to -840); anything outside is clamped.
 */
export function quotaDay(now: number, tzOffsetMin: number): string {
  const offset = Math.min(720, Math.max(-840, tzOffsetMin));
  return new Date(now - offset * 60_000).toISOString().slice(0, 10);
}

/** AI-10: count this request against the user's local day; returns false when over the limit. */
export async function takeQuota(db: D1Database, uid: string, day: string): Promise<boolean> {
  const row = await db.prepare(
    `INSERT INTO ai_usage (user_id, day, count) VALUES (?, ?, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1 RETURNING count`).bind(uid, day).first<{ count: number }>();
  return (row?.count ?? 1) <= DAILY_LIMIT;
}

/** Global guard: true while today's total stays under the cap. Uses a reserved user id. */
export async function takeGlobalQuota(db: D1Database, now = new Date()): Promise<boolean> {
  const row = await db.prepare(
    `INSERT INTO ai_usage (user_id, day, count) VALUES ('*', ?, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1 RETURNING count, input_tokens + output_tokens AS tokens`).bind(now.toISOString().slice(0, 10)).first<{ count: number; tokens: number }>();
  return (row?.count ?? 1) <= GLOBAL_DAILY_LIMIT && (row?.tokens ?? 0) < GLOBAL_DAILY_TOKENS;
}

/** Books the tokens of one answered request on the user's day and on the day's total for everybody. */
export async function addUsage(db: D1Database, uid: string, day: string, usage: { input: number; output: number }, now = new Date()) {
  const add = db.prepare('UPDATE ai_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ? WHERE user_id = ? AND day = ?');
  await db.batch([
    add.bind(usage.input, usage.output, uid, day),
    add.bind(usage.input, usage.output, '*', now.toISOString().slice(0, 10)),
  ]);
}

/** Next local midnight as an ISO time (when the assistant is available again). */
export function retryAt(localDay: string, tzOffsetMin: number): string {
  const [y, m, d] = localDay.split('-').map(Number);
  const offset = Math.min(720, Math.max(-840, tzOffsetMin));
  return new Date(Date.UTC(y, m - 1, d + 1) + offset * 60_000).toISOString();
}

const SENT = "I've sent your request to the developer.";
const NOT_SENT = "I couldn't pass this request to the developer right now, so please ask again later.";

/**
 * AI-4: the answer says the request went to the developer only when it really was filed. The model writes
 * the summary before filing is attempted, so its sentences about sending are checked against what happened.
 */
export function honestSummary(summary: string, filed: boolean): string {
  const about = /\b(sent|send|sending|forward\w*|pass\w*|developer\w*)\b/i;
  if (filed) return about.test(summary) ? summary : `${summary.trim()} ${SENT}`;
  const kept = (summary.match(/[^.!?]+[.!?]*/g) ?? []).map((s) => s.trim()).filter((s) => s && !about.test(s));
  return [...kept, NOT_SENT].join(' ');
}

/** Step 4: the patch applies, the result passes every block schema and keeps core actions. */
export function checkOps(config: unknown, ops: PatchOp[]): string | null {
  try {
    const next = applyPatch(config, ops);
    const problems = validateLayout(next);
    return problems.length ? problems.map((p) => `${p.path}: ${p.message}`).join('; ') : null;
  } catch (e) {
    return e instanceof Error ? e.message : 'patch failed';
  }
}

const opSchema = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: ['add', 'remove', 'replace', 'move', 'copy'] },
    path: { type: 'string' }, from: { type: 'string' }, value: {},
  },
  required: ['op', 'path'],
};

function systemPrompt(): string {
  const catalog = BLOCKS.map((b) => {
    const shape = Object.keys(b.props.shape).join(', ');
    return `- ${b.id}${b.locked ? ' (CORE: may be moved/restyled, never removed or hidden)' : ''}: ${b.description}. Slots: ${b.slots.join(', ')}. Props: ${shape}.`;
  }).join('\n');
  return `You change the interface of a workout-logging app by editing its layout config (JSON) with JSON Patch operations.
You can only use these blocks (catalog v${CATALOG_VERSION}); props: visible(bool), align(left|center|right), shape(square|rounded|round), size(s|m|l), color(blue|green|red|orange|purple|gray), plus block-specific ones.
${catalog}
Rules:
- Never touch workout data; you only see and change the layout.
- Core blocks can never be removed or set visible:false.
- If the request is fully possible, call apply with the operations and a one-sentence friendly summary of what changed.
- If it needs a block that doesn't exist, call cannot: say honestly what you can do now (partialOps, may be empty), what is missing, and that the request was sent to the developer.
- Paths are JSON Pointers into the config, e.g. /screens/workout/exercise/5/props/visible.
- align moves a block: in headers, left puts it before the screen title and right after it; in lists and footers it sets the block's position on its line. The order inside a slot is the order on screen (use move to reorder).
- /theme/accent (blue|green|red|orange|purple|gray) recolors the whole app: tabs, the start button, highlights and any block without its own color.`;
}

export async function askModel(env: Env & { recorded?: boolean }, req: AiRequest, retryError?: string): Promise<{ answer: ModelAnswer; usage: { input: number; output: number } }> {
  if (env.AI_MODE === 'recorded' || env.recorded) {
    const hit = RECORDED[normalize(req.text)];
    const answer: ModelAnswer = hit ?? {
      kind: 'cannot', missing: 'not in the recorded set',
      summary: "I can't do that with the current blocks yet. I've sent your request to the developer.",
    };
    return { answer, usage: { input: 0, output: 0 } };
  }
  const user = `Screen: ${req.screen}\nCurrent layout config:\n${JSON.stringify(req.layoutConfig)}\n\nRequest: ${req.text}` +
    (req.builtBlocks?.length ? `\n\nThis request was made earlier, and these blocks have since been built for it: ${req.builtBlocks.join(', ')}. Use them.` : '') +
    (retryError ? `\n\nYour previous operations were rejected: ${retryError}. Fix them or answer with cannot.` : '');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY ?? '', 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: env.AI_MODEL ?? 'claude-haiku-5-5',
      max_tokens: 1024,
      system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
      tools: [
        { name: 'apply', description: 'Apply layout operations that fully do the request.', input_schema: {
          type: 'object', properties: { ops: { type: 'array', items: opSchema }, summary: { type: 'string' } }, required: ['ops', 'summary'] } },
        { name: 'cannot', description: 'The request needs blocks that do not exist yet.', input_schema: {
          type: 'object', properties: { partialOps: { type: 'array', items: opSchema }, missing: { type: 'string' }, summary: { type: 'string' } }, required: ['missing', 'summary'] } },
      ],
      tool_choice: { type: 'any' },
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) throw new Error(`model error ${res.status}`);
  const body = await res.json() as { content: { type: string; name?: string; input?: Record<string, unknown> }[]; usage?: { input_tokens: number; output_tokens: number } };
  const call = body.content.find((c) => c.type === 'tool_use');
  const usage = { input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 };
  if (call?.name === 'apply') return { answer: { kind: 'apply', ops: (call.input!.ops ?? []) as PatchOp[], summary: String(call.input!.summary ?? 'Done.') }, usage };
  return {
    answer: { kind: 'cannot', partialOps: (call?.input?.partialOps ?? []) as PatchOp[], missing: String(call?.input?.missing ?? ''), summary: String(call?.input?.summary ?? "I can't do that yet. I've sent your request to the developer.") },
    usage,
  };
}

/** Model call with validation and one retry; invalid answers become "cannot" (step 4). */
export async function answerRequest(env: Env & { recorded?: boolean }, req: AiRequest) {
  let { answer, usage } = await askModel(env, req);
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const ops = answer.kind === 'apply' ? answer.ops : answer.partialOps ?? [];
    if (needsNewerApp(ops, req.catalogVersion)) return { answer: UPDATE_FIRST, usage };
    const error = ops.length ? checkOps(req.layoutConfig, ops) : null;
    if (!error) return { answer, usage };
    lastError = error;
    if (attempt === 0) {
      const retry = await askModel(env, req, error);
      answer = retry.answer;
      usage = { input: usage.input + retry.usage.input, output: usage.output + retry.usage.output };
      continue;
    }
  }
  const refused = lockedRefusal(lastError);
  if (refused) return { answer: refused, usage };
  return {
    answer: { kind: 'cannot', partialOps: [], missing: 'valid layout operations', summary: "I couldn't make that change safely, so nothing changed. I've sent your request to the developer." } as ModelAnswer,
    usage,
  };
}
