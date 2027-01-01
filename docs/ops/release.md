<!-- spec: covers=.github/workflows/release.yml,CHANGELOG.md,scripts/play-release/version.sh -->
# Releasing a version

The rule for the numbers and for what comes before a release is the factory's: [lifecycle, section 7](https://github.com/pogodin/dim-forge/blob/main/factory/lifecycle.md#7-releases-and-versions). Here is how this app does it.

**To release**, open a pull request that adds one entry on top of [CHANGELOG.md](../../CHANGELOG.md) and changes nothing else:

```
## 0.2.0 (2027-02-01)

- Charts show progress for each exercise.
```

The notes are for the people who use the app. The owner approves it; its merge is the release, and nothing has to be started by hand.

```mermaid
flowchart LR
  PR["Pull request:<br/>one entry in CHANGELOG.md"] -->|"check: number follows the rule,<br/>nothing else inside"| M["Merge"]
  M --> T["Tag v0.2.0<br/>on that commit"]
  T --> S["Server for real users<br/>(way back if it does not answer)"]
  S --> A["Signed bundle<br/>for Google Play"]
  A --> N["GitHub release<br/>with the notes"]
  A -.->|"by hand"| G["Google Play"]
```

- Server and app are built from the tag, never from a newer `main`.
- The check refuses a number that does not follow the last one, a changed old entry, and, unless it is a patch, a release while a `severity:1` or `severity:2` issue is open.
- **Stopped halfway?** Re-run the failed jobs, or start `release` by hand: it finishes the version on top of CHANGELOG.md and never makes a new one. Any other merge that touches CHANGELOG.md without a new version deploys nothing.
- **Worse than before?** [server-rescue.md](server-rescue.md) for the server. People keep an installed app, so its way out is a patch.
- Google Play gets a number computed from the version (1.5.0 is 1005000). The development app shows `0.2.0-dev.<run>` and is numbered by the run.
- A release does not touch the AI key of the prod server: the Worker keeps the one it has. To replace it, its owner sets `ANTHROPIC_API_KEY` in Cloudflare, in the settings of `gym-api-prod`.
- Not built yet: a patch made from an old tag when `main` cannot go out.
