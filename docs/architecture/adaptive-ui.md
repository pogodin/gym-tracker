# Adaptive UI: blocks, layout config, AI assistant

Part of [architecture](README.md). Spec: [ai-assistant.md](../../spec/features/ai-assistant.md) (AI-1..AI-10), WR-16.

<!-- spec: covers=src/ui/layout/blocks.ts -->
## Blocks

A **block** is a piece of a screen that the layout config can place, move, restyle or hide. Each block is one entry in the catalog `src/ui/layout/blocks.ts`:
- a zod schema of its props (every block: `align: left|center|right`, `shape: square|rounded|round`, `size: s|m|l`, `color`, `visible`; plus block-specific props);
- its id, the `screen.slot` places that accept it, `locked: true` for core actions (AI-9: start workout, log set, finish workout, settings entry, assistant), and a one-line description for the AI catalog.

The screens in `src/ui/screens/` render the blocks; elements carry stable test ids (see [spec/scenarios](../../spec/scenarios/README.md)).

Blocks today (24): `bottom-bar`, `start-button`, `assistant-button`, `settings-entry`, `journal-list`, `journal-calendar`, `template-list`, `empty-workout-button`, `elapsed-time`, `finish-button`, `cancel-button`, `set-row`, `previous-column`, `add-set-button`, `warmup-button`, `plate-calculator`, `rest-timer`, `add-exercise-button`, `period-selector`, `chart-card`, `units-setting`, `theme-setting`, `plates-setting`, `trash-entry`. Adding a block = code + catalog entry + tests, shipped in an app release (no downloaded code, App Store 2.5.2). Blocks built by the AI request loop live apart from the hand-written ones: entries in `src/ui/blocks/catalog.ts` (`GENERATED_CATALOG`, append-only) and renderers in `src/ui/blocks/renderers.tsx`; `blocks.ts` appends them and `CATALOG_VERSION` grows with their count, and `Slot.tsx` falls back to the generated renderers for a block it does not know. See [ai-request-loop.md](ai-request-loop.md).

<!-- spec: covers=src/ui/layout/schema.ts,src/ui/layout/defaultLayout.ts,src/ui/layout/resolve.ts,src/ui/layout/patch.ts,src/ui/layout/Slot.tsx -->
## Layout config

One JSON document per user, versioned in `layout_version` and synced (AI-3):

```json
{
  "schemaVersion": 1,
  "theme": { "accent": "blue" },
  "screens": {
    "workout": {
      "header": [ { "block": "elapsed-time", "props": {} } ],
      "exercise": [
        { "block": "previous-column", "props": { "visible": true } },
        { "block": "rest-timer", "props": { "visible": true, "position": "bottom" } }
      ],
      "footer": [ { "block": "finish-button", "props": { "align": "right", "shape": "rounded" } } ]
    }
  }
}
```

The renderer fills each screen's slots from the config, falling back to defaults for anything missing or invalid, so a bad config can never blank a screen.

<!-- spec: covers=worker/src/ai.ts,src/features/assistant.ts,src/ui/screens/Assistant.tsx -->
## Assistant request flow

1. User types text on any screen. App sends `{text, screen, layoutConfig, catalogVersion, appVersion, tzOffsetMin}` to `POST /ai/layout` with the ID token. **No workout data is sent** (AI-7).
2. Worker checks the quota in D1: `ai_usage(user_id, day, count)`, day = the user's local date, worked out by the Worker from its own clock and the phone's time zone (the phone's date is never trusted, so changing it gives no extra requests), limit **20** (AI-10). A layout over 32 KB is refused (413) before anything is counted, because it goes into the prompt. All users together share 1000 requests and 4 million tokens per UTC day; past either, the assistant answers "not available" (503). Over the limit: returns `retryAt` (next local midnight); app says when it's available.
3. Worker calls Claude with the block catalog (cached prompt) and a tool with two outputs: `apply({ops, summary})` or `cannot({partialOps?, missing, summary})`. `ops` are JSON Patch operations on the layout config.
4. Worker **validates**: patch applies, result passes every block schema, no locked block removed or hidden, size limit. Invalid → one retry with the error, then answered as `cannot`.
5. App applies ops as a new `layout_version` (source `ai`) and shows the result immediately (AI-2). **Undo** = new version equal to the previous one; **Reset** = new version equal to the default (AI-8). Nothing is ever overwritten.
6. `cannot`: assistant tells the user what it did (partial) and that the request went to the developer (AI-4). The Worker files the request first and corrects the answer to what really happened: if nothing was filed (GitHub down, no token, per-user cap reached) the answer says the request could not be passed on, and the response carries `sent: false`.

<!-- spec: covers=worker/src/issues.ts -->
## Unmet requests → GitHub issues (AI-5, AI-6)

- Worker stores `ai_request(id, user_id, text, screen, status, issue_number, fulfilled_in_version)` in D1 and files an issue in `pogodin/gym-tracker` with label `ai-request`: the user's words, screen, catalog version, anonymous id (hash of uid). No names, emails or workout data.
- **Dedupe**: same normalized text + screen within 7 days adds a "+1 (anon id)" comment instead of a new issue. Max 5 issues or comments per user per day, and 20 for all users together, because the repository is public and logins are free to create. Text that comes from the app is written as inline code, so it cannot @mention anyone or add links.
- Factory picks up `ai-request` issues; a new block goes through the normal gates. The release PR lists the issues it closes; the Worker marks those requests `fulfilled_in_version = X`.
- On start, an app with version ≥ X asks `GET /ai/pending`, re-runs each pending request against the new catalog (not counted against the daily limit), applies it as a layout version with source `app_update`, and tells the user (AI-6). Only that user's config changes.

## Tests

- Every block: schema test + render test with default props.
- Layout ops: Vitest on patch application, locked-block guard, fallback rendering.
- AI: a set of example requests ("remove the rest timer", "make the finish button round", "add a heart-rate chart") with **recorded** model answers checked by the validator in CI; a small live eval runs nightly, not on PRs.
