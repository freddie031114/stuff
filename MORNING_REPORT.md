# Morning report: The Resident (round 2)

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
