// Regression tests for the adaptive UI: what the assistant changes in the layout really changes on screen.
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RECORDED } from '../../../worker/src/recorded';
import { buttonClass } from '../kit/blockStyle';
import { COLORS } from './blocks';
import { DEFAULT_LAYOUT } from './defaultLayout';
import { applyPatch, type PatchOp } from './patch';
import { validateLayout, type LayoutConfig } from './schema';
import { Slot, type BlockRenderers } from './Slot';

const header: BlockRenderers = {
  'elapsed-time': (_p, k) => <span key={k} id="elapsed">0:00</span>,
  'assistant-button': (_p, k) => <span key={k} id="assistant">AI</span>,
  'finish-button': (p, k) => <button key={k} id="finish" className={buttonClass({ size: 's', ...p })}>Finish</button>,
  'cancel-button': (_p, k) => <button key={k} id="cancel">Cancel</button>,
};

const renderHeader = (layout: LayoutConfig) => renderToStaticMarkup(
  <Slot layout={layout} screen="workout" slot="header" direction="row" defaultAlign="right" render={header} title={<b id="title">Push</b>} />,
);
const finishClass = (html: string) => /<button id="finish" class="([^"]*)"/.exec(html)?.[1] ?? '';
const change = (ops: PatchOp[]) => {
  const next = applyPatch(DEFAULT_LAYOUT, ops);
  expect(validateLayout(next)).toEqual([]);
  return next;
};

describe('adaptive UI renders what the layout says (AI-1, AI-2)', () => {
  it('recorded "make the finish button round" changes the button shape on screen', () => {
    const answer = RECORDED['make the finish button round'];
    expect(answer.kind).toBe('apply');
    const before = finishClass(renderHeader(DEFAULT_LAYOUT));
    const after = finishClass(renderHeader(change(answer.kind === 'apply' ? answer.ops : [])));
    expect(before).toContain('rounded-xl');
    expect(after).toContain('rounded-full');
  });

  it('color and size props reach the button', () => {
    const html = renderHeader(change([
      { op: 'replace', path: '/screens/workout/header/2/props/color', value: 'green' },
      { op: 'add', path: '/screens/workout/header/2/props/size', value: 'l' },
    ]));
    expect(finishClass(html)).toContain('bg-green-600');
    expect(finishClass(html)).toContain('text-lg');
  });

  it('align left moves a block before the title; right keeps it after', () => {
    const order = (html: string) => ['elapsed', 'title', 'finish'].sort((a, b) => html.indexOf(`id="${a}"`) - html.indexOf(`id="${b}"`));
    expect(order(renderHeader(DEFAULT_LAYOUT))).toEqual(['title', 'elapsed', 'finish']);
    const moved = change([{ op: 'replace', path: '/screens/workout/header/2/props/align', value: 'left' }]);
    expect(order(renderHeader(moved))).toEqual(['finish', 'title', 'elapsed']);
  });

  it('hidden blocks disappear, and an added block appears', () => {
    const hidden = change([{ op: 'add', path: '/screens/workout/header/1/props/visible', value: false }]);
    expect(renderHeader(hidden)).not.toContain('id="assistant"');
    const added = change([{ op: 'add', path: '/screens/workout/header/-', value: { block: 'cancel-button', props: {} } }]);
    expect(renderHeader(added)).toContain('id="cancel"');
  });

  it('column slots place blocks by align', () => {
    const footer = { 'cancel-button': (_p: unknown, k: string) => <span key={k}>Cancel</span> };
    const layout = change([{ op: 'add', path: '/screens/workout/footer/1/props/align', value: 'right' }]);
    const html = renderToStaticMarkup(<Slot layout={layout} screen="workout" slot="footer" render={footer} />);
    expect(html).toContain('data-block="cancel-button" class="self-end"');
  });

  it('every recorded "apply" answer is a valid change of the default layout', () => {
    for (const [text, a] of Object.entries(RECORDED)) {
      if (a.kind !== 'apply' || text === 'remove the finish button') continue; // that one must be rejected (AI-9)
      expect(validateLayout(applyPatch(DEFAULT_LAYOUT, a.ops)), text).toEqual([]);
    }
    expect(validateLayout(applyPatch(DEFAULT_LAYOUT, (RECORDED['remove the finish button'] as { ops: PatchOp[] }).ops)).length).toBeGreaterThan(0);
  });

  it('every theme accent the AI may pick has a palette', () => {
    const css = readFileSync(new URL('../accent.css', import.meta.url), 'utf8');
    for (const c of COLORS) expect(css).toContain(c === 'blue' ? '[data-accent="blue"]' : `[data-accent="${c}"]`);
  });
});
