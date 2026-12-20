// Renders one layout slot: the configured blocks in order, each through the screen's renderer.
import type { ReactNode } from 'react';
import type { CommonProps } from './blocks';
import { resolveSlot } from './resolve';
import type { LayoutConfig } from './schema';

export type BlockRenderers = Partial<Record<string, (props: CommonProps & Record<string, unknown>, key: string) => ReactNode>>;

export function Slot({ layout, screen, slot, render, className }: {
  layout: LayoutConfig; screen: string; slot: string; render: BlockRenderers; className?: string;
}) {
  const blocks = resolveSlot(layout, screen, slot).filter((b) => b.props.visible !== false);
  const nodes = blocks.map((b, i) => render[b.block]?.(b.props as CommonProps, `${b.block}-${i}`)).filter(Boolean);
  if (!nodes.length) return null;
  return <div className={className}>{nodes}</div>;
}
