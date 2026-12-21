import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // NumberField keeps typed text local while focused and re-syncs from props otherwise.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  // Import boundaries (docs/architecture/README.md, section 3; picture: docs/architecture/diagrams/modules.md).
  // Patterns match the import path, so '../data/db' is caught by '**/data/*'.
  ...[
    { files: ['src/domain/**'], no: ['**/data/**', '**/sync/**', '**/platform/**', '**/features/**', '**/ui/**'], why: 'domain is pure: it imports nothing from other areas' },
    { files: ['src/platform/**'], no: ['**/data/**', '**/sync/**', '**/domain/**', '**/features/**', '**/ui/**'], why: 'platform wrappers import nothing app-specific' },
    { files: ['src/data/**'], no: ['**/sync/**', '**/platform/**', '**/features/**', '**/ui/**'], why: 'data imports only domain' },
    { files: ['src/sync/**'], no: ['**/platform/**', '**/features/**', '**/ui/**'], why: 'sync imports only data and domain' },
    { files: ['src/ui/**'], no: ['**/data/*', '!**/data/repos', '**/sync/**', '**/platform/**'], why: 'screens and blocks use domain, features and data/repos; never the database, sync or platform directly' },
  ].map(({ files, no, why }) => ({
    files,
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: no, message: `Import boundary: ${why}.` }] }] },
  })),
  {
    // Provider + hooks modules: fast refresh boundaries don't matter here.
    files: ['src/features/**/*.{ts,tsx}'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
