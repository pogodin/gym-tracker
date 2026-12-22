// Renderers for the blocks in ./catalog.ts. Slot falls back to these when a screen has no renderer
// of its own for a block, so a new block needs no change to the screens.
import type { BlockRenderers } from '../layout/Slot';

export const GENERATED_RENDERERS: BlockRenderers = {};
