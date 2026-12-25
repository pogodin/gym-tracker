# Key flows

Hand-written; the marker above each section names the code it describes ([how that is checked](README.md#rules)).

<!-- spec: covers=src/sync/**,worker/src/sync.ts,src/features/identity.ts -->
## 1. A sync round

Runs on start, on resume, after a workout, every five minutes and on "Sync now", only for a linked (non-anonymous) account. Code: `src/sync/engine.ts`, `worker/src/sync.ts`. A run that fails while online is sent as a [crash report](../README.md#crash-reports), because the user is not told.

```mermaid
sequenceDiagram
  participant A as App (any screen)
  participant DB as Local SQLite
  participant S as Sync engine
  participant W as Worker /sync
  participant D as D1
  A->>DB: write row + add to sync_outbox (one transaction)
  Note over S: later, in the background
  opt first sync after an app update changed the tables
    S->>W: cursor 0, full, no changes
    W-->>S: every row, own rows too
    S->>DB: fill the new columns
  end
  S->>DB: read outbox (up to 500 rows, one entry per row;<br/>repeats until it is empty)
  S->>W: deviceId, cursor, changes + ID token
  W->>W: verify token → user id<br/>(anonymous login → 403)
  W->>D: one batch = one transaction:<br/>store changes that are newer by clock (last writer wins),<br/>refusing edits of rows deleted for good,<br/>keeping stored fields the app did not send,<br/>version snapshots are never overwritten,<br/>then read rows with seq > cursor from other devices<br/>(from every device when cursor is 0)
  W-->>S: changes, new cursor, more?
  opt more pages
    S->>W: cursor only
    W-->>S: next page
  end
  S->>DB: one transaction: apply (parents first, skip if local is newer),<br/>clear outbox, save cursor
  opt the server says its data was restored to an earlier moment
    S->>DB: queue every row again, cursor 0, start over
  end
```

Conflict rules applied on the phone when a pulled row arrives:

- A row the phone changed later than the pulled one is kept (compared by hybrid logical clock). A deletion for good always wins, except over an import that still waits to be sent.
- A set, exercise or version whose parent was deleted for good is removed too, and the server is told.
- Version snapshots (template, workout, layout) are append-only, so nothing is lost. Their numbers are display order only: after a sync each device numbers them 1..n by creation time, so every device shows the same numbers and the newest is the highest.
- Two devices created an exercise with the same name offline: the one with the smaller id survives on every device, whichever syncs first. The other is kept as a merged (soft-deleted) row, and workouts and template versions that used it are re-pointed to the survivor.
- A table this app version does not have is skipped.
- A pulled row is written with an upsert, never "delete and insert": deleting a workout row would cascade to its exercises and sets.

These rules are checked by a randomized test (`src/sync/convergence.test.ts`): 100 seeded runs of random offline edits and syncs on two devices must leave both, and a newly signed-in third device, with identical data. `src/sync/convergenceDeletes.test.ts` does the same with everything that deletes for good. `src/sync/everythingOnTwoPhones.test.ts` does it with every kind of write (`src/sync/testing/steps.ts`), a connection that loses requests and clocks that differ. Phones on different app versions are covered by `src/sync/versions.test.ts`.

<!-- spec: covers=src/features/assistant.ts,worker/src/ai.ts,worker/src/issues.ts -->
## 2. An assistant request

Code: `src/features/assistant.ts`, `worker/src/ai.ts`, `worker/src/issues.ts`.

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant W as Worker /ai/layout
  participant C as Claude
  participant G as GitHub issues
  U->>A: "remove the rest timer"
  A->>W: text, screen, layout config, catalog version (no workout data)
  W->>W: daily limit: 20 per user per local day<br/>(day from the Worker's clock + phone time zone)
  alt over the limit
    W-->>A: limit + when it is available again
  else allowed
    W->>C: block catalog + request
    C-->>W: apply(ops) or cannot(missing)
    W->>W: validate ops against block schemas and core blocks<br/>invalid → one retry, then "cannot"
    alt can be done
      W-->>A: apply: ops + summary
      A->>A: apply patch, validate again,<br/>save as a new layout version
      A-->>U: screen changes at once, undo available
    else would remove a core action
      W-->>A: cannot + explanation (no issue filed)
    else no block can do it
      W->>G: issue "AI request: ..." (anonymous id, deduplicated, max 5 per user and 20 in total per day)
      W-->>A: cannot + what was possible + request id + sent yes/no
      A-->>U: honest answer: sent to the developer,<br/>or "could not pass it on, ask again later" if filing failed
    end
  end
```

Planned, not built yet: when a later app version ships the missing block, the app asks the Worker for its pending requests, re-runs them and applies the change for that user only (AI-6).

<!-- spec: covers=src/data/repos/workouts.ts,src/data/repos/history.ts -->
## 3. Life of a workout

Code: `src/data/repos/workouts.ts`, `src/data/repos/history.ts`.

```mermaid
stateDiagram-v2
  [*] --> Active: start (from a template or empty)
  Active --> Active: log sets · opening the app resumes it, never a second one
  Active --> Finished: Finish
  Active --> Finished: no activity for 20 minutes (auto-finish)
  Active --> Trash: Cancel (confirmed)
  Finished --> Finished: edit → the previous version is kept
  Finished --> Trash: delete
  Trash --> Finished: restore (a cancelled workout comes back as finished)
  Trash --> [*]: delete forever, or after 30 days
```

Finished workouts appear in the journal and in progress charts. Workouts in the trash appear in neither.
