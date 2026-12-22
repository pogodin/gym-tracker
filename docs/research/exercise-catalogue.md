# Research: exercise catalogue, similar exercises, unknown exercises

Date: 2026-12-22. Input for [decision 0002](../decisions/0002-exercise-catalogue-and-muscles.md). The list itself is code: [`src/domain/exerciseCatalog.ts`](../../src/domain/exerciseCatalog.ts).

## Questions and short answers

| Question | Answer |
|---|---|
| How many exercises, and which? | 213: the popular strength exercises by published counts of logged sets, for every muscle group we track |
| Take an existing database? | No. Write our own, using a public-domain one as a cross-check |
| When are two exercises "similar"? | When they share a main muscle. No hand-written pairs |
| How long should a muscle rest? | Mark a muscle trained today, yesterday or two days ago. Advice, never a block |
| How do unknown exercises get muscles? | The server asks a small model once per new name, in the background, and remembers the answer for everyone |

<!-- spec: covers=src/domain/exerciseCatalog.ts -->
## 1. Which exercises

The first version had 50 exercises. The owner asked for all popular ones, so the list now follows counts of what people really log:

- [Fitbod exercise pages](https://fitbod.me/exercises): sets logged per exercise. We read the 15 muscle pages and the barbell, dumbbell and kettlebell pages. The dumbbell curl leads with 12.0 million sets.
- [StrengthLog](https://www.strengthlog.com/most-popular-exercises/), over 700,000 users: top 25 by share of all sets, overall, for men and for women. Near-identical entries are merged under one shared name (pushdown with bar and with rope).
- [JEFIT](https://www.jefit.com/exercise-tips/most-popular-jefit-exercise-for-major-muscle-groups): its lists of the most popular exercises per muscle group.

How the list was made:

1. Strength exercises with roughly 300,000 logged sets or more on Fitbod.
2. Well-known exercises below that count, or without a count there (Pendlay row, pullover, Olympic lifts, farmer's walk, Pallof press, Nordic curl, muscle-up). This step is our judgement.
3. Left out: stretches, foam rolling, warm-up drills, exercises for bands, TRX and balance trainers, two exercises done as one (curl to press), and small variations of an exercise already in the list (hand-release push-up, pause bench press).

Result by equipment: 40 barbell, 49 dumbbell, 37 machine, 25 cable, 7 kettlebell, 55 bodyweight.

**Order of suggestions.** Each exercise carries its Fitbod count in hundreds of thousands of sets, rounded; 1 is the minimum and also stands for "no count found". When several exercises fit the typed text equally well, the more popular one comes first. The number is used for nothing else.

## 2. Existing databases

| Database | Size | Licence | Verdict |
|---|---|---|---|
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db) | 897 in the current file | Public domain (Unlicense); its images are not cleared | Used to cross-check muscles |
| [wger](https://github.com/wger-project/wger) | not checked | not verified here | Not needed |

Why not import it: names are not what people type ("Barbell Bench Press - Medium Grip", "Side Lateral Raise"), and it has a single "shoulders" group. With one shoulder group, bench press, lateral raise and face pull would all look alike, although they train the front, side and rear part. We therefore use 18 groups, with shoulders split in three.

**Check.** 121 of our 213 exercises have a namesake in that database. For 113 of them our main muscles include one of its main muscles. The other 8 differ on purpose: flutter kick, mountain climber, hang clean, snatch, sumo deadlift, reverse curl, reverse hyperextension and side-lying leg raise.

Where our muscles differ from it on purpose: rows target both `lats` and `upper_back`, squats and leg presses target `quads` and `glutes`, the deadlift adds `lower_back`, and close-grip bench press counts for `chest` too. These choices make the rest hint more careful.

## 3. Similar exercises and rest

**Bench press and incline bench press do overlap.** In a [study of five bench angles](https://pmc.ncbi.nlm.nih.gov/articles/PMC7579505/) (30 trained adults), the flat press loads all three parts of the chest about equally, a 30° incline shifts work to the upper chest and front shoulder, and the triceps works the same at every angle. Same muscles, different emphasis.

**Main and helping muscles must count differently.** A [meta-regression of 67 studies](https://sportrxiv.org/index.php/server/preprint/view/460) compared counting indirect sets as 1, 0.5 and 0; counting them as half had the strongest support. So triceps after bench press is loaded, but less than after pushdowns.

**Rest.** There is no single right number:

- In [10 trained men](https://pubmed.ncbi.nlm.nih.gov/28965198/), training to failure slowed recovery by up to 24 to 48 hours compared with stopping short of failure.
- A [small bench press study](https://pubmed.ncbi.nlm.nih.gov/20625191/) suggests 48 hours for men and much less for women.
- [Training a muscle twice a week](https://pubmed.ncbi.nlm.nih.gov/27102172/) grew more muscle than once a week at the same volume, so a warning that lasts most of the week would be harmful.
- [Fitbod](https://help.fitbod.me/hc/en-us/articles/360006269014-Muscle-Recovery) counts a muscle as fully recovered after six days, but says you need not wait for that.

Our rule is a simple, cautious default, not a medical fact. For each exercise take its main muscles, and see when each was last trained with at least 2 sets marked done (warm-ups do not count):

| Last trained | It was a main muscle of that exercise | It was a helping muscle |
|---|---|---|
| today or yesterday | **Rest** | **Light** |
| 2 days ago | **Rest** | no mark |
| 3 or more days ago | no mark | no mark |

The mark always says why ("Chest: Bench Press, 2 days ago"). It never hides or blocks an exercise.

"Two days ago" is marked because the owner asked for it: after bench press, incline bench press a couple of days later should be flagged. The studies above would allow 48 hours. Someone who trains the whole body on Monday, Wednesday and Friday would see many marks, so the mark appears only when adding an exercise by hand, not on exercises that come from a template. The beta should tell whether to relax it.

## 4. Unknown exercises

Apps such as [Hevy](https://www.hevyapp.com/features/custom-exercises/) make the user pick equipment, a main muscle and helping muscles for every custom exercise. We want that filled in without asking.

First the phone checks the catalogue and its other names, ignoring case, word order and punctuation. Only a name that is still unknown goes to the server.

| Way to do the background work | For | Against |
|---|---|---|
| **Table in D1 + work after the response (`waitUntil`)** | No new services; the pending row survives a failure; the phone's next request retries it | [30 seconds](https://developers.cloudflare.com/workers/platform/limits) per run, enough for one short model call |
| Cloudflare Queues | Built-in retries; [free since February 2026](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/), 10,000 operations a day | One more service to set up; messages live 24 hours on the free plan, so a table is needed anyway |
| Ask the model while the user waits | Simplest | Slow, and fails offline |
| Scheduled job | Batches | Answers arrive late; uses one of 5 scheduled triggers |

**Cost.** Claude Haiku 5.5, already used by the assistant, costs [$0.10 per million input tokens and $0.50 per million output tokens](https://platform.claude.com/docs/en/about-claude/pricing). With an estimated 700 tokens in and 100 out (a short answer with thinking turned off), one name costs about $0.00012, so 1,000 new names cost about 12 cents. Each name is paid for once, whoever types it.

**Risks.** The name is text from a user: the model may only answer with values from our muscle list, so a hostile name can at worst get wrong muscles. Nonsense gets the answer "unclear" and no mark. Only signed-in people can add new names, with limits per person and per day.

## Not verified

- The muscles of the 92 exercises without a namesake in the public database. They follow the same rules, but nothing independent checked them.
- Fitbod's pages for quads and abs were cut off near the end, so a popular exercise low on those pages may be missing.
- Names in other languages: "Жим лёжа" gets no suggestions; its muscles come from the server.
- Model accuracy beyond the names in `scripts/muscles-eval.ts` (the catalogue and about 50 rarer names, some in other languages). The `muscles-eval` workflow shows the latest result.
- Whether people find the rest mark useful or annoying. That is a question for the beta.
