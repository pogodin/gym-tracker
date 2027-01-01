<!-- spec: covers=scripts/flows/** -->
# Acceptance flows in the browser

The files in `spec/scenarios/flows` run twice on every pull request:

| | Browser | Android emulator |
|---|---|---|
| Time | under a minute | about 18 minutes |
| App | Web build in Chromium | Android build, as Maestro sees it |
| Good for | Everything a user does or sees; quick checks while building | What only a phone has: the app being killed, the back button, the keyboard, the WebView, native SQLite |

The flow files are the same. The factory's [browser player](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md) reads the Maestro YAML and performs its steps with Playwright, so there is no second copy to keep up to date.

```bash
npm run test:e2e:flows                         # all flows
npm run test:e2e:flows -- template-versions    # one flow
```

Set `PW_CHROMIUM` to use a preinstalled Chromium. The script builds the web app into a temporary folder and starts its own Worker with recorded AI answers and a stand-in for GitHub. In CI it runs inside `npm run test:e2e:ai` (`e2e-web` workflow).

The player's rules and how it differs from Maestro are in [the factory's document](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md). Here:

- The same script records [demo videos](../demos/README.md): `npm run demo`.
- `npm test` checks that every flow uses only steps the player knows.
- A flow that only a phone can prove is listed with its reason in `scripts/flows/device-only.json`. It still runs on the emulator.
