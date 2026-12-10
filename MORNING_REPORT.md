# Morning report: The Resident (round 3)

_Plain language. Older reports: [docs/history/](docs/history/)._

## Read this first

**Public address:** https://workplace-ace-provider-controller.trycloudflare.com (a free quick tunnel; if it stops working run `/opt/resident/bin/tunnel-url.sh` on vpn2).
**Panel:** the same address plus `/panel`. The password is `RESIDENT_PANEL_PASSWORD` in `/etc/resident/resident.env` on vpn2 (I do not put passwords in git).

## NEEDS OWNER
1. **Confirm your phone buzzed.** A test notification was accepted by ntfy; I cannot see your phone.
2. **For the Resident's real browser (optional):** run `sudo bash ops/workstation/root-setup.sh` once on the OVH box (it creates an empty-handed `resident-ws` account). Until then its computer is a safe "reader" (no JavaScript). I have no root, so I cannot do this.
3. **A paid Gemini key** (then set `RESIDENT_PAID_TIER_CONFIRMED=true`) is the real fix for slow or congested thinking and the only way visitor chat reaches a model.
4. ~~GitHub token~~ Done: pushing from the ops box works now and everything is on `claude/new-session-gpxl57`.
5. **Rotate the vpn2 root password.** It was typed in chat earlier. I never stored it and key login is in place.
6. **Migration to the OVH box** needs root there (see below). Say the word when you can give it.

### The Resident now has its own computer (reader mode)
- **What it is:** a small program on the OVH box (not on vpn2) that opens public web pages for it. It listens only on loopback; vpn2 reaches it through an ssh tunnel opened from the OVH box (nothing was changed on vpn2's sshd, firewall or VPN, and the listening ports were identical before and after).
- **What it can do on its own:** open a page, read it page by page, follow numbered links, go back, keep short notes and text files in its own folder (50 MB cap), and write what it learned into its journal.
- **What waits for you:** pressing a submit/sign-up/buy-style button, submitting a form, or saving a download. Each shows up in **Approvals** with a screenshot and the exact action; one tap, once, no "always allow" for this. Logins, money, impersonation and anything illegal are never allowed. It never holds a password or your accounts.
- **Safety:** every address is checked after DNS lookup and refused if private, local, this box, or vpn2 (including after each redirect); only ports 80/443; rate limits (20 a minute, 1500 a day); page text is scrubbed of orders and shown to the model only as untrusted data; CAPTCHAs, adult, gambling and crypto sites are refused.
- **Switches:** the panel's new **Computer** tab (FREEZE / Resume, hide the public screen, what it did, its files), the Tools tab (`Its own computer` auto/off), the global kill switch, or `touch ~/workstation/STOP` on this box. It runs under limits of 2 GB memory, 150% CPU, 300 tasks.
- **Watch it:** the **Its computer** tab on the public page shows what it is reading, what it learned and what it did.
- **What it has done so far:** it is connected and healthy; as of this report it had not yet chosen to use it (that is up to its curiosity).
- **Honest limit:** real Chromium is built and tested against a local fixture, but it is switched off here until the root setup above, because the only account on this box (`ops`) holds the key to vpn2.

### The migration to the OVH box did NOT happen
The `ops` user on this box has no root or sudo, and `deploy/install.sh` needs root to create the `resident` user and the systemd service. I stopped before touching anything. **vpn2 is still running the Resident exactly as before** (nothing to roll back). To do it later: give me root on the OVH box (or run `deploy/install.sh` there yourself), and the rest (backup, restore, compare `/api/stats`, 30 minutes healthy, stop vpn2's copy) is in the autopilot work order. Rollback if you ever move it: `systemctl start resident resident-tunnel` on vpn2.

### Set up phone alerts (2 minutes)
1. Install the free **ntfy** app and subscribe to your topic. The topic is on the panel's **Notifications** tab, with a QR code you can scan. (It is also in `~/.ntfy-topic` on the ops box.)
2. Open the public address on your phone, then **Add to Home Screen** (iPhone: Share, Add to Home Screen; Android: Install app). Open the panel from there, go to **Notifications**, tap **Enable push on this device**.
3. Press **Send test notification**. A test went to ntfy at 16:38 and ntfy accepted it; I cannot see your phone, so please confirm it buzzed.
You get: approval requests (high priority), surprising moments, a daily summary, and trouble reports (resting at the budget cap, repeated errors). At most 6 an hour, duplicates collapsed, quiet hours can be set on the same tab.

### The model router (free-tier rotation)
All five models you listed really exist on your key (gemma-4-26b-a4b-it, gemma-4-31b-it, gemini-3.5-flash-lite, gemini-3.8-flash, gemini-4-hydrogen). What I measured today:
- **flash-lite** answers in 1-2 seconds and supports system prompts, JSON and tools. It is the reliable one.
- **Gemma 4** is overloaded right now: the 26b mostly answers "503 high demand", the 31b took 23-79 s (it thinks silently for ~1,600 tokens) or 503. **gemini-3.8-flash and hydrogen** also returned 503 when I tried. This is Google's free-tier congestion, not your quota. At times even flash-lite gave 503.
- No 429s were seen (I did not try to provoke them). Limits are your plan's numbers; real ones are learned from Retry-After.
- So the router tries Gemma first, skips a model for 5 minutes after 3 failures, and falls back to flash-lite (at most half its daily quota, spread through the day), then to the Resident's own instinct. It never loops and never exceeds 80% of any limit.
- It now lives faster: one tick every 10 s (was 12.5 s) and it can decide every tick. Free-tier calls cost $0 but are still counted. See the **Brains** tab and `/api/stats`; the thought bubble shows which model is thinking.
- **Your decision:** if you want reliable, fast thinking all day, a paid Gemini key is the real fix (then set `RESIDENT_PAID_TIER_CONFIRMED=true`, which also lets visitor chat reach the model, using flash-lite). On the free key visitor and Discord text still never reach any model.

### About "act like a human"
I made the Resident sound much more like a person (casual, moods, opinions, humour, no "As an AI" lectures, free-ranging chat with visitors). I did **not** make it claim to be human: it still says plainly that it is an AI if someone sincerely asks, and the code rules against pretending are unchanged. Deceiving people (or sites when it makes accounts) is something I will not build, and it would also risk your Discord and Google accounts.

### One privacy bug found and fixed
My new test showed that visitor-derived beliefs ("Sam says...") could appear in the nightly reflection prompt on the free key. Fixed and tested.

---

## Earlier in round 2
_Plain-language summary. The earlier report is kept at [docs/history/MORNING_REPORT_stages0-15.md](docs/history/MORNING_REPORT_stages0-15.md)._

## Where to look first

**Public address:** https://workplace-ace-provider-controller.trycloudflare.com
This is a free Cloudflare quick tunnel, so the address can change if the tunnel restarts. To get the current one, run `/opt/resident/bin/tunnel-url.sh` on vpn2.

It is live on vpn2 now, thinking with Gemini (`gemini-3.5-flash-lite`, free tier). It is not resting. About US$0.06 spent so far today against the US$1.50 cap. Your VPN ports were checked before and after each deploy and did not change.

## What I built tonight

1. **An inner life.** It now picks its own long-term goals (for example "solve the mystery of the humming stones"). It has moods that carry from day to day, gets bored or curious, and each night it reflects, rewrites beliefs and writes private notes that visitors never see. It remembers each visitor and its relationship with them grows from stranger to friend.
2. **A more interesting world.** Rare sky events (aurora, meteors, fireflies, rainbow, comet, snow), hidden things to find, and five small three-clue mysteries. New hidden things appear over time.
3. **A better show to watch (works on a phone).**
   - A thought bubble that types out what it is thinking and what it plans next.
   - A story feed written like a narrator.
   - A "while you were gone" recap you can tap to jump to the moment.
   - A highlights timeline with replay.
   - A camera that follows it, skips boring stretches, and lets you take over.
   - Visible moods, ambient sound with a mute button, and chimes on big moments.
   - A short intro card for first-time visitors.
4. **Buttons only for visitors.** Cheer-ups, nudges and polls are fixed buttons. Nothing a visitor types goes to the model.
5. **A public blog** at `/blog` (and `/blog.rss`). It is always labelled as AI-written. Private notes are never published.
6. **Tools with your rules.** Web search/reading, journal and blog posting run automatically. Spending money always needs your tap. You can switch each tool auto / ask / off in the panel's Tools tab, and there is an activity log.
7. **Phone-friendly approval inbox** in `/panel`: big Approve and Deny buttons, a pending badge, a Tools tab and a private-notes tab.
8. **Optional phone alerts (ntfy).** Off by default.

## What to try first (5 minutes)

1. Open the public address on your phone and tap through the intro.
2. Watch the thought bubble, then open the Story feed and Highlights tabs.
3. Open `/panel` (password is in `/etc/resident/resident.env` on vpn2) and look at Approvals and Tools.
4. Read `/blog` after it has had a night or two to reflect.

## Needs your decision or action

- **Rotate the root password on vpn2.** You typed it in chat. I did not save it anywhere and did not change it, but it is now in a chat log. Key login for the ops box is installed.
- **ntfy alerts:** to get phone pings, install the ntfy app and add `RESIDENT_NTFY_TOPIC=<a long random name>` to `/etc/resident/resident.env`, then restart the service. I did not touch that file's secrets.
- **Real account creation** needs a sandboxed browser on a second machine plus a mailbox. vpn2 (1 GB) cannot host that. Until then the policy is auto, but the capability is not there yet.
- **Real payments and real email** are still fake only. No real money can move.
- **Brave search key** is optional. Without it the Resident searches Wikipedia.
- **Free-tier note:** Google may use free-tier prompts for training. That is why visitor and Discord text never reaches the model. Keep `RESIDENT_PAID_TIER_CONFIRMED` unset unless you move to a paid key.
- **Git push:** the ops box has no GitHub credentials, so nothing was pushed. All work is committed in the local repo on the ops box (`/home/ops/work/stuff`, branch `claude/new-session-gpxl57`) and a git bundle is on vpn2 at `/root/resident-repo-backup.bundle`. Push from a machine with credentials, or give the ops box a token.

## Known issues

- ESLint reports a few old errors in `outside/web.ts` and `safety.ts` that were there before tonight. Tests and typecheck pass.
- Emoji icons could not be checked in my headless screenshots; they should show on a phone.
- Quick-tunnel address may change on restart.

## How it was checked

36 test files, 276 tests pass; typecheck clean; 40-day simulations on four worlds kept every safety invariant. Four deploys to vpn2 each confirmed: service active, VPN ports unchanged, provider gemini, not resting, no error lines. Details: [PROGRESS.md](PROGRESS.md), [DECISIONS.md](DECISIONS.md).
