# Runbook: keeping the Resident alive (ops box)

Plain steps for the person on call. Nothing here needs root. All commands run on the ops box from the repo folder.

## Look first
`ops/status.sh` shows where it lives, the public address and whether it answers, the mind, each brain, the computer, services, last backup, disk.

## What survives a reboot
- `resident-app`, `resident-tunnel`, `resident-backup.timer` are enabled user units; **linger is on**, so they start without anyone logging in.
- `resident-boot.service` (enabled) runs `ops/resident/boot.sh` at boot: it brings up the Resident's computer (worker, its tunnel) and the address watcher, which are not ordinary units.
- The public address is a free quick tunnel and **changes after a reboot**. The watcher notices, writes `~/resident-public-url`, copies it to the other server and sends one ntfy message with the new link.
- Check after a reboot: `ops/status.sh` (all five lines active, "HTTP 200").

## Restore tests (record)
- **2026-12-11 13:51 Taiwan:** `ops/resident/restore-test.sh` on the newest local backup: PASS (integrity ok; 827 episodes restored vs 830 live; throw-away copy booted with no secrets and answered `/api/health`). Also on the **offsite copy fetched from the other server** (`resident-20261211-041739.db.gz`, 757 episodes): PASS. Both ran in a scratch folder that is deleted afterwards; live data untouched.
- Run it again after any change to the backup scripts and about weekly.

## Off-box uptime check
`ops/offbox/install.sh install|status|remove` puts a timer on the other server (vpn2). Every 2 minutes it asks the public address for `/api/health`. If it fails for **10 minutes in a row** you get one high-priority ntfy message ("The Resident is not answering"), and one more when it is back. It also watches the **offsite backup**: if the newest copy in `/root/resident-offsite` is older than 26 hours you get one ntfy ("Offsite backup is old", repeated at most daily) and one more when a fresh copy appears. It sends nothing else. The address comes from the ops box's watcher (it copies `~/resident-public-url` over whenever it changes).

## Backups
- Nightly 04:17 UTC (newest 10 kept), plus one before every deploy (newest 5 kept, named `deploy-...`); a second copy of each nightly goes to `/root/resident-offsite/` on the other server (newest 14).
- **Prove a backup works** (restores into a scratch folder, checks the database, boots a throw-away copy with no secrets, deletes it): `ops/resident/restore-test.sh [file]`. Run it after any change to the backup scripts and about once a week.
- **Real restore** (the database is damaged or a release wrecked data): `systemctl --user stop resident-app`, move `~/resident/data/resident.db*` aside, `gunzip -c ~/resident/backups/<file>.db.gz > ~/resident/data/resident.db`, optionally `tar -xzf ~/resident/backups/self-<stamp>.tgz -C ~/resident/data`, then `systemctl --user start resident-app` and look at `ops/status.sh`.

## Rollback drill (bad release)
1. `ops/resident/deploy.sh` already rolls back by itself if the new app does not answer within a minute.
2. If it answers but behaves badly: `ops/resident/rollback.sh` swaps in the previous release (about 10 seconds, the tunnel and address stay the same). Run it again to go forward.
3. If the data is the problem, restore a `deploy-...` backup (the copy taken just before that deploy) as above.
Drilled on 2026-12-11: rollback, health 200, rollback back, health 200.

## Disk and logs
`ops/resident/housekeeping.sh` runs with every nightly backup: computer action logs are kept 30 days, scratch/screenshots 2 days, `app.failed` 3 days, the user journal is trimmed to 100 MB, the SQLite write-ahead log is folded back when it passes 64 MB, and an ntfy message goes out if the disk passes 85%. `--dry` shows what would go.

## Moving back to the other server
Steps are at the top of MORNING_REPORT.md (take a backup with `ops/resident/backup.sh` first).
