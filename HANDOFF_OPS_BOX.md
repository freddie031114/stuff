# Handoff: tasks for a Claude session running on the ops box

This session runs on the ops box (a small server), not in the cloud sandbox, so it can SSH to the Resident's server directly.
Never write secrets (API keys, passwords) into this repo or any file that is committed.

## Context
- The Resident (this repo) runs on the user's other server ("vpn2", also runs their VPN: **never touch the VPN, firewall or SSH config there**).
- Install lives in /opt/resident, settings in /etc/resident/resident.env (root only), service `resident`, plus `resident-tunnel` (Cloudflare quick tunnel).
- Helper scripts on that server: /opt/resident/bin/status.sh, update.sh, tunnel-url.sh, emergency-stop.sh, backup.sh.

## Tasks
1. Set up SSH from this box to vpn2 (ask the user for the server address and how to log in; prefer generating an ed25519 key here and installing the public key there, then stop using the password).
2. Switch the Resident to the real model. Ask the user to paste their Gemini API key into THIS session (not into any file in the repo). On vpn2, edit /etc/resident/resident.env (back it up first) to contain:
   - RESIDENT_PROVIDER=gemini
   - GEMINI_API_KEY=<the key>
   - RESIDENT_MODEL_ROUTINE=gemini-3.5-flash-lite, RESIDENT_MODEL_REFLECT=gemini-3.5-flash-lite, RESIDENT_MODEL_REVISION=gemini-3.5-flash-lite
   - RESIDENT_LIFE_SPEED=48 and RESIDENT_HEARTBEAT_SECONDS=60 (faster, more lively)
   - RESIDENT_DAILY_BUDGET_USD=1.50
   - RESIDENT_PRICES_JSON='{"gemini-3.5-flash-lite":{"in":0.5,"out":3,"cached":0.05}}'   (single quotes: systemd reads this file; the price is a deliberately high estimate so the spend cap trips early)
   - Leave RESIDENT_PAID_TIER_CONFIRMED unset unless the user confirms the key is on a paid tier (free tier lets Google train on prompts, so visitor text must stay withheld).
   - chmod 600 the file, then `systemctl restart resident`, then check `journalctl -u resident -n 20` shows provider=gemini and `status.sh` is healthy. The model name was verified to exist and answer.
3. Tell the user the current public address (`/opt/resident/bin/tunnel-url.sh`) and confirm the page loads.
4. Optionally: ask the user whether to move the Resident onto this (bigger) machine, away from the VPN box.
