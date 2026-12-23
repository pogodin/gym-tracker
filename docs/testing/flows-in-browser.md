<!-- spec: covers=scripts/flows/** -->
# Acceptance flows in the browser

The files in `spec/scenarios/flows` run twice on every pull request:

| | Browser | Android emulator |
|---|---|---|
| Time | under a minute | about 18 minutes |
| App | Web build in Chromium | Android build, as Maestro sees it |
| Good for | Everything a user does or sees; quick checks while building | What only a phone has: the app being killed, the back button, the keyboard, the WebView, native SQLite |

The flow files are the same. `scripts/flows/play.mjs` reads the Maestro YAML and performs its steps with Playwright, so there is no second copy to keep up to date.

```bash
npm run test:e2e:flows                         # all flows
scripts/flows/run.sh template-versions         # one flow
```

Set `PW_CHROMIUM` to use a preinstalled Chromium. The script builds the web app into a temporary folder and starts its own Worker with recorded AI answers and a stand-in for GitHub. In CI it runs inside `npm run test:e2e:ai` (`e2e-web` workflow).

## Rules of the player

- It knows a fixed list of steps. An unknown step or selector fails the flow; nothing is skipped silently. `npm test` checks that every flow uses only known steps.
- A failed flow is played once more. If it passes only then, it is reported as flaky.
- A flow that only a phone can prove is listed with its reason in `scripts/flows/device-only.json`. It still runs on the emulator.
- Pictures of failures go to `flow-failures/`.

## Differences from Maestro

- Android's back button is imitated: Escape when a sheet is open, otherwise one step back in the browser's history.
- `extendedWaitUntil` waits for 15 seconds at most.
