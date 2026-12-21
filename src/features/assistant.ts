// AI assistant client (AI-1..AI-10). Sends text, screen and the current layout — never workout data (AI-7).
import { create } from 'zustand';
import type { DataContext } from '../data/context';
import { appendLayout, currentLayout, resetLayout, undoLayout } from '../data/repos/layout';
import { applyPatch, type PatchOp } from '../ui/layout/patch';
import { validateLayout, type LayoutConfig } from '../ui/layout/schema';
import { DEFAULT_LAYOUT } from '../ui/layout/defaultLayout';
import { resolveConfig } from '../ui/layout/resolve';
import { CATALOG_VERSION } from '../ui/layout/blocks';
import { apiFetch, apiConfigured } from './api';

export type AssistantAnswer =
  | { kind: 'apply'; ops: PatchOp[]; summary: string; requestId?: string }
  | { kind: 'cannot'; partialOps?: PatchOp[]; summary: string; requestId?: string }
  | { kind: 'limit'; retryAt: string }
  | { kind: 'error'; message: string };

export const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

export async function askAssistant(text: string, screen: string, layout: LayoutConfig): Promise<AssistantAnswer> {
  if (!apiConfigured()) {
    return { kind: 'error', message: 'The assistant is not connected yet in this test build. Undo and reset still work.' };
  }
  const now = new Date();
  const localDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  try {
    const res = await apiFetch('/ai/layout', {
      method: 'POST',
      body: JSON.stringify({ text, screen, layoutConfig: layout, catalogVersion: CATALOG_VERSION, appVersion: APP_VERSION, localDay, tzOffsetMin: now.getTimezoneOffset() }),
    });
    if (res.status === 429) return { kind: 'limit', retryAt: (await res.json()).retryAt };
    if (!res.ok) return { kind: 'error', message: 'The assistant is not available right now. Please try again later.' };
    return (await res.json()) as AssistantAnswer;
  } catch {
    return { kind: 'error', message: 'No connection. The assistant needs the internet; everything else works offline.' };
  }
}

/** Applies validated ops as a new layout version (AI-2). Returns false if the result is invalid. */
export async function applyAssistantOps(ctx: DataContext, ops: PatchOp[], requestId?: string, source: 'ai' | 'app_update' = 'ai'): Promise<boolean> {
  if (!ops.length) return false;
  const current = resolveConfig((await currentLayout(ctx))?.config ?? DEFAULT_LAYOUT);
  let next: LayoutConfig;
  try {
    next = applyPatch(current, ops);
  } catch {
    return false;
  }
  if (validateLayout(next).length) return false;
  await appendLayout(ctx, next, source, requestId ?? null);
  return true;
}

export const undoLastChange = (ctx: DataContext) => undoLayout(ctx, DEFAULT_LAYOUT);
export const resetToDefault = (ctx: DataContext) => resetLayout(ctx, DEFAULT_LAYOUT);

export interface ChatLine { from: 'user' | 'assistant'; text: string }

export const useAssistantStore = create<{ open: boolean; screen: string; lines: ChatLine[]; setOpen(open: boolean, screen?: string): void; add(line: ChatLine): void }>((set) => ({
  open: false,
  screen: 'journal',
  lines: [],
  setOpen: (open, screen) => set((s) => ({ open, screen: screen ?? s.screen })),
  add: (line) => set((s) => ({ lines: [...s.lines, line] })),
}));
