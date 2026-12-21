import { describe, expect, it } from 'vitest';
import { GENERATED_CATALOG } from './catalog';
import { GENERATED_RENDERERS } from './renderers';
import { BLOCKS, CATALOG_VERSION } from '../layout/blocks';
import { DEFAULT_LAYOUT } from '../layout/defaultLayout';

const SLOTS = new Set(Object.entries(DEFAULT_LAYOUT.screens).flatMap(([s, slots]) => Object.keys(slots).map((k) => `${s}.${k}`)));

describe('generated blocks (AI request loop)', () => {
  it('every generated block has a renderer, a known slot, a unique id and its issue', () => {
    for (const g of GENERATED_CATALOG) {
      expect(GENERATED_RENDERERS[g.id], g.id).toBeTypeOf('function');
      expect(g.id).toMatch(/^[a-z][a-z0-9-]{2,40}$/);
      expect(BLOCKS.filter((b) => b.id === g.id)).toHaveLength(1);
      for (const s of g.slots) expect(SLOTS.has(s), `${g.id}: ${s}`).toBe(true);
      expect(g.issue).toBeGreaterThan(0);
    }
  });

  it('generated blocks are never core actions, and each one raises the catalog version', () => {
    for (const g of GENERATED_CATALOG) expect(BLOCKS.find((b) => b.id === g.id)?.locked).toBe(false);
    expect(CATALOG_VERSION).toBe(1 + GENERATED_CATALOG.length);
  });

  it('no renderer without a catalog entry', () => {
    for (const id of Object.keys(GENERATED_RENDERERS)) expect(GENERATED_CATALOG.some((g) => g.id === id), id).toBe(true);
  });
});
