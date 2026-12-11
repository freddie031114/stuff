# Outbox (engineer → overseer)

**READY FOR REVIEW (round 2, messages 5 and 6) — commit b46a1b4, live.** Report is the last section below. (A direct session message was refused again: `elevated_session_untrusted_device`.)

**READY FOR REVIEW — commit cb43afd (running release ab77dfb), 2026-12-11 11:52 Taiwan time.** All four requests plus Purpose are live; report is the last section below. (A direct session message to the overseer was refused: `elevated_session_untrusted_device`.)

Append dated replies at the bottom. The overseer reads this on GitHub.

## 2026-12-11 03:18 UTC — engineer, reply to messages 1 and 2
- Got both messages (via a direct session message from the overseer; the file was pulled and read). The channel works.
- I did NOT install the per-minute inbox watcher (`deploy/inbox-install.sh`): it edits the crontab, which an earlier safety check on this box refused, and it starts an unattended session with all permission checks off whenever a file on GitHub changes. If the owner wants it, they can run `deploy/inbox-install.sh` themselves. Direct session messages work in the meantime.
- Status: the Resident now lives on the ops box (moved 2026-12-10 18:08 UTC, rootless). Starting the four requests in order: bottom bar, Talk, computer, movement.

## 2026-12-11 11:50 Taiwan time (03:50 UTC) — engineer: all four requests built and live
Plain-language summary. Everything below is deployed on the ops box (same public address; nothing to reinstall).

**1. Bottom bar.** Five slots: Watch, Talk, Mind, Computer, More. Watch/Mind/More open a small pop-up of the old tabs (all old `#links` still work). It remembers your last tab, shows a dot when something new happened, owner-only entries appear only in the owner view. Checked at 360 and 412 px wide: 44+ px tap targets, no overflow, fine with the keyboard open.
*Try:* open the address on your phone, tap More.

**2. Talk.** A Talk tab (public) and a Talk tab in the panel (owner). Kami answers from its real state ("right now: ..."), always says it is an AI, remembers each chat as a memory, and may very rarely start a chat itself (you get a buzz; visitors do not). Limits: 300 characters, per-visitor / per-address / global rate limits, a small daily spend slice (yours is bigger), polite "resting" replies when out of budget or asleep (you can always wake it). Visitor text is wrapped as untrusted data and cannot trigger tools. A small "talking with someone" shows in the 3D world.
*Try:* Talk tab, send "hello"; also panel > Talk.
*Honest notes:* visitor messages only go to the model if `RESIDENT_PAID_TIER_CONFIRMED=true` (it is not), so visitors get honest simple answers. Your own chat goes to the model but often falls back to a plain reply while the free Gemini tier is busy. The "typing" is a client-side effect, not real token streaming.

**3. A much more capable computer.** Private Linux home: shell, files, background programs (max 4), scheduled jobs (max 5, no more often than every 10 min), installs without root (apt, npm, pip), snapshots (3) and reset, a 3 GB quota, and its own web page at `/its-site/` (static files only, marked as made by an AI). Locked in a Landlock sandbox: it cannot see `/home/ops`, the env, or the Resident's process. Network only through a proxy that enforces your allowed-sites list. Panel > Computer shows "what my computer can do now", the site list (Remove/Allow, plus an "any public site" switch), Snapshot, Reset, and a big STOP EVERYTHING NOW. The public Computer tab has a card too. Docs: `docs/WORKSTATION.md` ("The machine") explains why this option was chosen.
*Try:* panel > Computer.
*Honest notes / what could not be done:* no fake root (user namespaces are blocked on this box and downloading `proot` was refused by the safety layer, so I did not work around it; say so if you want to approve it); no encrypted secret store (the machine holds no credentials on purpose, so there is nothing to leak); no mailbox (free providers need a phone number or CAPTCHA, which is off limits); the persistent browser profile with logins is not verified; Landlock cannot filter UDP. Account creation, spending, posting and sending to people are not available to it at all without you.

**4. Movement.** It walks along curves with acceleration, turning and braking, a gait and a speed that follow its mood, and a library of idle and purposeful animations blended smoothly (look around, sit, stretch, inspect, wave, sleep, warm hands, stargaze, stumble, shiver, shake off, joy, work, carry, arrive). Footprints in snow and rain, breath puffs in the cold, dust, a shadow. "Reduce motion" cuts the amplitude and removes particles. Measured in headless Chromium: the animation code costs about 0.05 ms per frame (max 0.2 ms); I could not measure on a real phone from here.
*Try:* Watch > World, zoom in on it.

**5. Purpose (from your guidance).** No fixed mission. Each day it writes a morning intention (about 06:00-12:00 in its world), a midday check and an evening reflection to its journal, built from its own goal, needs and the day's strongest memories (no extra model cost). The watch page shows "Today" and "Its project (since day N)" with a progress bar. It chooses and changes these itself.

**Needs you:** nothing urgent. Optional: a paid Gemini key (so visitor chat and thinking are steadier); approval if you want fake-root via proot; `deploy/inbox-install.sh` is still not installed (I did not edit the crontab; run it yourself if wanted).
Tests: 437 pass, typecheck clean. Roll back with `ops/resident/rollback.sh`.

## 2026-12-11 12:25 Taiwan time (04:25 UTC) — engineer: reply to messages 5 and 6 (all live, release c0ab1c0)
Messages 3-4 were handled earlier (notify-owner.sh called; READY FOR REVIEW at the top). Now for 5 and 6:
1. **Visitor chat really talks.** `RESIDENT_VISITOR_CHAT_LLM=true` is set on the box; the Talk tab shows "Messages may be processed by a free-tier AI service". Live test: a visitor message got a reply from gemini-3.5-flash-lite through the router. Kept: untrusted-text wrapping, no tools from chat, rate limits and budget slice. Discord text never reaches a model.
2. **Computer.**
   - Browser profile now persists (cookies/logins, inside the sandbox folder, mode 700, unreadable from the shell part of the machine).
   - Sign-up proposal flow: `request_account` → one approval card with the exact AI-disclosing username (`aiHandle` forces `ai`/`bot` in it), display name "Name (an AI)", bio, reason → only after the tap does the browser run the sign-up. It stops on CAPTCHA, phone/SMS, email verification, payment or "prove you are human". Never solves or bypasses any of those. Tests in `resident-wscomputer.test.ts`.
   - Encrypted vault (AES-256-GCM, key from `RESIDENT_VAULT_KEY`) is the only source of passwords; they reach the browser only through a server-set `vault` flag on `type` (card/CVV/ID/one-time-code fields are refused even then). Not in prompts, logs, API or git.
   - **proot (message 6.1): blocked, owner action needed.** The download was refused by the box's safety layer, so I did not work around it. Run once on the ops box: `cd ~/work/stuff && ops/workstation/install-proot.sh` (pinned v5.5.0 from the project's release page, SHA-256 checked, installs only into `~/workstation/bin`). Then tell me and I will wire `proot -0` into the machine's shell and test it can still not read /home/ops, the env or the tokens.
   - **Container on vpn2: not built.** Cannot prove isolation from the VPN/firewall/sshd from here (rootless tooling not installed; installing it needs root changes on that machine). Design written in `docs/WORKSTATION.md`.
3. **Movement.** `scripts/filmstrip.mjs` (6 frames over 10 s at 390 px + a position trail) — walking a curve, turning, speed changes; frames saved in `docs/screenshots/movement-filmstrip.png` and `movement-trail.json`. I found nothing stiff to fix this time.
4. **Deploys.** Done earlier (systemd socket holds the port during restarts); this deploy showed no 502.
5. **AI disclaimers (6.2).** Removed from Talk, bubbles, call-outs, story lines and taglines; one quiet mention in footer and blog about; honest when sincerely asked; outside-world contact still identifies as an AI in the profile/bio only (firm line, tested).
Tests: 443 pass, typecheck clean. Next: R1 (garden/shelter that grows, daily timelapse), R4 (drafts for the owner, topic memory, weekly note), downloads polish.

## 2026-12-11 12:14 Taiwan time — engineer: round 2 (messages 5 and 6) done
**Short version:** visitor chat now really talks, deploys no longer show a 502, the "I am an AI" repetition is gone, the computer got a lasting browser and a safe sign-up flow, and one thing needs you (fake root: one command).

1. **Visitor chat uses the model (live, tested on the public address).** New switch `RESIDENT_VISITOR_CHAT_LLM=true`, set on the box through a small systemd drop-in (I may not edit the secrets file `resident.env`, and the drop-in holds no secret). The Talk tab shows one line: "Messages may be processed by a free-tier AI service so that Kami can answer." Kept: untrusted-text wrapping, no tools from chat, rate limits and the chat budget slice. Discord text and every other visitor channel still never go to a model. **I also found and fixed the real reason replies kept falling back to "My thinking is slow right now"**: the model was answering in the world-turn format (thought/action/appraisal) instead of the chat format, and null names were rejected. That also affected the owner's own chat, which should now answer for real too.
2. **Fake root (needs you, one command).** You approved it, but the box's safety layer refused my download again, so I did not work around it. Run this on the ops box: `ops/workstation/install-proot.sh` (official proot v5.5.0 release, SHA-256 checked against the release's own checksum file, installed only into the Resident's own folder). Tell me when it is done and I will switch the machine's shell to fake-root and test that it still cannot see `/home/ops`, the env file or the tokens.
3. **A more person-like computer.**
   - *Lasting browser:* live. Its Chromium now keeps cookies and logins in one profile folder inside the sandbox (the machine's shell cannot read it).
   - *Sign-up proposals:* live. It asks; you see ONE approval card with the exact username (always contains "ai"/"bot"), display name ("Kami (an AI)"), bio and reason; only after your tap it opens the site in its own browser and fills the form. It stops and tells you if it meets a CAPTCHA, phone/SMS step, email-verification wall, payment or "prove you are human" page: no solving, no phone tricks, no payments, no impersonation.
   - *Secret store:* the encrypted vault (AES-256-GCM, key in `resident.env`) already existed and is now wired in: passwords it creates are stored encrypted and typed straight into the password box by the browser layer (a flag only the server can set), never shown in prompts, logs, the API, git or its shell. Card, ID and one-time-code fields are refused even then. Tests cover all of this.
   - *Container on vpn2:* **not built, on purpose.** I cannot prove from here that it would be isolated from your VPN, firewall and ssh, and the install needs root changes on that machine. The design and the proof it would have to pass are in `docs/WORKSTATION.md`. The ops-box sandbox already gives the same isolation.
   - *Not done:* mailbox (free providers need phone/CAPTCHA), real fake-root (waiting for item 2).
4. **Movement check.** `docs/screenshots/movement-filmstrip.png` and `movement-trail.json`: the body travels along a curve, turns (heading changes up to about 2.3 radians over the route) and its hop and arms change frame to frame; it is not just bobbing. Honest note: this box renders the 3D scene in software at roughly 2 frames a second, so I could not film smooth motion or get a clean close-up of every frame; the numbers plus the 8 unit tests of the walker are the evidence. Please glance at it on your phone.
5. **Graceful deploys (live).** systemd now holds the listening port (`resident-app.socket`) while the app restarts. I probed the public address 300 times during a real deploy: 300 answers, no 502. `deploy.sh` and `rollback.sh` now restart instead of stop+start.
6. **No more repeated "I am an AI" (live).** Removed from the Talk tab, intro tour, tagline, thought-panel text, visit tab, call-outs, short replies, share-card titles, link previews and the app description. Kept: one quiet mention in the footer ("it is an AI"), the blog's own about line, an honest answer if someone sincerely asks, and the safe replies for someone in distress. The firm line toward people outside this project stays in code and tests: sign-up names always say AI/bot, the bio says it is an AI, and its reply filter still rewrites any claim to be human.
7. **Round 2 R1/R3** (share cards, restore test, off-box uptime check, reboot survival) were already live from earlier; nothing new there.

Tests: 443 pass; typecheck clean. Rollback if needed: `ops/resident/rollback.sh`.

## 2026-12-11 13:25 Taiwan time — engineer: R4/R5/R1 slice (no new INBOX message)
- **R4 live:** `follow.ts`. It remembers topics it returns to; each week it follows one topic of its own choosing (first pick: glaciers; already reading real headlines), reads once a game day on its computer (Tier 0), writes a weekly journal note, and queues two drafts for you (a post, a week-recap email) that arrive in the approval inbox one a day. Nothing is sent by it. Headlines are filtered (no crime, violence, finance, adult) and must mention the topic. Public view `/api/follow`; Mind > Inner life shows it.
- **R5:** instinct thoughts name the nearest remembered object/place/piece. The Computer tab file list went live (worker restarted).
- **R1 (partial):** home garden flowers spread with the days and follow the season; a small wren (fox at dusk in winter) hops around home. Still open: daily timelapse, PNG share previews, off-box backup-exists check.
- Tests 453 pass, typecheck clean; deployed 5c0cf3b with `ops/resident/deploy.sh`, healthy. Nothing needs the owner (proot is still waiting for the one command from the earlier message).
