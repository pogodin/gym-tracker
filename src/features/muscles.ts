// TP-8: asks the server for the muscles of exercises outside the catalogue. Runs on app start, on resume and
// after a workout; nothing waits for it. New names are answered as "pending" and collected on the next run.
import type { DataContext } from '../data/context';
import { namesWithoutMuscles, saveMuscles, type ServerMuscles } from '../data/repos/muscles';
import { apiConfigured, apiFetch } from './api';

/** True when new muscles were saved. Never throws: offline or refused means asking again next time. */
export async function requestMuscles(ctx: DataContext): Promise<boolean> {
  if (!apiConfigured()) return false;
  try {
    const names = await namesWithoutMuscles(ctx);
    if (!names.length) return false;
    const res = await apiFetch('/exercises/muscles', { method: 'POST', body: JSON.stringify({ names }) });
    if (!res.ok) return false;
    const { answers } = (await res.json()) as { answers: ServerMuscles[] };
    return (await saveMuscles(ctx, answers)) > 0;
  } catch {
    return false;
  }
}
