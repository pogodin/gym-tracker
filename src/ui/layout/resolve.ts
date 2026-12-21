// Renderer-side resolution: a bad or partial config can never blank a screen (adaptive-ui.md).
import { BLOCKS_BY_ID } from './blocks';
import { DEFAULT_LAYOUT } from './defaultLayout';
import { blockInstance, layoutConfig, type BlockInstance, type LayoutConfig } from './schema';

/**
 * Blocks for one slot: the user's if valid, otherwise the default's. Invalid entries are dropped;
 * if that leaves nothing from a non-empty list, the slot falls back to the default (never blank by accident).
 */
export function resolveSlot(config: LayoutConfig | null | undefined, screen: string, slot: string): BlockInstance[] {
  const fallback = DEFAULT_LAYOUT.screens[screen]?.[slot] ?? [];
  const raw = config?.screens?.[screen]?.[slot];
  if (!Array.isArray(raw)) return fallback;
  const out: BlockInstance[] = [];
  for (const item of raw) {
    const inst = blockInstance.safeParse(item);
    if (!inst.success) continue;
    const meta = BLOCKS_BY_ID.get(inst.data.block);
    if (!meta || !meta.slots.includes(`${screen}.${slot}`)) continue;
    const props = meta.props.safeParse(inst.data.props);
    out.push({ block: inst.data.block, props: props.success ? props.data : {} });
  }
  return out.length === 0 && raw.length > 0 ? fallback : out;
}

/** Whole config, or the default when it doesn't parse. */
export function resolveConfig(raw: unknown): LayoutConfig {
  const parsed = layoutConfig.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_LAYOUT;
}

/** First instance of a block anywhere on a screen, with its props (for per-block toggles like rest-timer). */
export function findBlock(config: LayoutConfig, screen: string, blockId: string): BlockInstance | null {
  for (const slot of Object.keys({ ...DEFAULT_LAYOUT.screens[screen], ...config.screens[screen] })) {
    const hit = resolveSlot(config, screen, slot).find((b) => b.block === blockId);
    if (hit) return hit;
  }
  return null;
}

export const isVisible = (b: BlockInstance | null | undefined) => !!b && b.props.visible !== false;
