// AI-3, AI-8: append-only layout versions. Current = highest version_no. Undo/reset add versions.
import { recordChange, type DataContext } from '../context';
import { uuidv7 } from '../ids';

export type LayoutSource = 'default' | 'ai' | 'undo' | 'reset' | 'app_update';

export interface LayoutVersion { id: string; versionNo: number; config: unknown; source: LayoutSource; createdAt: number }

interface Row { id: string; version_no: number; config_json: string; source: LayoutSource; created_at: number }
const toVersion = (r: Row): LayoutVersion =>
  ({ id: r.id, versionNo: r.version_no, config: JSON.parse(r.config_json), source: r.source, createdAt: r.created_at });

export async function currentLayout(ctx: DataContext): Promise<LayoutVersion | null> {
  const [row] = await ctx.db.all<Row>('SELECT * FROM layout_version ORDER BY version_no DESC LIMIT 1');
  return row ? toVersion(row) : null;
}

export async function listLayoutVersions(ctx: DataContext): Promise<LayoutVersion[]> {
  return (await ctx.db.all<Row>('SELECT * FROM layout_version ORDER BY version_no DESC')).map(toVersion);
}

/** AI-6: true when this phone (or another one, through sync) has already applied the request after an update. */
export async function hasAppUpdateFor(ctx: DataContext, aiRequestId: string): Promise<boolean> {
  return (await ctx.db.all("SELECT 1 FROM layout_version WHERE source = 'app_update' AND ai_request_id = ? LIMIT 1", [aiRequestId])).length > 0;
}

export async function appendLayout(ctx: DataContext, config: unknown, source: LayoutSource, aiRequestId: string | null = null): Promise<LayoutVersion> {
  return ctx.db.transaction(async (tx) => {
    const [{ max }] = await tx.all<{ max: number | null }>('SELECT MAX(version_no) AS max FROM layout_version');
    const row: Row = { id: uuidv7(ctx.now()), version_no: (max ?? 0) + 1, config_json: JSON.stringify(config), source, created_at: ctx.now() };
    await tx.run(
      'INSERT INTO layout_version (id, version_no, config_json, source, ai_request_id, created_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [row.id, row.version_no, row.config_json, source, aiRequestId, row.created_at, ctx.deviceId]);
    await recordChange(tx, 'layout_version', row.id);
    return toVersion(row);
  });
}

/**
 * AI-8 undo: a new version equal to the one before the last change. Undo of an undo goes further
 * back (it reverts the change before), so repeated undo walks back through history.
 */
export async function undoLayout(ctx: DataContext, defaultConfig: unknown): Promise<LayoutVersion | null> {
  const versions = await listLayoutVersions(ctx); // newest first
  if (!versions.length) return null;
  // Effective history: replay, treating each undo as popping one change.
  const stack: unknown[] = [defaultConfig];
  for (const v of [...versions].reverse()) {
    if (v.source === 'undo') { if (stack.length > 1) stack.pop(); }
    else stack.push(v.config);
  }
  if (stack.length < 2) return null; // nothing to undo
  stack.pop();
  return appendLayout(ctx, stack[stack.length - 1], 'undo');
}

/** AI-8 reset: a new version equal to the default layout. */
export async function resetLayout(ctx: DataContext, defaultConfig: unknown): Promise<LayoutVersion> {
  return appendLayout(ctx, defaultConfig, 'reset');
}
