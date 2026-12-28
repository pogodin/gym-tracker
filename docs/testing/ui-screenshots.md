<!-- spec: covers=scripts/ui-shots/**,.github/workflows/ui-shots.yml,.github/workflows/ui-shots-refresh.yml -->
# Before/after screenshots

Every pull request that can change a screen is photographed before and after. The owner sees the changed screens side by side on the decision card, with the changes framed and described. Rules and design: [dim-forge factory/ui-shots.md](https://github.com/pogodin/dim-forge/blob/main/factory/ui-shots.md).

- `scripts/ui-shots/screens.mjs` lists the screens and how to reach each one. **When you build a new screen, dialog or state, add it there in the same pull request.** Demo data is made through the interface: one program and three workouts, the last with a set not done. A few states make their own, such as `exercise-picker-rest`: bench press two days ago; `exercise-picker-rest-server` also plays the server; `journal-request-delivered` adds an example block, because none has been built from a request yet. In `open`, wait for the content you just added, not for something that was on the screen before it: otherwise the picture may be taken too early.
- The tool that takes and compares the pictures is [ui-shots.mjs in dim-forge](https://github.com/pogodin/dim-forge/blob/main/factory/ui-shots/ui-shots.mjs). A screen that differs is photographed a second time, and only a difference that is there both times counts; the log warns about the others.
- `.github/workflows/ui-shots.yml` calls the shared job in dim-forge, which runs the tool and puts the pictures on the `ui-shots` branch.
- The shared reviewer in dim-forge gives those pictures to the AI, which writes the words under each pair from what it sees. **No pictures, no review:** when the check fails or gives no result, the change does not go forward. With pictures, every changed screen goes to the owner, who looks at both and approves. It also checks that every changed screen got its words.
- `.github/workflows/ui-shots-refresh.yml` keeps the pictures true when `main` moves. After a merge that changed a screen, every open pull request with the same screen gets `main` merged in, so both of its pictures are taken again and it is reviewed again. The job itself lives in dim-forge, where its tests are.

The check fails when a listed screen can't be opened, or when interface files changed and no screen looks different. If nothing visible changed, say so in the description, `No visible change: <reason>`, and re-run the failed job, then the `review` job.

The account section exists only in the phone app. For its screens (`account…`) the Firebase plugin is replaced by a made-up account inside `src/platform/auth.ts`, as the dev server hands it to the browser; the rest is the app's own code.

Not covered: Google's own sign-in window; anything below the first screen height. A change there can't go forward until `screens.mjs` can show it.

Run it locally:

```bash
git worktree add --detach /tmp/base origin/main && cp -a node_modules /tmp/base/
scripts/factory.sh   # fetches the tool
node node_modules/.cache/dim-forge/factory/ui-shots/ui-shots.mjs --config scripts/ui-shots/screens.mjs --base /tmp/base --head . --out /tmp/shots
```

`/tmp/shots/<screen>-pair.png` shows both versions in one picture.
