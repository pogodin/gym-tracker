// AI-6: after an update the app does what the user asked for earlier and could not get then. Runs on app start and
// on resume; nothing waits for it, and what does not work out now is tried again later.
import type { DataContext } from '../data/context';
import { currentLayout, hasAppUpdateFor } from '../data/repos/layout';
import { getSettings, setSetting } from '../data/repos/settings';
import { getActiveWorkout } from '../data/repos/workouts';
import { CATALOG_VERSION } from '../ui/layout/blocks';
import { DEFAULT_LAYOUT } from '../ui/layout/defaultLayout';
import type { PatchOp } from '../ui/layout/patch';
import { resolveConfig } from '../ui/layout/resolve';
import { apiConfigured, apiFetch } from './api';
import { APP_VERSION, applyAssistantOps } from './assistant';
import { requestSync, syncEnabled } from './identity';

interface Pending { id: string; text: string }
type Answer = { kind: 'apply'; ops: PatchOp[] } | { kind: 'cannot' };

let running = false;

/** True when something was delivered. Never throws. */
export async function deliverRequests(ctx: DataContext): Promise<boolean> {
  // Without a generated block no request can have been fulfilled, so there is nothing to ask the server.
  if (running || !apiConfigured() || CATALOG_VERSION === 1) return false;
  running = true;
  let delivered = false;
  try {
    // The screens never change under someone who is training.
    if (await getActiveWorkout(ctx)) return false;
    // On a new phone the user's own layout arrives with the first sync: changing the default before that would hide it.
    if (syncEnabled() && !(await requestSync())) return false;
    const res = await apiFetch(`/ai/pending?catalogVersion=${CATALOG_VERSION}`);
    if (!res.ok) return false;
    for (const request of ((await res.json()) as { requests: Pending[] }).requests) {
      const applied = await hasAppUpdateFor(ctx, request.id) || await apply(ctx, request.id);
      if (applied === null) break;
      const { deliveredNotice } = await getSettings(ctx);
      await setSetting(ctx, 'deliveredNotice', [...deliveredNotice.filter((d) => d.id !== request.id), { ...request, applied }]);
      delivered = true;
      await apiFetch('/ai/delivered', { method: 'POST', body: JSON.stringify({ id: request.id }) });
    }
  } catch { /* offline: the server offers the request again */ } finally {
    running = false;
  }
  return delivered;
}

/** true: changed; false: the assistant could not do it alone; null: not now. */
async function apply(ctx: DataContext, id: string): Promise<boolean | null> {
  const before = await currentLayout(ctx);
  const layoutConfig = resolveConfig(before?.config ?? DEFAULT_LAYOUT);
  const res = await apiFetch('/ai/deliver', {
    method: 'POST',
    body: JSON.stringify({ id, layoutConfig, catalogVersion: CATALOG_VERSION, appVersion: APP_VERSION, tzOffsetMin: new Date().getTimezoneOffset() }),
  });
  if (!res.ok) return null;
  const answer = (await res.json()) as Answer;
  // The answer names places in the layout it was given. If the user changed it meanwhile, or started a workout, it waits.
  if ((await currentLayout(ctx))?.id !== before?.id || await getActiveWorkout(ctx)) return null;
  return answer.kind === 'apply' && applyAssistantOps(ctx, answer.ops, id, 'app_update');
}
