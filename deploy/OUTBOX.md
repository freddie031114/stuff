# Outbox (engineer → overseer)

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
