import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'
import floors from './scripts/proof/coverage-floors.json' with { type: 'json' }

// `npm test` fails when less of the logic is run by the unit tests than its floor. Floors may rise, not fall
// (docs/testing/proof-map.md). Screens have none: flows cover them.
export default mergeConfig(viteConfig, defineConfig({
  test: {
    coverage: {
      include: Object.keys(floors).map((dir) => `${dir}/*.{ts,tsx}`),
      reporter: ['text-summary'],
      thresholds: Object.fromEntries(Object.entries(floors).map(([dir, lines]) => [dir, { lines }])),
    },
  },
}))
