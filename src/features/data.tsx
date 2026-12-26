// App data bootstrap and hooks: opens SQLite, migrates, runs housekeeping, exposes the DataContext.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { openCapacitorDb } from '../data/capacitorDb';
import { migrate } from '../data/migrate';
import { createContext as createDataContext, type DataContext } from '../data/context';
import { autoFinishIfIdle } from '../data/repos/workouts';
import { purgeTrash } from '../data/repos/history';
import { getSettings, setSetting, DEFAULT_SETTINGS, type Settings } from '../data/repos/settings';
import { currentLayout } from '../data/repos/layout';
import { resolveConfig } from '../ui/layout/resolve';
import type { LayoutConfig } from '../ui/layout/schema';
import { DEFAULT_LAYOUT } from '../ui/layout/defaultLayout';
import { onResume } from '../platform/lifecycle';
import { reportError } from '../platform/crashes';
import { initIdentity, requestSync } from './identity';
import { requestMuscles } from './muscles';
import { deliverRequests } from './delivery';

const Ctx = createContext<DataContext | null>(null);

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });

/** WR-20 + HI-5 housekeeping, on start, on resume and every minute. */
async function housekeeping(ctx: DataContext) {
  const finished = await autoFinishIfIdle(ctx);
  if (finished) await setSetting(ctx, 'autoFinishedNotice', finished);
  await purgeTrash(ctx);
  return !!finished;
}

/** TP-8: muscles of unknown exercises, in the background. */
async function refreshMuscles(ctx: DataContext) {
  if (await requestMuscles(ctx)) void queryClient.invalidateQueries();
}

/** AI-6: what the user asked for earlier and this version can do. */
async function refreshDelivered(ctx: DataContext) {
  if (await deliverRequests(ctx)) void queryClient.invalidateQueries();
}

// One boot per app run (React StrictMode mounts effects twice; two migrations must never race).
let booting: Promise<DataContext> | null = null;
function boot(open: typeof openCapacitorDb): Promise<DataContext> {
  booting ??= (async () => {
    const db = await open();
    await migrate(db);
    const c = await createDataContext(db);
    initIdentity(c, () => { void queryClient.invalidateQueries(); }, () => { void refreshMuscles(c); void refreshDelivered(c); });
    await housekeeping(c);
    return c;
  })();
  return booting;
}

export function DataProvider({ children, open = openCapacitorDb }: { children: ReactNode; open?: typeof openCapacitorDb }) {
  const [ctx, setCtx] = useState<DataContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    boot(open).then((c) => { if (import.meta.env.DEV) (window as unknown as { __ctx: unknown }).__ctx = c; if (!cancelled) setCtx(c); }).catch((e: unknown) => {
      void reportError(e, 'open-data');
      setError(e instanceof Error ? e.message : String(e));
    });
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    if (!ctx) return;
    const tick = () => { void housekeeping(ctx).then((changed) => { if (changed) void queryClient.invalidateQueries(); }); };
    // AC-1: sync on resume and every 5 minutes while open (also on start and after a workout, see identity.ts).
    const stop = onResume(() => { tick(); void requestSync(); void refreshMuscles(ctx); void refreshDelivered(ctx); });
    const timer = setInterval(tick, 60_000);
    const syncTimer = setInterval(() => { void requestSync(); }, 5 * 60_000);
    return () => { stop(); clearInterval(timer); clearInterval(syncTimer); };
  }, [ctx]);

  if (error) {
    return (
      <div className="p-6 text-center">
        <h1 className="text-lg font-semibold text-red-600">Could not open your data</h1>
        <p className="mt-2 text-sm text-gray-500">{error}</p>
      </div>
    );
  }
  if (!ctx) {
    return <div className="flex h-full items-center justify-center text-gray-400">Loading…</div>;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <Ctx.Provider value={ctx}>{children}</Ctx.Provider>
    </QueryClientProvider>
  );
}

export function useData(): DataContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useData outside DataProvider');
  return ctx;
}

/** Read through a repository. Every write (useAction) refreshes all reads. */
export function useRead<T>(key: unknown[], fn: (ctx: DataContext) => Promise<T>) {
  const ctx = useData();
  return useQuery({ queryKey: key, queryFn: () => fn(ctx) });
}

export function useAction() {
  const ctx = useData();
  const qc = useQueryClient();
  return useCallback(async <T,>(fn: (ctx: DataContext) => Promise<T>): Promise<T> => {
    try {
      return await fn(ctx);
    } finally {
      await qc.invalidateQueries();
    }
  }, [ctx, qc]);
}

export function useSettings(): Settings {
  return useRead(['settings'], getSettings).data ?? DEFAULT_SETTINGS;
}

export function useLayout(): LayoutConfig {
  const { data } = useRead(['layout'], async (ctx) => (await currentLayout(ctx))?.config ?? null);
  return data ? resolveConfig(data) : DEFAULT_LAYOUT;
}
