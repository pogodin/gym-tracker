import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT } from './defaultLayout';
import { applyPatch } from './patch';
import { findBlock, isVisible, resolveSlot } from './resolve';
import { MAX_LAYOUT_BYTES, validateLayout } from './schema';
import { BLOCKS } from './blocks';
import { testContext } from '../../data/testing/testContext';
import { appendLayout, currentLayout, resetLayout, undoLayout } from '../../data/repos/layout';

describe('layout config (AI-1, AI-9)', () => {
  it('default layout is valid and places every block it uses in an allowed slot', () => {
    expect(validateLayout(DEFAULT_LAYOUT)).toEqual([]);
  });

  it('every block has a description for the AI catalog', () => {
    for (const b of BLOCKS) expect(b.description.length).toBeGreaterThan(10);
  });

  it('WR-16: hiding the rest timer is allowed', () => {
    const next = applyPatch(DEFAULT_LAYOUT, [{ op: 'replace', path: '/screens/workout/exercise/5/props/visible', value: false }]);
    expect(validateLayout(next)).toEqual([]);
    expect(isVisible(findBlock(next, 'workout', 'rest-timer'))).toBe(false);
  });

  it('making the finish button round and moving it left is allowed', () => {
    const next = applyPatch(DEFAULT_LAYOUT, [
      { op: 'replace', path: '/screens/workout/header/2/props/shape', value: 'round' },
      { op: 'move', from: '/screens/workout/header/2', path: '/screens/workout/header/0' },
    ]);
    expect(validateLayout(next)).toEqual([]);
    expect(resolveSlot(next, 'workout', 'header')[0]).toEqual({ block: 'finish-button', props: { align: 'right', shape: 'round', color: 'blue' } });
  });

  it('AI-9: removing or hiding a core action is rejected', () => {
    const removed = applyPatch(DEFAULT_LAYOUT, [{ op: 'remove', path: '/screens/workout/header/2' }]);
    expect(validateLayout(removed).map((p) => p.message)).toContain('finish-button is a core action and cannot be removed or hidden');
    const hidden = applyPatch(DEFAULT_LAYOUT, [{ op: 'add', path: '/screens/nav/center/0/props/visible', value: false }]);
    expect(validateLayout(hidden).map((p) => p.message)).toContain('start-button is a core action and cannot be removed or hidden');
  });

  it('rejects unknown blocks, wrong slots and bad props', () => {
    const bad = applyPatch(DEFAULT_LAYOUT, [
      { op: 'add', path: '/screens/workout/footer/-', value: { block: 'heart-rate-chart', props: {} } },
      { op: 'add', path: '/screens/journal/body/-', value: { block: 'rest-timer', props: {} } },
      { op: 'replace', path: '/screens/workout/header/2/props/shape', value: 'hexagon' },
    ]);
    const messages = validateLayout(bad).map((p) => p.message).join('\n');
    expect(messages).toContain('unknown block heart-rate-chart');
    expect(messages).toContain('rest-timer cannot go in journal.body');
    expect(messages).toContain('shape');
  });

  it('a broken config never blanks a screen', () => {
    expect(resolveSlot(null, 'workout', 'header')).toEqual(DEFAULT_LAYOUT.screens.workout.header);
    const broken = { ...DEFAULT_LAYOUT, screens: { workout: { header: [{ block: 'nope' }, { block: 'finish-button', props: { shape: 'x' } }] } } };
    expect(resolveSlot(broken as never, 'workout', 'header')).toEqual([{ block: 'finish-button', props: {} }]);
  });

  it('a slot whose blocks are all invalid falls back to the default', () => {
    const cfg = structuredClone(DEFAULT_LAYOUT);
    const [screen, slots] = Object.entries(cfg.screens)[0];
    const slot = Object.keys(slots)[0];
    cfg.screens[screen][slot] = [{ block: 'no-such-block', props: {} }];
    expect(resolveSlot(cfg, screen, slot)).toEqual(DEFAULT_LAYOUT.screens[screen][slot]);
  });

  it('size limit counts bytes, not characters', () => {
    const cfg = structuredClone(DEFAULT_LAYOUT);
    cfg.screens['ж'.repeat(MAX_LAYOUT_BYTES / 2 + 10)] = {}; // under the limit in characters, over it in bytes
    expect(validateLayout(cfg).some((p) => p.message === 'layout too large')).toBe(true);
  });

  it('patch failures reject the whole patch', () => {
    expect(() => applyPatch(DEFAULT_LAYOUT, [{ op: 'remove', path: '/screens/workout/header/9' }])).toThrow();
    expect(() => applyPatch(DEFAULT_LAYOUT, [{ op: 'test', path: '/theme/accent', value: 'red' }])).toThrow();
  });
});

describe('layout versions (AI-3, AI-8)', () => {
  it('undo walks back, reset returns to default, nothing is overwritten', async () => {
    const ctx = await testContext();
    const a = applyPatch(DEFAULT_LAYOUT, [{ op: 'replace', path: '/theme/accent', value: 'green' }]);
    const b = applyPatch(a, [{ op: 'replace', path: '/theme/accent', value: 'red' }]);
    expect(await undoLayout(ctx, DEFAULT_LAYOUT)).toBeNull();
    await appendLayout(ctx, a, 'ai');
    await appendLayout(ctx, b, 'ai');
    expect((await undoLayout(ctx, DEFAULT_LAYOUT))?.config).toEqual(a);
    expect((await undoLayout(ctx, DEFAULT_LAYOUT))?.config).toEqual(DEFAULT_LAYOUT);
    expect(await undoLayout(ctx, DEFAULT_LAYOUT)).toBeNull();
    await appendLayout(ctx, b, 'ai');
    await resetLayout(ctx, DEFAULT_LAYOUT);
    const cur = await currentLayout(ctx);
    expect([cur?.versionNo, cur?.source, cur?.config]).toEqual([6, 'reset', DEFAULT_LAYOUT]);
  });
});
