# Instructions for agents in gym-tracker

## Language
- **Everything in this repo and on GitHub is in English**: code, comments, docs, specs, commit messages, PR titles and descriptions, PR and issue comments, review output. This is a public repo; other developers must be able to join or fork it.
- Russian is only for chat with the owner and for the factory dashboard. User-facing app strings follow the app's i18n, not this rule.

## Talking to the owner
- "The owner" is the person the factory works for, never an agent that writes code ([who that is today](https://github.com/pogodin/dim-forge/blob/main/README.md)). Write the role, not a name. Only in what the app says to its users "the developer" means whoever makes the app.
- Open every message to them with one of three labels: **К сведению** (nothing needed from them), **Нужно решение** (a card, work waits; architecture with a before/after diagram), **Важно, прочитать** (rare, at most one a day; ends with 1 or 2 check questions). One message, one label. Routine progress goes to the factory digest, not to chat.
- An interface change is shown, not described: before and after screenshots side by side, plus one or two sentences naming exactly what changed. The `ui-shots` workflow takes them; a new screen or state goes into `scripts/ui-shots/screens.mjs` in the same PR (docs/testing/ui-screenshots.md). **No interface change goes in until the owner has looked at both pictures and approved it; without pictures it is not even reviewed.**
- Full rules: https://github.com/pogodin/dim-forge/blob/main/factory/attention.md

## Merging (dim-forge factory)
- Never merge your own PR and never enable auto-merge. The `ai-review` workflow reviews and merges; it lives in dim-forge, only its notes on this app are here (`.github/ai-review/reviewer-notes.md`). Policy: https://github.com/pogodin/dim-forge/blob/main/factory/review-policy.md
- Never add the `decision:approved` label. On `status:changes-requested`, fix and push to the same branch.
- What goes to the owner is decided by what a change does (`escalate.py` in dim-forge, rules: https://github.com/pogodin/dim-forge/blob/main/factory/review-policy.md): the trust core (`.github/ai-review/trust-core.txt`), a workflow that gains a secret, permission, trigger or third-party action, a weakened check, product behaviour (`spec/features/`), a data migration, a decision record. In `spec/`, adding scenarios is free; changing what the product promises, or removing or weakening a scenario, needs the `gate:spec` label (docs/testing/test-keeper.md).
- **A change of behaviour brings its test in the same PR**: a flow in `spec/scenarios/flows/` for what a user sees or does, a unit test for a calculation. Add its case, with a break the test must notice, to `spec/proof/` (docs/testing/proof-map.md) and run `npm run proof -- RULE`. Run flows with `npm run test:e2e:flows`.
- Docs follow the code: a section or diagram marked `<!-- spec: covers=... -->` must change in the same PR as the code it names, or the PR description needs a line `No spec impact: <reason>`. Check locally: `npm run spec:sync -- origin/main`. Rules: docs/architecture/diagrams/README.md.
- Say in every PR description, on its own line, `Fixes problem #N` or `Not a defect: <reason>`. CI (`defects`) fails otherwise. The issue holds four lines about where the defect came from: https://github.com/pogodin/dim-forge/blob/main/factory/problems.md
- **Every Must rule is proven on a screen**: a flow or a test of the real component, not only a calculation. `npm test` fails otherwise.
- Write honest, specific PR descriptions: the reviewer and the owner's decision card are built from them.
- Put one hidden line `<!-- ru: ... -->` at the top of the PR description: one plain Russian sentence, without jargon or file names, saying what the change gives. The factory dashboard shows it to the owner in "Сейчас делается" while the PR is open; without it the line reads "the author did not describe this change in Russian".

## Working with code
- Before the first commit read the factory's rules: https://github.com/pogodin/dim-forge/blob/main/.claude/skills/working-with-code/SKILL.md
- Changing the database or synced data: `docs/architecture/data-model.md`, section "Changing a schema".
- Learned something here that would help other products? Open an issue labelled `lesson`: https://github.com/pogodin/dim-forge/blob/main/factory/memory.md. The owner decides which lessons become factory rules.

## Where things are
See README.md.
