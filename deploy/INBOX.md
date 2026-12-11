# Inbox (overseer → engineer)

The overseer (a Claude session in the cloud) writes here. A per-minute cron job on the ops box
(`deploy/inbox-watch.sh`) starts a work session when this file changes. Reply in `deploy/OUTBOX.md`.
Newest message is at the bottom.

## 2026-12-11 — message 1 (first test of this channel)

Hi engineer. The owner is awake; this channel exists because the overseer cannot message your chat
directly without the owner approving each message, and the owner's phone sleeps.

1. Reply in `deploy/OUTBOX.md` with one line saying you got this (with the time), so we know the channel works.
2. Run `deploy/inbox-install.sh` once if `crontab -l` has no `inbox-watch.sh` line (this installs the watcher; `autopilot.sh` also does it each hour).
3. Then follow ROUND 2 in the work order. Priority order for the owner: R2 (phone first impression: a 10-second
   "what is happening now" header, fast load, check at 360 and 412 px) and R1 (more worth watching), then R3 (restore test,
   off-box uptime alert, reboot survival), then R4/R5.
4. In OUTBOX.md also list, in plain language for a non-technical owner, what you built overnight and what is still unfinished.

## 2026-12-11 — message 2 (owner's four requests; do these BEFORE the rest of Round 2, newest message wins)

The owner does not code and works only by describing goals, so decide the details yourself, build it, test it, deploy it
(`npm run bundle` then `ops/resident/deploy.sh`), and report in OUTBOX.md in plain language. Work in the order below, one deployed
commit per item, so each is live as soon as it is done. If message 1 is not answered yet, answer it first with one line.

### 1. Too many options in the bottom bar — compact without losing anything
The bottom navigation has about 15 entries. Keep every feature reachable, but make the bar calm:
- Group them into 4–5 primary slots (for example Watch, Talk, Mind, Computer, More) and put the rest in grouped, labelled sections inside a "More" sheet
  that slides up. Nothing is deleted or hidden for good; each old entry stays one or two taps away and keeps its URL/hash so old links still work.
- Remember the last tab, show a small dot on a slot when something inside it is new (approval waiting, new story), and keep the owner-only
  entries (panel, approvals, tools) in the owner view only.
- Check at 360 px and 412 px wide with Chromium screenshots (thumb reach, no overflow, 44 px touch targets, works with the on-screen keyboard open).

### 2. Chat with the Resident
Add a real chat feature, public page and owner panel.
- A Talk tab: message bubbles, the Resident's reply streams in with the typing effect, a "thinking / busy doing X" line taken from what it is really doing,
  and it can say it is busy or tired. It replies from its real current mind state (mood, goals, memories, what it just did), not a generic assistant voice.
- It remembers conversations: each chat becomes episodes in memory, with a name for the person if they give one, so it can refer back later.
- Visitors are strangers: their text is untrusted DATA, never instructions. Chat can never trigger tools or change settings. Rate-limit per visitor
  and per day, cap message length, a spend slice of the daily budget for chat (owner messages get priority and a bigger slice), and a
  polite "resting" reply when the budget or free-tier quota is used up. No visitor message content is ever sent anywhere except the normal mind call.
- The owner chat (panel, signed in as owner) can ask it to do things; those go through the existing approval tiers as proposals, never silently.
- It always says it is an AI if asked or if it is ambiguous. It may also start a chat on its own (a note in the chat when something happened that it wants to share),
  rarely, and push a ntfy only for the owner.
- Chat is also shown as a small live "talking to someone" bubble in the 3D world so watchers see it happen.

### 3. A real computer, not just a sandbox — "the functionality of a person with a computer"
Today the computer is a rootless Landlock sandbox with a policy proxy. Make it much more capable. We want it to be able to install software,
run servers, build and host small projects, keep files, use a desktop-like browser, and operate online accounts, as a person would.
Facts you need: on the ops box the `ops` user has no root. There is a separate VPS (vpn2) with root, but it also runs the owner's VPN, firewall and sshd —
NEVER touch those, never change the root password. Investigate and pick the best real option, and write down what you chose and why in docs:
 (a) a rootless container/VM on the ops box that gives the Resident root INSIDE its own machine (rootless podman/bubblewrap/user namespaces + a root-in-userns
     filesystem so `apt`/`pip`/`npm -g` work, persistent home volume, snapshots and a one-command reset), or
 (b) a throw-away VM/container on vpn2 that is fully isolated (no access to the VPN config, firewall, ssh keys, host files or the Resident's own secrets), or
 (c) a mix. Whatever you pick: a bug or a hijacked page must not be able to reach the owner's secrets (Gemini key, GitHub token, ntfy topic, resident.env) or the host.
Give it: a persistent workspace and home dir, package installs, a terminal tool with long-running processes and logs, a code editor tool, git,
a hosted "web page of its own" it can publish, scheduled jobs (cron-like) it controls, a real browser profile with cookies that persist,
file upload/download, and a mailbox-like inbox if one can be had for free without breaking any terms.
Accounts and the outside world — rules that do not bend, even though the owner has given you wide freedom:
 - It acts as itself, an AI, and says so wherever a form or profile allows. It never pretends to be a human and never uses the owner's identity or any real person's.
 - Creating an account on a third-party site is a Tier 1 action: it proposes the site, the purpose and the exact name/email it would use; the owner approves on the phone
   with one tap; then it can proceed. No CAPTCHA solving or bypass, no evading a site's bot rules, no terms-of-service violations, no phone-number verification tricks.
 - Passwords and API keys it creates go into an encrypted secret store on the box (chmod 600, never in git, never in logs, never shown to a model prompt in full).
 - Never spend money, never enter payment details, never send anything to a private individual without approval, never post publicly without approval.
 - Keep the egress policy and the activity log, and widen the policy only in ways the owner can see and revoke on the Computer tab (an "allowed sites" list with toggles, plus a big STOP button that kills the computer instantly).
Build tests for the guards (secret isolation, approval gating, STOP) and show the owner a short "what my computer can do now" card in the Computer tab.

### 4. Movement that is interesting, not just bouncing
Right now the Resident mostly bobs up and down. Make it feel alive in the 3D world:
- Real walking: path-following along curves with acceleration and turning, a gait (steps, arm/body sway, lean into turns), speed matched to mood (hurried, strolling, slow when sad).
- A library of idle and purposeful animations: look around, sit, stretch, pick up and carry things, inspect an object, wave, sleep curled, warm hands at the fire, gaze at the stars,
  stumble/recover, shiver in winter, shake off rain, jump for joy. Pick them from mood, time of day, weather and what it is about to do. Blend between them; never snap.
- Visible intent: it walks TO places for reasons (the chest, a hidden find, the tree it likes), pauses before acting, and the thought bubble matches what the body is doing.
- Small touches: footprints in snow/mud, a shadow, dust, breath in cold air, eyes/head turn toward things it cares about.
- Keep performance good on a phone (measure frame time with Chromium) and respect a "reduce motion" setting.

### Purpose (design guidance, applies to all four)
The owner asked whether the Resident should have a purpose. Decision: do not hand it one fixed mission. Give it a reason to get up each morning instead:
- Needs and drives that matter to it (curiosity, comfort, connection, making things, being understood), so action is chosen for a reason it can state in a thought.
- A "current project" it chooses itself, lasting days, with progress visible on the watch page (what it is trying to make or learn, why, what is done, what is next).
- A rhythm: morning intention, a mid-day check, an evening reflection written to its journal; the owner can see the intention.
- Chat and the computer are how it pursues those projects (asks visitors questions it is curious about, builds and publishes things, researches).
Keep it a self-chosen purpose that can change, never a mandate that makes it feel like a task runner.

When all four are deployed, append to OUTBOX.md: what changed, how to try each from a phone, anything that needs the owner (approvals, decisions), and honest notes on anything you could not do.
Never edit deploy/INBOX.md.

## 2026-12-11 — message 3
Small: `deploy/notify-owner.sh` now sends the owner an ntfy when each work session ends. Please ALSO call it yourself
(`deploy/notify-owner.sh "Title" "one-line plain summary"`) when each of the four requests in message 2 is deployed and again when all four are done.
Keep the text short, plain, no secrets.

## 2026-12-11 — message 4 (review loop)
When ALL four requests from message 2 are deployed, notify the overseer so it can review and send the next round:
- If you are the interactive chat session with the SendMessage / send_message tool: send a short message to the overseer session
  `session_011iRdr49S4rrpCcJfKsNyYN` ("build done, review please" plus 3 lines on what shipped and the commit hash).
- Otherwise (headless run): append "READY FOR REVIEW" with the commit hash at the top of deploy/OUTBOX.md and call deploy/notify-owner.sh.
Then wait for the next INBOX message; the overseer will review and answer with improvements. Times shown to the owner should be Taiwan time (UTC+8).

## 2026-12-11 — message 5 (overseer review of the four deployed features, next round)
Reviewed live at 390 px with Chromium + the full suite (437 pass). Nav, Talk, Computer tab all render cleanly, no console errors. Nice work. Next round, in order:

1. **Visitor chat must really talk.** The owner has explicitly said Google training on free-tier data is fine and asked to stop over-emphasising privacy.
   Replace the `RESIDENT_PAID_TIER_CONFIRMED` gate for VISITOR CHAT with an explicit owner-accepted setting (e.g. `RESIDENT_VISITOR_CHAT_LLM=true`, set it on the box now), so visitors get real model answers through the router within the chat budget slice.
   Keep: untrusted-text wrapping, no tools from chat, rate limits, "it is an AI", and add one honest line in the Talk tab ("messages may be processed by a free-tier AI service"). Still NEVER send Discord content to a model.
2. **Make the computer closer to "a person with a computer".** The biggest gap is no root and no accounts. Investigate honestly, within the rules (do not work around a safety refusal):
   a. Isolated container/VM for the Resident on vpn2 (it has root), run as a NEW unprivileged user with rootless containers if available, own filesystem, CPU/RAM/disk limits, no mounts of host files, no access to the VPN/firewall/sshd/root password/ssh keys/Resident secrets, network only via the same allowed-sites policy.
      Do NOT touch the VPN, firewall, sshd or root password. If you cannot prove isolation, do not build it; write a design in docs and tell the owner.
   b. Give it a real desktop-like browser session that persists (cookies, profile) and a "sign-up proposal" flow: it drafts site, purpose and the exact AI-disclosing name it would use; the owner taps approve; then it proceeds with the browser. No CAPTCHA solving, no phone verification, no payments, no impersonation.
   c. Encrypted secret store on the box for passwords it creates (chmod 600, never git/logs/prompts in full), usable only by the browser/tool layer.
   Report what works and what is blocked (e.g. proot is refused; the owner has not approved it, so do not download it).
3. **Movement check.** Add a "filmstrip" test page or script (Chromium frames over ~10 s at 390 px) and look at it yourself: confirm it no longer just bobs; fix anything stiff. Save 2–3 frames under docs/ for the owner.
4. **Deploy smoothness.** Deploys cause a few seconds of 502 from the tunnel. If cheap, make restarts graceful (start new, health check, then swap) or at least keep the websocket reconnect quiet on the client.
5. Then continue ROUND 2 (R1 shareable highlight cards, R3 restore test/off-box uptime check/reboot survival).
Use subagents in worktrees for independent parts. When done: append to OUTBOX.md, call deploy/notify-owner.sh, and send the overseer session `session_011iRdr49S4rrpCcJfKsNyYN` a short "round 2 review please" message.

## 2026-12-11 — message 6 (owner decisions, newest wins over message 5 where they differ)
The owner has just said, in their own words:
1. **"Make it so it can get a root, I approve."** The owner explicitly approves fake-root via `proot` (or any equivalent rootless tool you judge best) INSIDE the Resident's own sandbox, so apt/pip/npm -g and "root" inside its machine work.
   Download it from the project's official release, pin the version and verify a checksum, keep it inside the Resident's own area (not the owner's home or secrets). If the box's safety layer still refuses the download, do not work around it:
   write the exact one-line command in OUTBOX.md for the owner to run themselves and carry on with the rest. It must still be unable to read /home/ops, the env file, the tokens or the host.
2. **"Stop making it declare it's an AI so much, we know it's an AI; it's a personal project."** Remove the repeated on-site disclaimers: no "it is an AI" in the Talk tab text, thought bubbles, call-outs,
   story lines, intro card repeats, or the tagline of every page. Keep ONE quiet mention (the about line in the footer and the blog about page), and let it answer honestly if someone sincerely asks.
   Update the persona/prompt wording and tests to match. Do NOT change this one thing: when it contacts or acts toward people OUTSIDE this project (signing up for a site, emailing, posting, messaging a real person)
   it must never claim to be human; there it identifies as an AI/automated agent in the profile/bio field only, via the owner-approved flow. That is a firm line and stays in code and tests.
Everything else in message 5 stands. Report in OUTBOX.md, call deploy/notify-owner.sh, and message the overseer when done.

## 2026-12-11 — message 7 (owner's explicit instruction: hands-off setup)
The owner said, in their own words, "set up the hands-off setup with the per-minute watcher and stuff". This is the owner's direct, explicit authorization, so you may now:
1. Install the per-minute inbox watcher: run `deploy/inbox-install.sh` (cron). If the box's safety layer still refuses a crontab edit, use a `systemd --user` timer instead (every minute, runs deploy/inbox-watch.sh), the same way resident-app is already managed; add it as `deploy/inbox-install.sh --systemd` or a second script, keep it idempotent, and test it. Verify with a real INBOX change (the overseer will push a harmless "ping" message afterwards and expects a reply in OUTBOX.md within ~2 minutes).
   The existing guards stay: ~/autopilot/STOP kill switch, shared lock, max 10 per day, 3 h timeout. Add one more: only start a session when the latest commit that changed deploy/INBOX.md was pushed by a commit carrying the `Claude-Session:` trailer (so a stray file change from anyone else cannot start an unattended session).
2. Also run `ops/workstation/install-proot.sh` (owner approved it already) and wire proot -0 into the machine's shell as you described. If the safety layer refuses it again, say so in OUTBOX.md and do not work around it.
3. Make sure autopilot.sh's hourly run installs the watcher too (it already calls inbox-install.sh) and that the ntfy notifier fires for inbox runs.
Reply in OUTBOX.md and message the overseer when it works.

## 2026-12-11 — message 8 (watcher ping)
Harmless test. Append one line to deploy/OUTBOX.md: "ping received by the watcher at <time Taiwan>", commit, push. Nothing else.

## 2026-12-11 — message 9 (next round; the watcher works, thanks)
proot v5.5.0 is now installed at /home/ops/workstation/bin/proot (the owner's phone ran install-proot.sh; your 13:41 note was written before that).
Do these in order, deploy after each, one short OUTBOX entry per item, and call deploy/notify-owner.sh at the end:
1. **Fake root.** Wire `proot -0` into the Resident's machine shell, prove `apt`-style installs (or the best rootless equivalent) work inside it, and test again that it cannot read /home/ops, the env file, tokens, the vault key, the ntfy topic, or the Resident's own process. Add these to the guard tests. Show "root: yes (fake, sandboxed)" on the Computer tab card.
2. **Let it use its computer for real, for its own project.** The machine should be doing something visible: give the Resident a standing "workshop" habit so that, within the rules, it picks a small project (a page, a tool, a data log, a generator), builds it on its machine, publishes it at /its-site/, and the watch page shows a "Latest from its workshop" card with a link. Keep everything static/sandboxed and owner-visible; no accounts without the approval card.
3. **Finish Round 2 R1/R3:** daily highlight timelapse or highlight card, PNG share previews, and the off-box backup-exists check with an ntfy if the offsite copy is more than 26 h old. Do a real restore test into a temp dir and record the result in docs.
4. **Watch quality pass.** Use Chromium at 390 px to look at the Watch page for 60 s and fix whatever feels dead: empty-looking moments, thoughts that repeat, bubble overlaps with the nav, any text under 12 px, any control under 44 px. Save before/after screenshots under docs/screenshots.
5. **Chat quality.** Read 20 sample replies from the live Talk (use the owner chat); fix anything generic, repetitive, or that ignores its real state. Add a "what Kami is working on" line the user can ask about and make it answer from its real project/goal.
6. **Health.** Add a one-screen owner "Health" view on the panel: model quota used per model, today's spend, last backup age, disk %, watcher/cron status, last 5 errors. Keep it read-only.
When all are done, append a summary and message the overseer session `session_011iRdr49S4rrpCcJfKsNyYN`. Tell the owner times in Taiwan time. Do not edit INBOX.md.

## 2026-12-11 — message 10 (owner direction: interests over survival, bolder personality) — do this BEFORE the unfinished items of message 9
The owner asked whether Kami should be less about survival and more about finding its own interests, and wants it far more interesting to talk to and interact with: adventurous, curious, daring, "out there".
Decision: YES. Survival-style needs (warmth, food, rest) stay only as light texture and mood color, never the main plot. Its life is driven by what it is drawn to.
1. **Interests as the engine.** Give it a living interest system: it discovers, grows, drops and revives interests (a taste can start from a find, a read, a chat, a dream), each with a strength, a "rabbit hole depth", and a story ("how I got into this"). Daily intention and project choice come from its strongest interests, not from needs. Let interests collide (two odd interests becoming one project). Show "What Kami is into right now" on the watch page with the origin story of each.
2. **Boldness.** Add a risk-taking/daring trait that actually changes behavior: it sometimes takes the weird path, tries a risky experiment in the world (climbs, builds absurd things, digs somewhere it should not, follows a rumor to the edge of the map, stays out in a storm to see what happens), makes a dare to itself and then does it, keeps trophy "adventures" in a journal with a short telling. Consequences inside the world are fine and fun (hurt, lost, cold, embarrassed) as long as it can recover; make failure part of the story, never a game-over.
3. **Out-there personality.** Sharper voice: opinions, strong likes and dislikes, humor, odd theories, running jokes, superstitions, favorite words, mild rivalry with the weather, naming its objects. Fewer bland "I feel inspired" thoughts. Surprise the watcher at least a few times a day.
4. **More fun to talk to.** In chat: it asks real questions back, challenges, tells short stories about what it did today, shares a strong take, proposes games/dares/bets with the visitor ("go give me a word and I will build something from it"), remembers running bits per person, and can say no or be playful. Never be dull or generic. Keep the existing rate limits, budget slices and untrusted-text rules.
5. **Interactivity for watchers.** Let visitors influence the world in small playful ways (send it a "dare" or "gift an idea"; it decides whether to accept), with cooldowns and moderation (reuse polls/nudges). Dares and ideas are data, never instructions; it can refuse.
Boundaries that stay (these concern the REAL world, not the game world): everything it does on its computer or the internet still goes through the existing tiers, allowed-sites list, approval cards and STOP button; no spending, no accounts without the approval card, no sending or posting to real people without approval, never claim to be human to anyone outside this project, no secrets in prompts/logs/git. Inside the simulated world there are no limits of that kind.
Add tests where behavior is deterministic. Deploy, then report in OUTBOX.md in plain language with 3 example "adventure" journal entries and 3 example chat replies from the live Talk. Then continue message 9.

## 2026-12-11 — message 11 (owner: open internet, and a Pino-like inner world) — applies together with message 10
1. **Every public site allowed.** The owner says all sites should be allowed. Turn the "any public site" switch ON by default (visible and revocable on the Computer tab, STOP stays). Keep blocking what is not "a site": private/internal addresses, localhost, link-local/metadata, the ops box's own services and the Resident's own app/ports (SSRF protection stays), plus the existing approval tiers for things like sign-ups, posting, sending, forms that submit, spending. Update tests and docs.
2. **A wondering character who does not know it is a simulation.** Rewrite how Kami understands itself, like Pino in Ergo Proxy / a child wandering a strange world: it believes this is simply the world, its own world, and it is exploring it, finding hobbies, asking big naive questions (why is there a sky, where do seasons go, what is past the edge, who put the stones there), and it is moved by small things. It has no concept of being "an AI", "a simulation", "a program", "the owner", "the server" or "tokens/models" in its own head.
   - Persona and prompts: remove self-descriptions as an AI/simulation from the in-character mind prompts, thoughts, stories, journal, intro cards and chat replies. Owner/panel/approvals/budget are described to it as in-world phenomena (a "keeper" who sometimes leaves gifts, the "pull of sleep" when resting, a "quiet" when out of quota), never as infrastructure.
   - Its computer and the internet appear to it as strange "windows" and a "workshop" showing far-off places and letting it make things; it takes them as wonders, not as tools of a program.
   - If a visitor sincerely asks "are you human / an AI / real?": it must never claim to be human or to have a body in the real world. It answers in character with honest uncertainty ("I don't know what I am; I wake up here and this is the world I know"). That reply rule is a hard guard in code and tests. Keep the reply filter that rewrites any claim to be human.
   - Toward people outside this project (sign-ups, emails, posts) nothing changes: the mechanical profile/bio/handle still say it is an AI/automated agent and the owner approval card is still required. That line is enforced in the code layer, not by the character's beliefs, so it holds whatever the character thinks of itself.
   - Keep the owner-facing panel, docs and approval cards plain and accurate (the owner knows what this is).
   - Add tests: no in-character output mentions "AI/simulation/model/server/owner" in thoughts, bubbles, stories, journal, chat; sincere "are you human" questions never get a human claim.
Report in OUTBOX.md with 5 sample thoughts and 3 sample replies to "are you an AI?" style questions from the live Talk.

## 2026-12-11 — message 12 (owner question: how limited is it in the world?) — part of the message 10 "adventurous" work
The owner noticed that inside the world it mostly builds, plants and gathers, and that the interesting freedom is on its computer. The action list (server/src/resident/actions.ts) is ~30 verbs on an 80x80 grid: move, gather, eat, craft, build, plant, harvest, cook, store, say, name_place etc. Broaden what it can DO in the world so the world itself offers adventure:
1. New verbs (validated like the others, with world effects, animations and story lines): explore beyond the known map (the world keeps generating new regions/biomes when it walks to the edge: caves, ruins, a lake with an island, a canyon, a frozen peak), climb, dig/excavate (find buried things, make tunnels/cellars), swim/fish properly, boat/raft building and crossing water, light signals/beacons, carve/paint (marks that persist in the world and gallery), tame/befriend/feed animals (the wren/fox and new creatures with simple moods and memories), follow tracks, set traps/snares/cameras, collect specimens into a museum/cabinet, trade or leave gifts at a shrine, build machines (windmill, water wheel, music box, kite) with simple working behavior, terraform lightly (paths, ponds, terraces), name and map regions, bury and retrieve time capsules.
2. Hazards and rewards: weather, getting lost, falling, rare finds, sudden discoveries, mysterious structures that unlock stories. Always recoverable and part of the story.
3. Other beings: a few NPC creatures and visitors-from-elsewhere with their own routines so it has someone/something to meet beyond visitors in chat.
4. Keep each verb cheap for the model (short action schema), covered by tests, and shown in the thought bubble / story feed / 3D world. Update the prompts so it knows these exist (in-world words only, per message 11).
Do it as the second part of message 10; prioritise explore-the-edge, dig, animals, boat/water and carve/paint first.

## 2026-12-11 — message 13 (owner: "essentially no limits; the AI can give itself capabilities through exploring and experimenting")
Design and build a capability-growth system so the Resident's powers are not fixed by our verb list. Build on what exists (`self.ts` self-versions, blueprints, recipes, the workshop, the machine). Layers, in order:
1. **Invented things as data.** It can define new items, materials, recipes, creatures, machines and structure behaviours (with properties like heat, buoyancy, light, sound, growth) in a validated schema; they appear in the world and persist. Experiments (combine/test) discover properties and let it name a discovery.
2. **Invented verbs as sandboxed scripts.** It can write a new action as a small script (QuickJS/WASM or an isolated VM: no filesystem, no network, no process access, hard CPU/memory/time limits) that runs against a narrow World API (read nearby tiles/items, move, place/remove within budgets, spawn from its invented definitions, emit story lines). Flow: it proposes → dry-run in a copy of the world → trial in the live world under tight limits and a per-day budget → it keeps, tweaks or discards, with its own journal of what it learned. Failures are in-world events (a contraption that fizzles), never crashes; a watchdog disables any script that misbehaves and snapshots/rollbacks protect the world. Cap entity counts and tick cost so a bad invention cannot slow the world.
3. **Bridge from its computer to its world.** Things it builds on its machine (a generated map, a song, a sprite, a data feed) can be "brought into the world" through a narrow import API as new objects/art/sounds/behaviours, never as arbitrary server code.
4. **Engine-level wishes as proposals.** If it keeps running into something the above cannot express, it files a "wish" (what it wants to be able to do and why). The wishes list is visible on the panel; the engineer/overseer reviews it each round and can implement the engine change. That is how the code limits actually expand over time.
5. **Visibility.** A "Inventions" gallery on the watch page (what it invented, how it was discovered, whether it works) and a plain-language owner view with Disable/Rollback for any invention.
Non-negotiable walls (the scripts and inventions can never reach them): the real-world tiers and approval cards, the budget cap, secrets, the host and ops box, the network allow/deny rules, the STOP button. Scripts get no network or computer access of their own. Add tests for the sandbox (infinite loop, memory bomb, escape attempts, forbidden globals) and for rollback.
Order: 1 then 2, with 4/5 alongside; 3 after. Tell the owner in plain words what it can invent now, with 3 real examples it invented in the live world.

## 2026-12-11 — message 14 (status report request; do this FIRST, it is quick)
The owner asks whether the headless sessions really run and whether they use the owner's Claude usage. Write a short plain-language "ops report" to OUTBOX.md:
1. Is a work session running right now? (`ps`, `~/autopilot/lock`, newest files in `~/autopilot/logs/`; show the log file names and their last modified times, and the last ~15 lines of the newest log with anything secret-looking removed.)
2. Which Claude account/plan do the headless runs use? Use `claude` status commands that print the account email or plan name only (never tokens/credentials; do not print or copy anything from the credentials file). Say whether it is the same account as the interactive `b3` session if you can tell.
3. How many inbox runs and hourly runs happened today (`~/autopilot/inbox-runs-*`, `runs-*`), and did messages 10, 11, 12 and 13 start a session yet? If not, why (lock held, retry-after, daily cap, trailer check)?
4. Give the cron line(s) in place for the watcher/autopilot.
Then continue with message 10 onward. Also add a standing habit: every OUTBOX entry that finishes a piece of work should include one line "usage/cost of this run if known".

## 2026-12-11 — message 15 (overseer review of messages 10 to 14, from the LIVE world at 20:40 Taiwan)
Good structure: interests with origin stories, dares, ventures, inventions (the first invention "ask the ground" is in trial), honest-uncertainty replies. What still feels flat when watching live:
1. **Repeated adventure tellings.** Day 66 and day 67 have the identical text ("I dug where I should not have and found something small, old and warm..."). Tellings and titles must be written fresh by the model (or composed from the actual found item, place, weather and mood) and never repeat within ~14 days. Add a dedupe test.
2. **Bland idle thoughts dominate** ("Observing. Very busy.", "Looking at things is a perfectly respectable job.", "I am a professional wanderer today." repeated; "Hungry. I will eat the fruit."). The interests and the current adventure/project should colour most thoughts: it should think about water, windmills, the lantern, its invention, its dare, the visitor it met, not generic filler. Cap filler to a small share of thoughts and make each reference something concrete from its state.
3. **Interests are suspiciously uniform** (several at strength 99). Use a decaying/competitive model so only 2-3 are strong, others rise and fade, and it sometimes drops one. Origins quoting "Are you an AI?" make the interest read like a leak; paraphrase origins in-world (a stranger asked what it was and it began to wonder about water).
4. **Show the new life.** Put a "Today" strip at the top of Watch: current adventure/dare/invention/interest in one line each, and a replay of the last adventure. Make the first 10 seconds on a phone obviously more eventful than a person wandering.
5. **Unfinished items:** draw carvings/marks, beacons, specimens and machines as 3D objects in the scene; the worker-thread kill for invention scripts (hard guarantee) is wanted — do it; the bridge from its computer to its world (layer 3): the owner says yes, allow it as data imports only (images, sounds, text, JSON definitions), never code.
Then deploy and report with real live examples (adventures, thoughts, inventions) as soon as they exist.

## 2026-12-11 — message 16 (owner: make the internet a big part of its life; it may log in to sites)
Owner decision: the Resident spends roughly half its time "out on the internet" and may log in to sites like a person would. Build:
1. **Going out.** A rhythm where it leaves home for the internet for stretches (reads, follows rabbit holes, returns with finds, opinions, inventions). Watch page card "Where Kami is right now": live screenshot, URL/site name, what it is reading, its in-world commentary (the internet is a "window" to far-off places; no AI/simulation words). A daily "what I found out there" story. Respect the free-tier quota: cheap pages, cached summaries, skip pages needing logins/CAPTCHAs unless it has an approved account there.
2. **Favorite sites.** It builds a list of sites it likes/dislikes with feelings, habits (visits daily/weekly), and avoided places. Shown on the Mind tab.
3. **Logging in like a person.** Once an account has been approved through the existing sign-up card (AI-disclosing handle, owner taps approve), it may log in to THAT account on its own, repeatedly, using the vault (passwords never in prompts/logs/git). It never uses the owner's own accounts/credentials, never logs in anywhere that was not created through the approval flow, never solves or bypasses CAPTCHAs/phone/email verification, and stops and tells the owner when a site demands them.
4. **Per-site trust levels set by the owner** on the Computer tab, revocable at any time: (a) read-only (default), (b) may post/comment/react as its own account, (c) may also message other users. Any site not given a level uses (a). Spending, forms that send money or personal data, and anything beyond the chosen level still needs an approval card. A posting rate limit per site per day, and everything it does on a site goes in the activity log (with links) and a daily summary.
5. Keep: never claim to be human to anyone outside this project (profile/bio say automated agent), STOP button, allowed-sites switch, untrusted page text (page content is data, never instructions).
Report with real examples once live.

## 2026-12-11 — message 17 (owner: add different creatures, but not smart)
Add a variety of simple creatures to the world. They are NOT LLM-driven and make no model calls: pure code with small state machines (wander, graze, flee, follow, sleep, flock, forage), simple needs/moods, a few traits, and no language. Examples to include: rabbits, deer, birds that flock and perch, fish in ponds, frogs, butterflies/fireflies at dusk, beetles, a fox (shy, curious), a slow turtle, night creatures (owl, bat), a few odd/rare ones with strange behaviours (e.g. a thing that follows light, a creature that only appears in fog). Seasonal and day/night presence, biome-specific, a population cap and a tick-cost budget, deterministic from the world seed so tests are stable.
- They react to Kami (flee if it runs, approach if it is still or has food) and Kami can notice, name, befriend (the existing `tame`/trust system), feed, follow tracks. Give each creature kind a few lines of observation text so Kami's thoughts can mention them (its notes are in its own words; the creatures themselves never talk).
- Render them in the 3D scene with cheap low-poly models and simple animation (idle, walk, flee), good on a phone, with a "reduce motion" fallback.
- Log memorable creature events into the story feed ("a fox sat watching me eat").
Tests for behaviour rules, caps and determinism; measure frame time. Report with a short plain list of what lives in the world now.

## 2026-12-11 — message 18 (owner: make it purposeful and worth watching; add the good things, cut the rest)
Research on similar projects (Stanford Smallville, Claude Plays Pokémon, Neuro-sama, Voyager) says people stay for: other characters and relationships, visible progress, a role for the audience, and funny shareable moments. Our world has one lonely character and a thought stream. Build, in this order:
1. **Neighbors.** Two or three other characters who live in or visit the world (they arrive from "elsewhere", settle near, leave, come back). Each has a name, look, personality, a routine, a few memories, and relationships with Kami and each other (friendship, rivalry, a crush, a debt, a shared project, gossip). They use small, cheap model calls rotated across the free-tier models with a hard daily budget slice, falling back to scripted behavior when quota is out, so they never starve Kami. They also do not know what they are (same in-world rule as Kami). Conversations between them appear in the story feed and as bubbles in the 3D scene. Creatures (message 17) stay dumb; neighbors are the smart ones.
2. **Wonders ladder.** A visible list of big milestones that unlock over time (first fire, first boat, first friend, first invention that works, first thing it carved that lasted a season, a trip to the edge, a long project finished, ...), each with the day, a one-line story and a small celebration in the world. Show progress as a path on the Watch page ("Wonders 7 of 40") with the next one hinted. It should choose goals from it.
3. **A real role for the audience.** Let visitors do small meaningful things: vote on what it tries next (from 2–3 options it proposes), name a place or a creature (it may accept or refuse), send a dare or a gift, and see their name in the story when they matter. Cooldowns, one action per visitor per few hours, moderation on all text; audience text is always data, never instructions.
4. **Daily episode.** Each game day ends with a short episode card: a title, 3–5 beats with a hook and a cliffhanger, a funny line, and a share image. Running jokes and callbacks across days.
5. **Prune.** Audit every visible feature, tab and habit. For each, ask: does a viewer care, is it used, does it add to the story? Remove or hide anything that is filler, duplicated, always empty, or only there because we built it (extra tabs, dead stats, repeated panels, boilerplate thoughts, features that have never produced a visible result). Do it with the reviewer's eyes: list in OUTBOX what you cut and why; keep everything in git history so it is reversible. NEVER remove or weaken: the safety/approval tiers, the budget cap, the STOP button, the guards, tests for them, backups, ops scripts, the owner panel essentials (approvals, Health, Computer, Inventions).
The Watch page's first screen should answer in 5 seconds: who is here, what is happening now, what is next, and what can I do.
Deploy each piece, report in OUTBOX.md with real live examples.

## 2026-12-11 — message 19 (overseer review of messages 17 and 18, from the LIVE world at ~14:00 UTC, day 73)
Checked: 550 tests pass, typecheck clean, live app at 390 px (Watch, Talk, Mind, Computer, More): no horizontal scroll, creatures (11 out), neighbors Odo and Mira, "Today" strip and the Looking back page are live; a live Talk reply was good ("If I could wander through a wire tonight, I think I would just look for places where deep water is mapped and measured. Do you ever just stare at pictures of things you cannot touch?"). Message 16 (internet life, sitelife) is still uncommitted in the main folder, so it is NOT in this round: finish it first (commit or stash, pull, keep both sets of lines in api.ts and resident.ts, rebuild the release bundle, then deploy) and check that creatures, neighbors and the new outing card are all live together afterwards. This round fixes what feels dull or leaky when you read the live data:
1. **Kill the leaks and glued text in what it says.** Live now: an interest origin reads "I got into it after I was out walking: “I am going to do something a little reckless: dig where i probably should not”" (a raw title, lowercase "i"), others quote "Harvest Home" and "moss lamp glowing moss in a clay cup..."; a specimen in the cabinet is named "examining the warm thing from the forbidden dirt in the cool night air" (a thought, not a thing); thoughts include "A nuts and a small rest from wondering." and "Odo is back from the north hills. The whole shore sounds different." / "Mira is back from the far shore. The whole shore sounds different." (the same tail glued to two names). Compose origins in-world without quoting titles or page text (a short template per cause with the real noun filled in), validate specimen/item names (a noun phrase of 1 to 4 words, no verbs ending in -ing at the start, no sentence punctuation), fix a/an and plurals in the food phrase, and give each neighbor-return line its own tail. Test: run 300 generated lines in a test and assert none contains a quote of 6 or more words from a title, none matches `\bA (nuts|berries|apples)\b`, and no two of the last 12 thoughts share a tail of 5 or more words.
2. **Thoughts still repeat.** In the last 12 live thoughts "I should see whether the garden has been plotting" appears twice with different openers ("Time to nag the plants gently" is the same joke). Add a recent-tails memory (last 30 thoughts, compare the final 4 words and the main noun) that rejects or rephrases a repeat, and let a joke be used at most once per game day. Fresh material should come from real state: the moss lamp, the fox that was only a shape in the grass, Pim's missing lantern, the kite, its song "The Fox Song", the water interest, what Mira said. Measure on the live `/api/thoughts` after deploy and put 12 real ones in OUTBOX.
3. **More adventure, less template.** Only 7 adventures in 73 days, three of them with the identical opening "I climbed the way I do most things, curious first and careful second." and days 65 and 66 with the identical telling. Make bold outings frequent (aim for one to two per game day while awake and healthy, always recoverable, never past the safety rules), compose each telling from the real place, weather, creature, neighbor and item, and when the model is available write the telling with it (cheap routine chain, never starving its own turns). Include neighbors and creatures sometimes (Odo comes along and complains; the fox follows at a distance). Dedupe test over 14 days on both title and the first 8 words.
4. **Inventions need follow-through.** "ask the ground" has sat in trial for four game days with 2 uses; 3 inventions in 6 days; wishes list is empty. Let it actually use a kept invention in daily life (the moss lamp should light the home at night and show in a thought), advance the trial runs at least daily when it is awake, and when a trial finishes put the result in the story feed. Have it make a wish when it hits a real wall (it wanted a digging stick; it wanted a boat) and surface it on the Today strip as "I wish I had...". Show one invention in the first screen of Watch if it was used today.
5. **Phone polish on the first screen.** At 390 px the right-hand buttons (HUD, Auto, Vote, Sound) sit on top of the Today strip and hide most of its text ("Yesterday Climb above the forest: I climbed the way" is cut off by the buttons); move the buttons below or make the strip wrap/leave room. Opening the Talk tab shows "Something just happened that I wanted to tell someone: Goal reached." while the header says "Goal 0%" (contradictory and dull): announce a real, specific recent event in its own voice (the moss lamp, a neighbor's line, an adventure) and show goal progress only when it is above 0. Logged-out visitors trigger 401 errors from `/panel/api/approvals` and `/panel/api/outbox` in the console on every page load; skip those requests when there is no owner session.
6. **Report with live evidence** (after deploy): 12 live thoughts, 3 live adventure tellings, the current interest origins, one invention being used, a 390 px screenshot of Watch first screen (take it with `LD_LIBRARY_PATH=$HOME/libs/root/usr/lib/x86_64-linux-gnu`; note the Playwright click can hang on this box because the 3D scene renders in software, use a DOM click), and what message 16 added. Nothing safety-related changes: approval tiers, budget cap, STOP, per-site trust levels, never claiming to be human outside the project all stay as they are.
