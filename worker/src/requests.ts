// AI-5: what the assistant cannot do yet waits in the server's own database until the request loop takes it
// (worker/ops/requests.mjs). It never goes to GitHub: this repository is public.
import { normalize } from './recorded';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
export const MAX_REQUESTS_PER_DAY = 5;
/** All users together: logins are free to create, and each request costs a run of the loop. */
export const MAX_REQUESTS_PER_DAY_ALL = 20;

export interface UnmetRequest { text: string; screen: string; missing: string; catalogVersion: number; appVersion: string }

/**
 * Saves the request. Equal requests of any users share a number (ai_request.issue_number, request_queue.number), and
 * the block built for them names it. The words are only in ai_request, so they go away with the account.
 */
export async function fileUnmetRequest(db: D1Database, uid: string, r: UnmetRequest, now = Date.now()) {
  const norm = normalize(r.text);
  const id = crypto.randomUUID();
  const [{ mine, all }] = (await db.prepare('SELECT COALESCE(SUM(user_id = ?), 0) AS mine, COUNT(*) AS "all" FROM ai_request WHERE created_at > ? AND issue_number IS NOT NULL')
    .bind(uid, now - DAY_MS).all<{ mine: number; all: number }>()).results;
  let status: 'filed' | 'duplicate' | 'not_filed' = 'not_filed';
  let number: number | null = null;
  if (mine < MAX_REQUESTS_PER_DAY && all < MAX_REQUESTS_PER_DAY_ALL) {
    const same = await db.prepare('SELECT issue_number FROM ai_request WHERE norm_text = ? AND screen = ? AND created_at > ? AND issue_number IS NOT NULL ORDER BY created_at DESC LIMIT 1')
      .bind(norm, r.screen, now - WEEK_MS).first<{ issue_number: number }>();
    status = same ? 'duplicate' : 'filed';
    number = same?.issue_number
      ?? (await db.prepare('INSERT INTO request_queue (catalog_version, app_version, created_at) VALUES (?, ?, ?) RETURNING number')
        .bind(r.catalogVersion, r.appVersion, now).first<{ number: number }>())!.number;
  }
  await save(db, { id, uid, norm, status, number, now }, r);
  return { id, status, number };
}

/** Acceptance runs against a real server: the user reads the same answer, but nobody is asked to build anything. */
export async function pretendToFile(db: D1Database, uid: string, r: UnmetRequest, now = Date.now()) {
  const id = crypto.randomUUID();
  await save(db, { id, uid, norm: normalize(r.text), status: 'filed', number: null, now }, r);
  return { id, status: 'filed' as const, number: null };
}

async function save(db: D1Database, x: { id: string; uid: string; norm: string; status: string; number: number | null; now: number }, r: UnmetRequest) {
  // anon_id was the name of the user on GitHub. The column stays until no deployed version fills it.
  await db.prepare("INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, missing, status, issue_number, created_at) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?)")
    .bind(x.id, x.uid, r.text, x.norm, r.screen, r.missing.slice(0, 300), x.status, x.number, x.now).run();
}
