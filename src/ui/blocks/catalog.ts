// Blocks added by the AI request loop (docs/architecture/ai-request-loop.md): one entry per built
// request, plus its renderer in ./renderers.tsx. Append only: never edit or remove an entry, so
// layouts saved with an older catalog keep working.
import type { z } from 'zod';

export interface GeneratedBlock {
  id: string;
  /** "screen.slot" places this block may go. */
  slots: string[];
  /** One line for the AI catalog. */
  description: string;
  /** Block-specific props (enums or booleans only). */
  extra?: z.ZodRawShape;
  /** The ai-request issue this block was built for. */
  issue: number;
}

export const GENERATED_CATALOG: GeneratedBlock[] = [];
