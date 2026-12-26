<!-- spec: covers=.github/workflows/play-release.yml,scripts/play-release/**,.env.play -->
# The build for Google Play

`play-release.yml`, started by hand on `main`, makes `gym-tracker.aab`: the app with the server and the Firebase project for real users, signed with our upload key. A pull request that touches this build proves it with a throwaway key.

It stops with a clear message when the upload key or the Firebase file is missing, when that file belongs to another project than the one the server accepts, or when the server for real users does not answer.

| | Test build (`android.yml`) | Google Play (`play-release.yml`) |
|---|---|---|
| Server | `gym-api-dev` | `gym-api-prod` |
| Sign-in and crash reports | Firebase `gym-tracker-testing` | Firebase `gym-tracker-prod` |
| Signed with | the shared debug key in this repository | the upload key; Google signs again with its own |
| Installs over the other | no: remove the test build first, export the data before | |

## What it needs first, in this order

Only the owner of the accounts can do 1 to 4. Agents never see the key or its password.

1. **Google Play developer account**, and in it the app `com.gymtracker.app` with Play App Signing (the default).
2. **Firebase project `gym-tracker-prod`**: sign-in with email and Google, anonymous sign-in, an Android app `com.gymtracker.app`, Crashlytics. Its `google-services.json` goes to `android/app/src/release/google-services.json`; it is not a secret.
3. **Upload key**, made on the owner's computer and kept in a password manager together with its password:
   `keytool -genkeypair -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000`
   In the GitHub environment `factory`: `ANDROID_UPLOAD_KEYSTORE` (the file in base64) and `ANDROID_UPLOAD_PASSWORD`. A lost upload key can be replaced through Google Play; the key Google signs with is kept by Google.
4. **Keys of the prod server** in the same environment: `ANTHROPIC_API_KEY`, `GH_ISSUES_TOKEN`.
5. **The prod server**: run `worker.yml` with the environment `prod`, then `backup.yml` once.
6. For every later release run `worker.yml` for `prod` before the build, so that the server knows the app's new blocks (AI-6).
   Then run `play-release.yml`, download `gym-tracker-aab` and upload it to the internal testing track.
7. **Google sign-in**: copy the SHA-1 of the *app signing key* from Google Play (App integrity) into the Firebase project. Without it sign-in with Google fails only in the app installed from Google Play.

## Not proven yet

`release-check` drives the test build. The app installed from Google Play cannot be driven the same way, because its WebView is closed to tools. Before the first tester: install it from the internal track once, sign in with Google and see one workout on the server.
