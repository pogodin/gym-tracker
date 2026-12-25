# System

What runs where, and who talks to whom. Hand-written; the marker above the picture names the code it describes ([how that is checked](README.md#rules)).

<!-- spec: covers=worker/src/index.ts,worker/src/env.ts,worker/wrangler.toml,src/platform/**,src/features/api.ts,src/features/identity.ts,capacitor.config.ts -->
```mermaid
flowchart BT
  subgraph CF["Cloudflare"]
    W["Worker gym-api<br/>POST /sync · POST /ai/layout<br/>POST /exercises/muscles<br/>DELETE /account · GET /health"]
    D1[("D1 database<br/>row, user_seq,<br/>ai_usage, ai_request,<br/>exercise_muscles,<br/>server_state")]
    KV[("KV<br/>nightly copies of D1,<br/>30 days")]
    W --- D1
    D1 -.->|"backup.yml"| KV
  end
  subgraph AN["Anthropic"]
    CL["Claude API<br/>layout assistant,<br/>muscles of unknown exercises"]
  end
  subgraph GH["GitHub"]
    IS["Issues labeled ai-request<br/>in this repository"]
  end
  subgraph FB["Firebase"]
    AU["Auth<br/>anonymous, Google, email"]
    CR["Crashlytics<br/>crash reports"]
  end
  subgraph PH["Phone: one React + Capacitor app"]
    UI["Screens ← blocks ← layout config"]
    FE["features<br/>data provider, assistant, identity"]
    DOM["Domain rules<br/>pure TypeScript"]
    DB[("Local SQLite<br/>source of truth")]
    SY["Sync engine<br/>outbox + cursor"]
    NO["Local notifications<br/>rest timer alert"]
    UI --> FE --> DB
    UI --> DOM
    SY --- DB
    UI -.-> NO
  end
  W -->|"request + block catalog;<br/>exercise names"| CL
  W -->|"unmet request, anonymous"| IS
  W -.->|"verify ID token<br/>with public keys"| AU
  SY -->|"HTTPS + ID token"| W
  FE -->|"assistant: text, screen, layout;<br/>names of unknown exercises<br/>never sets or weights"| W
  FE -->|"sign in"| AU
  FE -.->|"errors, without<br/>what the user typed"| CR
```

## Reading it

- **The phone works alone.** Every screen reads and writes local SQLite. The cloud is needed only for sync between devices, for the assistant and to learn the muscles of exercises outside the catalogue (TP-8).
- **One door to the cloud.** The app talks only to the Worker (and to Firebase to sign in). The Claude key and the GitHub token exist only in the Worker.
- **Identity.** Every install signs in anonymously, so it has a user id for the assistant's daily limit. Sync turns on after the user links Google or email; the Worker refuses `/sync` from an anonymous login.
- **Not built yet:** Apple sign-in (waits for the iOS release) and delivery of fulfilled assistant requests (`/ai/pending`).
