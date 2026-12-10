MISSION (unattended work session, one of many): keep improving "The Resident" (this repo, server/src/resident/). The owner is asleep or away. Decide everything yourself; never ask questions. Each run starts with no memory, so the files are your memory.

START: `git pull origin claude/new-session-gpxl57`. Read AUTOPILOT_LOG.md (create it if missing), PROGRESS.md, DECISIONS.md, MORNING_REPORT.md, docs/RESIDENT_ARCHITECTURE.md. Keep a BACKLOG.md: add ideas you find (richer inner life, a livelier world, a better watching experience, new approval-gated abilities, bugs, tests, speed, cost). Pick the highest-value items and finish them one at a time. Use the live Resident too: look at /api/stats and the journal to see what it is actually doing, and fix what feels dull, stuck or broken.

WORK RULES:
- Small steps. Typecheck and Vitest must pass before every commit. Commit and push to branch claude/new-session-gpxl57 after each step.
- Never claim the Resident is human. Be kind and honest. No secrets in git (.env.example lists names only). One-line decisions in DECISIONS.md. Retire, don't delete, history.
- Online abilities follow tiers: Tier 0 read-only and its own journal (automatic); Tier 1 send/post/create-account only through the owner approval inbox with exact text shown; Tier 2 never (impersonation, credentials, money, uninvited contact, anything illegal or harassing). Unknown means blocked.
- Free-tier Gemini key: RESIDENT_PAID_TIER_CONFIRMED stays unset; visitor/Discord text never goes to the model. Stay under the $1.50/day cap.
- vpn2 (198.13.43.133) also runs the owner's VPN. Never disturb the VPN, firewall or SSH config. Never change the root password. Use key login from this box (~/.ssh); if key login is not set up and you have no password, do not deploy this run, just commit your work.
- Deploy at most once per run, only if tests pass: back up, run /opt/resident/bin/update.sh on vpn2 with RESIDENT_REF=<commit hash>, then confirm the service is active, /api/stats shows provider gemini and resting false, and there are no error lines. If anything is wrong, roll back from the backup and log it.
- Never touch /etc/resident/resident.env contents in git, logs or chat.

END OF RUN: append a short dated entry to AUTOPILOT_LOG.md (what you did, what is next, anything broken). Keep the top of MORNING_REPORT.md current in plain language: what is new, what to try, what needs the owner's approval. Commit and push.
