// AI-5: unmet requests become GitHub issues labeled ai-request in a private repository. No personal data: words, screen, anon id.
import type { Env } from './env';
import { anonId } from './auth';
import { normalize } from './recorded';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_ISSUES_PER_DAY = 5;
/** All users together: logins are free to create, and somebody reads every issue. */
export const MAX_ISSUES_PER_DAY_ALL = 20;

export interface UnmetRequest { text: string; screen: string; missing: string; catalogVersion: number; appVersion: string }

type Gh = (path: string, body: unknown) => Promise<{ number?: number }>;

export function github(env: Env): Gh {
  return async (path, body) => {
    const res = await fetch(`https://api.github.com/repos/${env.GH_REPO ?? 'pogodin/gym-tracker-requests'}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GH_ISSUES_TOKEN}`, accept: 'application/vnd.github+json',
        'user-agent': 'gym-api', 'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`github ${res.status}`);
    return res.json();
  };
}

/** User-influenced text as inline code: nobody gets @mentioned and no link or markup is rendered. */
const quoted = (text: string, max: number) => `\`${text.replace(/[\r\n`]+/g, ' ').trim().slice(0, max)}\``;

/** Body of the issue: only the user's words, screen, versions and an anonymous id. */
export function issueBody(r: UnmetRequest, anon: string): string {
  return [
    `**Request:** ${quoted(r.text, 500)}`,
    `**Screen:** ${quoted(r.screen, 40)}`,
    `**Missing:** ${quoted(r.missing, 300)}`,
    `**Catalog:** v${r.catalogVersion} · **App:** ${quoted(r.appVersion, 40)}`,
    `**User:** anon-${anon}`,
    '',
    'Filed automatically by the in-app assistant (AI-5). The block built for it names this issue in src/ui/blocks/catalog.ts; the app then adds it for this user (AI-6).',
  ].join('\n');
}

export async function fileUnmetRequest(env: Env, db: D1Database, uid: string, r: UnmetRequest, now = Date.now(), gh: Gh = github(env)) {
  const anon = await anonId(uid);
  const norm = normalize(r.text);
  const id = crypto.randomUUID();
  // Only what really reached GitHub counts (it has an issue number); acceptance runs do not use up the caps.
  const dayStart = now - 24 * 60 * 60 * 1000;
  const [{ mine, all }] = (await db.prepare("SELECT COALESCE(SUM(user_id = ?), 0) AS mine, COUNT(*) AS \"all\" FROM ai_request WHERE created_at > ? AND issue_number IS NOT NULL")
    .bind(uid, dayStart).all<{ mine: number; all: number }>()).results;
  const dup = await db.prepare("SELECT issue_number FROM ai_request WHERE norm_text = ? AND screen = ? AND created_at > ? AND issue_number IS NOT NULL ORDER BY created_at DESC LIMIT 1")
    .bind(norm, r.screen, now - WEEK_MS).first<{ issue_number: number }>();

  let status: 'filed' | 'duplicate' | 'not_filed' = 'not_filed';
  let issue: number | null = null;
  if (mine < MAX_ISSUES_PER_DAY && all < MAX_ISSUES_PER_DAY_ALL && env.GH_ISSUES_TOKEN) {
    try {
      if (dup) {
        await gh(`/issues/${dup.issue_number}/comments`, { body: `+1 (anon-${anon})` });
        status = 'duplicate';
        issue = dup.issue_number;
      } else {
        const created = await gh('/issues', { title: `AI request: ${r.text.replace(/[\r\n]+/g, ' ').slice(0, 80)}`, body: issueBody(r, anon), labels: ['ai-request'] });
        status = 'filed';
        issue = created.number ?? null;
      }
    } catch {
      status = 'not_filed';
    }
  }
  await db.prepare('INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, status, issue_number, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, uid, anon, r.text, norm, r.screen, status, issue, now).run();
  return { id, status, issue };
}
