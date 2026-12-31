// AI-6: a request that needed a new block is done for the person who asked, once their app has that block.
// The block's catalogue entry names the request number it was built for, and equal requests share a number (issue_number): nothing has to be
// marked by hand at a release.
import { z } from 'zod';
import { GENERATED_CATALOG } from '../../src/ui/blocks/catalog';
import { layoutConfig } from '../../src/ui/layout/schema';

/** At most this many are offered at once: each one is a model call. The rest follow at the next start. */
const MAX_AT_ONCE = 3;
/** A phone that took a request and never confirmed it: after this long the request is offered again. */
export const CLAIM_MS = 10 * 60_000;

export const deliverRequest = z.object({
  id: z.string().max(64),
  layoutConfig,
  catalogVersion: z.number().int(),
  appVersion: z.string().max(40),
  tzOffsetMin: z.number().int().min(-900).max(900),
});
export const deliveredRequest = z.object({ id: z.string().max(64) });

/** The generated blocks that an app with this catalogue version has: the list only ever grows at its end. */
const blocksOf = (catalogVersion: number) => GENERATED_CATALOG.slice(0, Math.max(0, catalogVersion - 1));
const issuesOf = (catalogVersion: number) => JSON.stringify(blocksOf(catalogVersion).map((b) => b.issue));

const WAITING = `user_id = ?1 AND status IN ('filed', 'duplicate', 'fulfilled') AND claimed_at <= ?2
  AND issue_number IN (SELECT value FROM json_each(?3))`;

export interface PendingRequest { id: string; text: string }

/** The user's requests this app version can do, oldest first. Asking twice for one thing (one number) counts once. */
export async function pendingRequests(db: D1Database, uid: string, catalogVersion: number, now = Date.now()): Promise<PendingRequest[]> {
  const { results } = await db.prepare(
    `SELECT id, text, MAX(created_at) AS asked_at FROM ai_request WHERE ${WAITING} GROUP BY issue_number ORDER BY asked_at LIMIT ${MAX_AT_ONCE}`)
    .bind(uid, now - CLAIM_MS, issuesOf(catalogVersion)).all<PendingRequest>();
  return results.map(({ id, text }) => ({ id, text }));
}

/** Takes one request for this phone, with its repeats; null when it is not waiting (another phone has it, or it is done). */
export async function claimRequest(db: D1Database, uid: string, req: z.infer<typeof deliverRequest>, now = Date.now()) {
  const { results } = await db.prepare(
    `UPDATE ai_request SET status = 'fulfilled', claimed_at = ?4, fulfilled_in_version = ?5 WHERE ${WAITING}
       AND issue_number = (SELECT issue_number FROM ai_request WHERE id = ?6 AND user_id = ?1)
     RETURNING id, text, screen, issue_number`)
    .bind(uid, now - CLAIM_MS, issuesOf(req.catalogVersion), now, req.appVersion, req.id).all<{ id: string; text: string; screen: string; issue_number: number }>();
  const row = results.find((r) => r.id === req.id);
  if (!row) return null;
  return { text: row.text, screen: row.screen, builtBlocks: blocksOf(req.catalogVersion).filter((b) => b.issue === row.issue_number).map((b) => b.id) };
}

/** The phone has told the user: every request of theirs with the same number is done. */
export async function finishRequest(db: D1Database, uid: string, id: string) {
  await db.prepare(
    `UPDATE ai_request SET status = 'applied' WHERE user_id = ?1 AND issue_number = (SELECT issue_number FROM ai_request WHERE id = ?2 AND user_id = ?1 AND status = 'fulfilled')`)
    .bind(uid, id).run();
}
