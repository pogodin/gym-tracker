# Adaptive UI: blocks, layout config, AI assistant

Part of [architecture](README.md). Spec: [ai-assistant.md](../../spec/features/ai-assistant.md) (AI-1..AI-10), WR-16.

## Blocks

A **block** is a React component in `src/ui/blocks/<name>/` with:
- `schema.ts`: zod schema of its props (allowed values and ranges: `align: left|center|right`, `shape: square|rounded|round`, `size: s|m|l`, `color: theme token`, `visible: boolean`, block-specific props);
- `meta.ts`: id, which screens/slots accept it, `locked: true` for core actions (AI-9: start workout, log set, finish workout, settings entry, assistant), a one-line description for the AI catalog;
- stable `testID`s (see [spec/scenarios](../../spec/scenarios/README.md)).

MVP blocks (from Figma + spec): `start-button`, `template-list`, `journal-list`, `journal-calendar`, `exercise-card`, `set-row`, `add-set-button`, `finish-button`, `previous-column`, `rest-timer`, `warmup-button`, `plate-calculator`, `elapsed-time`, `chart-card`, `period-selector`, `bottom-bar`, `assistant-button`, `settings-entry`. Adding a block = code + schema + meta + tests, shipped in an app release (no downloaded code, App Store 2.5.2).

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

## Assistant request flow

1. User types text on any screen. App sends `{text, screen, layoutConfig, catalogVersion, appVersion}` to `POST /ai/layout` with the ID token. **No workout data is sent** (AI-7).
2. Worker checks the quota in D1: `ai_usage(user_id, day, count)`, day in the user's local date (sent by the app), limit **20** (AI-10). Over the limit: returns `retryAt` (next local midnight); app says when it's available.
3. Worker calls Claude with the block catalog (cached prompt) and a tool with two outputs: `apply({ops, summary})` or `cannot({partialOps?, missing, summary})`. `ops` are JSON Patch operations on the layout config.
4. Worker **validates**: patch applies, result passes every block schema, no locked block removed or hidden, size limit. Invalid → one retry with the error, then answered as `cannot`.
5. App applies ops as a new `layout_version` (source `ai`) and shows the result immediately (AI-2). **Undo** = new version equal to the previous one; **Reset** = new version equal to the default (AI-8). Nothing is ever overwritten.
6. `cannot`: assistant tells the user what it did (partial) and that the request went to the developer (AI-4).

## Unmet requests → GitHub issues (AI-5, AI-6)

- Worker stores `ai_request(id, user_id, text, screen, status, issue_number, fulfilled_in_version)` in D1 and files an issue in `pogodin/gym-tracker` with label `ai-request`: the user's words, screen, catalog version, anonymous id (hash of uid). No names, emails or workout data.
- **Dedupe**: same normalized text + screen within 7 days adds a "+1 (anon id)" comment instead of a new issue. Max 5 issues per user per day.
- Factory picks up `ai-request` issues; a new block goes through the normal gates. The release PR lists the issues it closes; the Worker marks those requests `fulfilled_in_version = X`.
- On start, an app with version ≥ X asks `GET /ai/pending`, re-runs each pending request against the new catalog (not counted against the daily limit), applies it as a layout version with source `app_update`, and tells the user (AI-6). Only that user's config changes.

## Tests

- Every block: schema test + render test with default props.
- Layout ops: Vitest on patch application, locked-block guard, fallback rendering.
- AI: a set of example requests ("remove the rest timer", "make the finish button round", "add a heart-rate chart") with **recorded** model answers checked by the validator in CI; a small live eval runs nightly, not on PRs.
