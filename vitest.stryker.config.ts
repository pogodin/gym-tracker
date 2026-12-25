import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// The tests that the mutation run uses (stryker.config.json): logic only, no screens, no planted breaks of our own.
export default mergeConfig(viteConfig, defineConfig({
  test: { testTimeout: 20_000, exclude: ['**/node_modules/**', 'scripts/**', 'src/ui/**', 'e2e/**'] },
}))
