// Layout config: one JSON document per user, versioned and synced (AI-1, AI-3).
import { z } from 'zod';
import { BLOCKS, BLOCKS_BY_ID, COLORS } from './blocks';

export const blockInstance = z.object({
  block: z.string(),
  props: z.record(z.string(), z.unknown()).default({}),
}).strict();

export const layoutConfig = z.object({
  schemaVersion: z.literal(1),
  theme: z.object({ accent: z.enum(COLORS) }).strict(),
  screens: z.record(z.string(), z.record(z.string(), z.array(blockInstance))),
}).strict();

export type BlockInstance = z.infer<typeof blockInstance>;
export type LayoutConfig = z.infer<typeof layoutConfig>;

/** Max serialized size of a config (AI output guard). */
export const MAX_LAYOUT_BYTES = 32 * 1024;

export interface LayoutProblem { path: string; message: string }

/**
 * Full validation used for AI output (adaptive-ui.md step 4): shape, known blocks in allowed slots,
 * props within each block's schema, every locked block still present and visible (AI-9), size limit.
 */
export function validateLayout(config: unknown): LayoutProblem[] {
  const parsed = layoutConfig.safeParse(config);
  if (!parsed.success) return parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  const problems: LayoutProblem[] = [];
  if (new TextEncoder().encode(JSON.stringify(config)).length > MAX_LAYOUT_BYTES) problems.push({ path: '', message: 'layout too large' });

  const present = new Map<string, boolean>(); // locked block id → visible somewhere
  for (const [screen, slots] of Object.entries(parsed.data.screens)) {
    for (const [slot, blocks] of Object.entries(slots)) {
      blocks.forEach((b, i) => {
        const path = `screens.${screen}.${slot}.${i}`;
        const meta = BLOCKS_BY_ID.get(b.block);
        if (!meta) { problems.push({ path, message: `unknown block ${b.block}` }); return; }
        if (!meta.slots.includes(`${screen}.${slot}`)) problems.push({ path, message: `${b.block} cannot go in ${screen}.${slot}` });
        const props = meta.props.safeParse(b.props);
        if (!props.success) problems.push({ path: `${path}.props`, message: props.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
        if (meta.locked) present.set(b.block, (present.get(b.block) ?? false) || b.props.visible !== false);
      });
    }
  }
  for (const meta of BLOCKS.filter((b) => b.locked)) {
    if (!present.get(meta.id)) problems.push({ path: '', message: `${meta.id} is a core action and cannot be removed or hidden` });
  }
  return problems;
}
