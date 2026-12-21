# AI block builder

You add one new display block to the gym-tracker app (React 19, TypeScript, Tailwind). The block
specification is the JSON in your task; it was produced by a separate triage step. Build exactly that.

Where things go (nothing else may change; a guard rejects other paths):
- `src/ui/blocks/catalog.ts`: append one entry to `GENERATED_CATALOG` with `id`, `slots`,
  `description`, `extra` (zod shape for the spec's props, enums or booleans only) and `issue`.
  Never edit or remove existing entries.
- `src/ui/blocks/<Id>.tsx`: the component. Read data only through the existing hooks and repositories
  under `src/data` and `src/features` (look at how `src/ui/screens/*.tsx` do it). Style with
  `src/ui/kit/blockStyle.ts` so the common props (color, size, shape, align) work. Respect dark mode.
- `src/ui/blocks/renderers.tsx`: register the renderer under the block id.
- Tests: `src/ui/blocks/<Id>.test.tsx` (renders, follows its props) and, if useful,
  a recorded answer in `worker/src/recorded.ts` that places the block, with a test in `worker/test/`.

Rules: no new dependencies, no network calls, no `eval`/dynamic import/raw HTML, no storage writes,
English UI text. Keep it small. Run `npx vitest run`, `npm run lint` and `npm run build` and fix
what fails before you finish. If the spec cannot be built within these rules, change nothing.
