# Release check

Protected, like the rest of `spec/`. These flows run on **the exact APK people install**, on an Android emulator, with real Firebase sign-in and the deployed dev Worker. `flows/` cannot do this: those run a test build where accounts are switched off.

Run by the `release-check` job in `.github/workflows/android.yml` on every pull request (a failure blocks the merge) and on `main` before the APK is published as `android-latest`. The runner is `scripts/release-check/run.sh`; it passes `EMAIL` and `PASSWORD` of a throwaway account.

| Order | Flow | Replaces the manual step |
|---|---|---|
| 1 | `1-workout-and-sign-in.yaml` | create a template, log a workout with the rest timer, find it in the journal and in analytics, sign in, see the account in Profile |
| 2 | `2-second-phone.yaml` | the same account on an empty phone shows the workout, so it really reached the server |
| 3 | `3-delete-account.yaml` | delete the account and its cloud data (also the clean-up) |

Only a person can check: Google's own sign-in window (it belongs to Google and refuses robots; the app's side of it is covered by `src/features/identity.test.ts`), and sound and vibration on a locked phone (WR-15).
