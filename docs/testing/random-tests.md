<!-- spec: covers=.github/workflows/random-tests.yml,src/sync/testing/**,src/sync/everyWrite.test.ts,src/sync/everythingOnTwoPhones.test.ts,src/sync/restoreOnNewPhone.test.ts -->
# Random tests of sync

Examples written by hand only check the orders of events somebody thought of. Here a seeded generator picks the next action, so each run is random and still repeatable: the seed is in the name of the test.

| Test | What must hold |
|---|---|
| `everythingOnTwoPhones` | Two phones do everything the app can do, on a connection that loses requests and answers, with clocks up to 20 minutes apart. Both and a new phone end with the same data |
| `restoreOnNewPhone` | One phone does everything, a new phone gets it all. The rules for order, numbering and the journal hold after every step |
| `convergence`, `convergenceDeletes` | The same property with fewer kinds of actions, so these reach deeper into edits and deletions |
| `lostResponses` | Requests and answers get lost in every third call |

**Every write takes part.** The actions are in `src/sync/testing/steps.ts`. `everyWrite.test.ts` fails when a function of `src/data/repos` that changes data is not among them: add a named step for it. Both sync bugs of issues #125 and #126 were in writes that no random test made.

## Seeds

- `npm test` always uses the same seeds, so a pull request never fails by chance.
- `npm run test:random` runs only these tests. `RANDOM_FROM=5000 RANDOM_COUNT=1000` gives a thousand new seeds, about a minute each file.
- Every night `random-tests.yml` plays a thousand new seeds, a different thousand each day. A failure opens an issue labelled `random-tests` with the seeds.
- To replay one: `RANDOM_FROM=<seed> RANDOM_COUNT=1 npm run test:random`. The message lists every action before the failure.
- A seed that found a bug: write the shortest story that shows the bug as a normal test with a name, and keep that.
