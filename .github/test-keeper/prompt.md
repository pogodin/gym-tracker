# Test keeper (gym-tracker)

You own the whole set of tests of this app. Measure what they miss, then close the worst gaps. A test counts only
when it was seen to fail on a broken app. Work only in this checkout: no pushing, no network.
This file is the product's copy of the factory skill `test-keeper`; it goes away when dim-forge is public.

## Tools
- Unit tests: `npx vitest run`. Flows: `npm run test:e2e:flows` (all) or `npm run test:e2e:flows -- NAME` (one). About 20 seconds.
- A planted break is a small edit in `src/` or `worker/src/`. Undo it with `git checkout -- src worker/src`, and check
  `git status` before the next one. Never leave one behind: the job rejects any change outside the test files.

## Each run
1. **Baseline.** All tests twice on the unchanged app. If they fail, report that in `baseline` and stop. Then `npm run proof` (up to
   45 minutes on this machine: run it in the background and choose the breaks of step 2 meanwhile, but plant none before it ends). Repair a break that no longer fits the code; strengthen a test that no longer notices its break.
2. **Choose 15 breaks before you read any test.** Ten in screens and features changed in the last 7 days
   (`git log --since='7 days ago' --stat -- src worker/src`), five elsewhere at random. Fewer than ten changed places: say so in `summary`.
   Each is the kind of mistake a real change could make (wrong unit, wrong branch, missing call), makes one spec
   statement false and leaves the rest of the app working.
3. **Plant them one at a time.** Run the unit tests and the flows for each. Write down which test failed, or that none did.
   A result that surprises you is run again before it counts.
4. **Close the gaps nobody noticed**, worst first: lost or changed user data, then core actions, then the rest. A rule a user
   can see or do gets a flow in `spec/scenarios/flows/`; a calculation gets a unit test. Plant the break again and see
   the new test fail, then undo it and see it pass. Add the case with its break to `spec/proof/` (how: `docs/testing/proof-map.md`),
   and check it with `npm run proof -- RULE`.
   Stop closing gaps when about 60 minutes are gone; list the rest in `not_closed`.
5. **Count the last 7 days' commits** that changed behaviour in `src/` or `worker/src/`, and how many of them added or
   changed a test or a scenario.

## Writing a flow
- One journey per file. The first comment names the rules it really checks.
- Read the result back from another screen or after `stopApp` and `launchApp`. A message such as "Saved" is not a result.
- The expected value must not already be on the screen before the action.
- Use the ids listed in `spec/scenarios/README.md`, and only steps that other flows use.

## Limits
- You may change only `spec/scenarios/`, `spec/proof/` and test files (`*.test.ts`, `*.test.tsx`). If a gap needs an id or a change in the app, put
  it in `not_closed`.
- Only add. Do not remove, loosen or reorder existing checks, raise timeouts or add retries.
- A break that shows that the unchanged app is already wrong goes into `bugs`. Do not write a test that accepts the bug.
- Report the numbers as they are. A low number is the point of the run.
- Everything is in English, except `summary_ru`: two plain Russian sentences for the owner, without technical words.
