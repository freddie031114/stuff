# Autopilot log

Dated entries, newest last. One block per milestone: done / next / broken.

## 2026-12-10 (round 3, engineer session)
- DONE: multi-model router with free-tier rotation, live on vpn2 (Brains tab, `/api/stats` brains). Gemma and the 3.8/hydrogen models are mostly 503 on the free tier; flash-lite carries it, paced.
- DONE: ntfy + Web Push alerts, PWA, panel Notifications card (QR, test, last 20). ntfy topic set on vpn2 (never in git); a real test was accepted by ntfy. NOT yet confirmed on the owner's phone.
- BLOCKED: migration to the OVH box. `ops` has no root/sudo, so `deploy/install.sh` cannot run. vpn2 keeps running the Resident. Retry only if `sudo -n true` works.
- DONE: WORKSTATION (the Resident's own computer), live in READER mode. Worker on this box (`ops/workstation/run.sh`, systemd --user limits 2G / 150% CPU / 300 tasks), loopback only, bearer token, reached from vpn2 through a reverse tunnel opened FROM this box (`ops/workstation/tunnel.sh`); the vpn2 sshd/firewall/VPN were not touched (ports identical before/after the deploy). Reading is automatic; submit/click-on-submit-buttons/downloads need the owner's tap in the Approvals tab with a screenshot, one at a time (no "always allow" for this kind). Page text is screened twice (worker and Resident) and shown to the model only inside an untrusted `<web_page>` block. Kill switch: panel FREEZE, the global kill, or `touch ~/workstation/STOP`.
- NEXT: real Chromium needs the owner to run `ops/workstation/root-setup.sh` once with root (the worker refuses Chromium while `ops` can read ssh keys/tokens). Watch whether the Resident actually uses the computer; tune the prompt if not.
- BROKEN: nothing known. Full suite 354 passed, 1 skipped; typecheck clean.
- 2026-12-10 DEPLOYED workstation (reader mode) to vpn2 twice (second adds a curiosity nudge); ports unchanged, service active, no error lines. Worker + tunnel are systemd --user units with Restart; after an ops-box reboot the hourly autopilot run restarts them (`run.sh ensure`, `tunnel.sh ensure`). Waiting to see the Resident choose to use its computer.
- 2026-12-10 Merged the overseer's origin commit (e2fbf25) and pushed (68e890a, no force). Push works from the ops box. Next: watch for the Resident using its computer; migration stays last and blocked without root.
- 2026-12-10 (overseer round 2) DONE: tunnel URL watcher (`ops/tunnel-watch.sh`, systemd --user unit, ntfy on change, restarts only resident-tunnel after 3 failed checks); intro-card fix; phone walk of the public site (17 tabs, blog, PWA all fine).
- 2026-12-10 DONE: internet tools (search via Bing RSS + Wikipedia, wiki, feeds, weather/ISS/space/news/HN) in `workstation/tools.ts`; Learner now reads through the workstation (nothing is fetched from vpn2); notes become tagged memories; drafts + Outbox approval flow; real Chromium under Landlock (no root) with token via stdin; panel Show-it-something; screenshot data-URL bug fixed; per-call LLM deadline (18 s routine, 30 s plan). Deployed twice, ports unchanged.
- NEXT: watch whether the Resident uses its computer on its own; aliveness work; soak tests.
