// AC-5: what the export writes is what the import reads.
import { beforeEach, expect, it, vi } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { createTemplate, listTemplates } from '../data/repos/templates';
import { exportToFile, importFromFile } from './files';

const io = vi.hoisted(() => ({ name: '', json: '' as string | null }));
vi.mock('../platform/files', () => ({
  saveJsonFile: async (name: string, json: string) => { io.name = name; io.json = json; },
  pickJsonFile: async () => io.json,
}));
beforeEach(() => { io.name = ''; io.json = null; });

it('AC-5: a file exported on one phone brings the data to another', async () => {
  const a = await testContext();
  await createTemplate(a, 'Push Day', [{ name: 'Bench Press' }]);
  await exportToFile(a);
  expect(io.name).toBe('gym-tracker-2026-12-20.json');

  const b = await testContext();
  expect(await importFromFile((f) => f(b))).toBe(true);
  expect((await listTemplates(b)).map((t) => t.name)).toEqual(['Push Day']);
});

it('AC-5: picking no file changes nothing, and an unreadable file is reported', async () => {
  const a = await testContext();
  expect(await importFromFile((f) => f(a))).toBe(false);
  io.json = '{"some":"file"}';
  await expect(importFromFile((f) => f(a))).rejects.toThrow('not a Gym Tracker export');
  expect(await listTemplates(a)).toEqual([]);
});
