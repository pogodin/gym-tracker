# 0002. Exercise catalogue and muscle groups

- Status: **accepted** (2026-12-22, with pull request #48)
- Type: architecture and data
- Research: [exercise-catalogue.md](../research/exercise-catalogue.md)

## Problem

Exercises are only names. The app cannot suggest an exercise the user has not typed before, and it does not know that bench press and incline bench press train the same muscle. So it cannot warn "you trained chest two days ago" when someone puts together a free workout.

## Solution

1. **Catalogue in the app**: the popular gym exercises (213) with equipment, main and helping muscles, and other names. Works offline. *(Step 1, done.)*
2. **Similar = shares a main muscle.** Computed from the catalogue, no hand-written pairs.
3. **Unknown names go to the server**, which finds the muscles in the background, once per name for all users. *(Step 2, done. Rule TP-8.)*
4. **Rest mark in the exercise picker**: when the muscle was last trained and by what. *(Step 3, done before step 2: it needs only the catalogue. Rule TP-7.)* Only in a live workout, because a template is not for a particular day.

## Before

```mermaid
flowchart BT
  subgraph PHONE["Phone"]
    PK["Add exercise"] --> OWN[("User's own<br/>exercise names")]
  end
  subgraph CLOUD["Cloudflare"]
    W["Worker"] --> D1[("D1: synced copy")]
  end
  OWN -->|sync| W
```

## After

Green is new. Step 1 is the catalogue; the server part is step 2.

```mermaid
flowchart BT
  subgraph PHONE["Phone"]
    PK["Add exercise<br/>suggestions, rest mark"] --> OWN[("User's own<br/>exercise names")]
    PK --> CAT["Catalogue<br/>213 exercises, muscles"]
    PK --> KNOWN[("Muscles of<br/>other names")]
  end
  subgraph CLOUD["Cloudflare"]
    W["Worker"] --> D1[("D1: synced copy")]
    W --> EM[("D1: name → muscles<br/>shared, no user id")]
  end
  AI["Claude Haiku"]
  OWN -->|sync| W
  KNOWN <-->|"only names the<br/>catalogue lacks"| W
  W -->|"in the background,<br/>once per name"| AI
  classDef new fill:#dff5e1,stroke:#2a8a3a,color:#123
  class CAT,KNOWN,EM new
```

## Step 2: how an unknown name gets its muscles

```mermaid
sequenceDiagram
  participant P as Phone
  participant W as Worker
  participant D as D1
  participant M as Claude Haiku
  P->>P: "Zercher Squat": not in the catalogue
  P->>W: POST /exercises/muscles, names only
  W->>D: look up, add new names as pending
  W-->>P: known answers, the rest "pending"
  W->>M: after the response: muscles for this name?
  M-->>W: values from the fixed list, or "unclear"
  W->>D: save the answer
  P->>W: next app open or finished workout
  W-->>P: muscles, kept on the phone
```

- **Signed-out phones can only read answers that already exist.** A new name is classified only for a signed-in user: throwaway anonymous accounts would make the per-person limit meaningless.
- The phone asks when it is online, on app open and after a finished workout. Logging a workout never waits for it.
- `worker/src/muscles.ts` answers, `src/features/muscles.ts` asks. One model call covers all new names of a request. The Worker claims the pending rows first, so two requests never pay for the same name.
- A name still pending after a minute is tried again on the next request. After 3 failed tries it waits a week. Each answer keeps the model version, so wrong or unclear ones can be asked again later.
- The answer must fit a fixed schema (our 18 muscles or "unclear"); anything else counts as a failed try.
- Limits: 60 characters per name, 20 names per request, 30 new names per person per day, 500 new names per day in total, counted apart from the assistant's limits. Names over a limit stay unknown until the next day.
- The server stores the name, the answer and how many times it was asked for. It does not store who asked. Names typed by several people are candidates for the catalogue.
- The shared table is keyed by a normalised name (case, word order, punctuation and plural ignored) and also keeps the original name and the version of that rule, so the rule can change later.
- The order of trust is: the catalogue, then the server's answer.
- Later, not built: correcting the muscles by hand. The correction will be stored on the user's exercise, which already syncs, and will win over both. It comes with its own screen and column.

## What happens to existing data

Nothing is rewritten. Muscles are looked up by name when needed, so old workouts benefit at once. No migration in step 1. Step 2 adds a cache table on the phone and one table in D1.

## Trade-offs

- A new catalogue exercise needs an app release. Acceptable: the server covers the gap meanwhile.
- With 213 exercises, 5 suggestions show only part of the matches for a short text such as "press". Equally good matches are ordered by popularity, and one more word narrows them down.
- Exercise names that are not in the catalogue go to our server, and new ones to Anthropic. They carry no workout data and are stored without a user id, but a person can type anything into a name, and deleting an account cannot remove a name nobody is linked to. The privacy note must say this.
- The model can be wrong. The mark is advice and shows its reason. `npm run eval:muscles` measures the model against the catalogue and a list of rarer names; the `muscles-eval` workflow runs it whenever the prompt or the catalogue changes.
- Matching by name has limits: a user's "Press" stays unknown, and a typo is treated as a new exercise.

## Alternatives

| # | Option | Why not |
|---|---|---|
| 1 | Import a database of 800+ exercises | Names nobody types, many exercises almost nobody does, only one shoulder group |
| 1a | Only the 50 most common exercises (first version of this proposal) | The owner asked for all popular ones, so that few names need the server step |
| 2 | Keep the catalogue on the server | No suggestions without a connection, which is common in gyms |
| 3 | Ask the user for muscles, as Hevy does | Extra questions in the middle of a workout |
| 4 | Cloudflare Queues for the background work | One more service for a few names a day; easy to switch to later |
| 5 | Classify on the server from the synced copy | Signed-out users would not get even the existing answers, and sync would have to understand the rows it only stores today |
