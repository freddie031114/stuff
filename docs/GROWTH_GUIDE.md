# How your Resident grows (and how to tell)

The Resident is not told who to be. It begins with a vague temperament (a few numbers) and a bare world, and everything else it becomes comes from what happens to it.
This guide says what to look at, in plain terms.

## The five things that change

1. **Tastes.** It does not start with favourites. After a few pleasant (or unpleasant) experiences with the same thing (a food, a place, an activity) a taste
   *settles*: "likes grain", "dislikes the marsh at night". A taste needs at least four experiences and a clear lean, and does not flicker back and forth.
2. **Beliefs.** Things it holds to be true, each with a confidence and a source: *experience* (strongest), a *visitor* (weak, unverified) or a *website* (weak, names the site).
   Beliefs need evidence. It can be **wrong**, **revise** a belief ("berries are safe" → "those berries made me ill") or abandon one. Revisions are logged.
3. **Skills.** Foraging, building, crafting, farming, writing, observing, research… each rises with practice, with milestones that cite the moment that crossed them, and fades slowly if neglected.
4. **Voice.** Its journal gets longer and its words more varied. The Growth tab charts distinct words and sentence length.
5. **Self-model.** A short document in the Resident's own words (*who I am, what I value, what I like, what I'm good at, how I speak, what I want…*), saved as numbered versions
   `self/v0001.md`, `v0002.md`… A new version appears roughly monthly (or after a burst of change), changes **at most four things**, and each change must cite evidence and give a reason.

Every lasting change goes into one ledger with *before → after*, *because…*, and the specific remembered moments behind it. Nothing changes silently.

## Where to look (the website)

| Tab | What it shows |
|---|---|
| **Journal** | what it wrote: the first waking, nightly reflections, weekly summaries, things it looked up |
| **How I've changed** | the timeline of every change; filter by identity / tastes / beliefs / skills / temperament; **"Show what caused this"** opens the moments |
| **Growth** | charts: skill levels, number of things known/formed, journal vocabulary; hover for exact values; each has a table view |
| **Day one vs now** | the first self-model next to the latest, word by word, plus first and latest journal entries |
| **Settlement** | a time-lapse of the town growing, day by day |
| **Know-how** | what it has discovered how to make, and its own building designs |
| **Gallery** | what it has made, and visitors' moderated exhibits |

## Is the growth *real*? Three checks

1. **It traces.** Open any item in *How I've changed* and press *Show what caused this*. You should see specific moments ("I got ill after eating the red mushrooms"),
   not vague text. The tests (and `npm run sim`) fail if any change lacks a reason or points at an episode that does not exist.
2. **It is bounded.** No version of the self-model has more than four changes; temperament drift is at most 0.03 per revision and never more than 0.25 from where it began; episodes consolidate into summaries instead of piling up.
3. **It differs between lives.** Different world seeds and different experiences give different tastes, skills and names. Try `npm run sim -- --days 30 --seed 3` and `--seed 8` and compare the reports.

## Run the growth test yourself

```
npm run eval:growth                         # free: uses the mock mind, proves the plumbing
ANTHROPIC_API_KEY=sk-ant-... RESIDENT_PROVIDER=anthropic \
  npm run eval:growth -- --days 3 --cap 1.00 --out docs/eval-growth.md
```

It lives three game days (about 430 ticks) with a **hard US$ cap** (default 1.00), then prints a report: whether it named itself, what it learned, cost and cache use,
12 pass/fail checks, and a plain-language summary. With the mock mind you should see: it names itself, builds a shelter, a few skills and tastes appear, all checks PASS.
With a real model the *content* will be richer and different each time; the checks are the same.

For a longer look without spending anything: `npm run sim -- --days 30 --report /tmp/report.md` and open the website on that database.

## What to expect in the first week

- Days 1–3: survival: water, food, a fire, a first shelter. It has no name ("Unnamed").
- Around day 3: the **First Waking**: it chooses a name and a form, and writes its first long journal entry.
- Days 4–10: skills climb; the first tastes and beliefs settle; the first nightly dream and plan appear; its first revision usually lands around day 28 or after about 14 recorded changes.
- Day 10+: a farm, a workshop, its own building designs; named places; things it makes; questions it wants answered (the **I wonder** list), and, if you connect the web, answers with sources.

## Honesty

It is an AI and says so, to everyone, always. "Growth" here means a changing record of its experiences and the self-description built from them. It is not a claim that it feels anything.
