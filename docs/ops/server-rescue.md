<!-- spec: covers=worker/ops/**,.github/workflows/backup.yml,.github/workflows/server-rescue.yml,.github/workflows/worker.yml -->
# When the server or its data is broken

Phones keep working without the server: every phone holds its own data. So there is time to choose the right way back.

| What happened | Way back | What is lost | Who decides |
|---|---|---|---|
| A new version does not answer after a deploy | `worker.yml` returns to the previous version by itself | Nothing | Nobody needs to |
| A new version answers but does the wrong thing | `code-back` with the version id from the summary of the deploy that brought it | Nothing. The database keeps its new tables, the old code ignores them | The agent, who reports it |
| Data was damaged in the last 7 days | `restore-point` with the bookmark from the summary of the last deploy, or one for a moment in time | What the server got after that moment and no phone holds | Sergey |
| Data was damaged earlier, or a table is gone | `restore-copy` with the key of a nightly copy (last 30 days) | What the server got after that night and no phone holds | Sergey |

7 days is what D1 keeps on Cloudflare's free plan (30 on the paid one). How to start one: Actions → `server-rescue` → Run workflow on `main`, choose the action and the environment. Every action prints how to undo it.

**After `restore-point` and `restore-copy` the phones fill the gap.** Both actions set `restored_at` in the table `server_state`. A phone that sees a new value sends everything it holds once more, so what was saved after that moment returns to the server as soon as each phone syncs. Really lost is only what no signed-in phone holds any more. What was deleted for good after that moment comes back.

A copy made before a later migration lacks its tables: after `restore-copy` apply the missing migrations: for dev run the `worker` workflow, for prod run `release`, which deploys the released version again.

## Copies

`backup.yml` copies `gym-tracker-dev` and, once it exists, `gym-tracker-prod` every night.

- **Where**: the KV namespace `gym-tracker-backups` in the same Cloudflare account. It is free and needs no card. Never as a GitHub artifact: this repository is public, and so are its artifacts.
- **How long**: 30 days, then Cloudflare removes them. Data of a deleted account can live on in copies for that time.
- **Is it any good**: each copy is loaded, counted and read back when it is made. On Sundays, and when the workflow is started by hand, the newest one is restored into an empty throwaway database and every table is counted.
- **A failure** opens an issue labelled `problem`. A copy that did not start at all is started by the `schedules` watch.
- **Limits**: a copy may take 24 MB compressed; above that the workflow fails and says so. All copies live in one Cloudflare account: they do not help if the account itself is lost.

## Rehearsal

`server-rescue` with the action `rehearse` makes a throwaway server and database, plays a bad release, damaged data and a lost table on them, checks after each that a phone still sees every workout, and removes everything. Run it before the first outside user and after any change to `worker/ops/`.

The tests in `worker/test/backup.test.ts` run the copy and the restore on every pull request, with the real `wrangler` commands on a local database. Only the rehearsal can prove what happens at Cloudflare: going back to a restore point and to an earlier version.
