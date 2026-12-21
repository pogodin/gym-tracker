// Renders one layout slot: the configured blocks in order, each through the screen's renderer.
// `align` moves a block: in a row slot to the left, middle or right group; in a column slot
// to the start, center or end of the line (AI-1: "move the finish button to the left").
import type { ReactNode } from 'react';
import type { CommonProps } from './blocks';
import { resolveSlot } from './resolve';
import type { LayoutConfig } from './schema';
import { GENERATED_RENDERERS } from '../blocks/renderers';

export type BlockRenderers = Partial<Record<string, (props: CommonProps & Record<string, unknown>, key: string) => ReactNode>>;
type Align = NonNullable<CommonProps['align']>;

const SELF: Record<Align, string> = { left: 'self-start', center: 'self-center', right: 'self-end' };

export function Slot({ layout, screen, slot, render, className, direction = 'column', defaultAlign, title, extra }: {
  layout: LayoutConfig; screen: string; slot: string; render: BlockRenderers; className?: string;
  /** Row slots in a header: the screen title, placed between the left and the other groups. */
  title?: ReactNode;
  /** Row slots: fixed (non-layout) controls shown before the right group. */
  extra?: ReactNode;
  /** row: blocks sit side by side (headers); column: stacked (bodies, footers). */
  direction?: 'row' | 'column';
  /** Where a block without `align` goes. Row default: right; column default: full width. */
  defaultAlign?: Align;
}) {
  const blocks = resolveSlot(layout, screen, slot).filter((b) => b.props.visible !== false);
  const items: { node: ReactNode; align: Align | undefined; key: string; id: string }[] = [];
  blocks.forEach((b, i) => {
    const props = b.props as CommonProps & Record<string, unknown>;
    const node = (render[b.block] ?? GENERATED_RENDERERS[b.block])?.(props, `${b.block}-${i}`);
    if (node) items.push({ node, align: props.align ?? defaultAlign, key: `${b.block}-${i}`, id: b.block });
  });
  if (direction === 'row') {
    const group = (a: Align) => items.filter((x) => (x.align ?? 'right') === a).map((x) => (
      <div key={x.key} data-block={x.id} className="flex items-center">{x.node}</div>
    ));
    const center = group('center');
    return (
      <div className={`flex min-w-0 flex-1 items-center gap-2 ${className ?? ''}`} data-slot={`${screen}.${slot}`}>
        {group('left')}
        <div className="min-w-0 flex-1">{title}</div>
        {center.length > 0 && <>{center}<div className="flex-1" /></>}
        {extra}
        {group('right')}
      </div>
    );
  }

  if (!items.length) return null;

  return (
    <div className={`flex flex-col ${className ?? ''}`} data-slot={`${screen}.${slot}`}>
      {items.map((x) => (
        <div key={x.key} data-block={x.id} className={x.align ? SELF[x.align] : 'self-stretch'}>{x.node}</div>
      ))}
    </div>
  );
}
