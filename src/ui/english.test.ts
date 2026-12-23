import { expect, it } from 'vitest';

const files = import.meta.glob<string>(['/index.html', '/src/**/*.{ts,tsx}', '!/src/**/*.test.*'], { eager: true, query: '?raw', import: 'default' });

it('AC-7: the interface has no text in another alphabet', () => {
  expect(Object.keys(files).length).toBeGreaterThan(50);
  expect(files['/index.html']).toContain('lang="en"');
  const foreign = Object.entries(files).flatMap(([file, text]) => (text.match(/[^\P{L}\p{Script=Latin}]+/gu) ?? []).map((w) => `${file}: ${w}`));
  expect(foreign).toEqual([]);
});
