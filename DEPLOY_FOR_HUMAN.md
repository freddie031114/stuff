# Put the Resident on your Vultr server

For a small server (1 GB RAM) that also runs your VPN. The installer is built so it **cannot** disturb the VPN: it never restarts, stops or edits Xray or anything
like it, never touches the firewall or SSH, uses its own private copy of Node, and runs the Resident as a low-priority, memory-capped service.

## What you need

- The Vultr server (Debian or Ubuntu is easiest) and access to its web console (Vultr dashboard → your server → *View Console*) or SSH.
- 10 minutes.

## Step 1: install

1. Open the Vultr console and log in as `root`.
2. Paste this one line and press Enter:

   ```
   curl -fsSL https://raw.githubusercontent.com/freddie031114/stuff/claude/new-session-gpxl57/deploy/install.sh | bash
   ```

   *If your GitHub repository is private*, that link will not work (GitHub refuses strangers). Two ways round it:
   - **Easiest:** make the repository public once you are happy no secrets are in it (there are none: `.env` is git-ignored and the installer writes keys only on the server).
   - **Or upload a bundle:** on your computer run `npm run bundle && tar czf resident.tgz release deploy`, copy `resident.tgz` to the server (`scp resident.tgz root@<server>:/root/`),
     copy `deploy/install.sh` there too, and run `RESIDENT_BUNDLE_URL=file:///root/resident.tgz bash install.sh`.

3. Wait about two minutes. At the end it prints a **panel password**. Write it down (it is also in `/etc/resident/resident.env`, root-only).

Preview first, changing nothing: `DRY_RUN=1 bash install.sh`.

What it does: adds a 2 GB swap file if you have little swap; installs a private Node 22 under `/opt/resident/node` (checksum verified); creates the user `resident`;
downloads the prebuilt release; installs one service, `resident`, limited to **450 MB RAM, 60 % of one CPU, low priority**, restarted automatically;
sets a nightly database backup (04:17, 7 kept); listens on **127.0.0.1:8088** (or the next free port if 8088 is taken).

## Step 2: check it

```
/opt/resident/bin/status.sh
```

You should see `Service: active`, memory around 100 MB, and a health reply from the app. (Measured: ≈ 96 MB resident; see `docs/PERF.md`.)

## Step 3: reach it from your phone: Cloudflare Tunnel (free, no open ports)

Nothing is exposed to the internet by default. A Cloudflare Tunnel connects out from your server to Cloudflare, so you never open a port and your VPN's ports
are untouched.

1. You need a free Cloudflare account and a domain on it (a cheap one is fine). *(No domain? Use "quick tunnels" for a throwaway address: `cloudflared tunnel --url http://127.0.0.1:8088`. It changes every restart, so it is for testing only.)*
2. In the Cloudflare dashboard: *Zero Trust → Networks → Tunnels → Create a tunnel* → name it `resident` → choose **Debian/Ubuntu** → copy the install command it shows and paste it into the Vultr console.
3. In the tunnel's *Public Hostname* tab add: hostname `resident.yourdomain.com`, service `HTTP`, URL `127.0.0.1:8088`.
4. Open `https://resident.yourdomain.com` on your phone: the world. `https://resident.yourdomain.com/panel`: your panel (password from step 1).
5. Extra safety (recommended): in Cloudflare Zero Trust add an *Access policy* so `/panel*` requires your email. The panel has its own password and rate limiting too.

Turn on proxy-awareness so rate limits see real visitor addresses: add `TRUST_PROXY=1` to `/etc/resident/resident.env` and `systemctl restart resident`.

## Step 4: settings

Edit `/etc/resident/resident.env` (it is commented). Then `systemctl restart resident`. Keys, Discord and extras: `SETUP_FOR_HUMAN.md`.

## Day-to-day

| I want to | Do this |
|---|---|
| See how it is | `/opt/resident/bin/status.sh` |
| Read the log | `journalctl -u resident -n 100` |
| Update to the newest version | `/opt/resident/bin/update.sh` (backs up first; rolls back if the new one does not start) |
| **Stop it right now** | `/opt/resident/bin/emergency-stop.sh` (start again with `--resume`). Or tap the kill switch in the panel to cut off only the outside world |
| Restore a backup | stop it; `gunzip -c /opt/resident/backups/resident-<date>.db.gz > /opt/resident/data/resident.db`; `chown resident:resident` it; start it |
| Remove everything | `/opt/resident/bin/uninstall.sh --purge` |

## If something goes wrong

- *"Could not download"*: the repository is private or the branch name changed; see step 1.
- *npm install failed*: the box ran out of memory. The installer already adds swap; run `free -m`, then re-run the installer (it is safe to repeat).
- *The VPN misbehaves after install*: it should not, since nothing of it is touched. Run `/opt/resident/bin/emergency-stop.sh` to rule the Resident out, and tell me what you saw.
- *Port already in use*: the installer picks the next free port by itself and tells you which.

The scripts were checked with `shellcheck` and tested in dry-run, but **they have not been run on a real Vultr machine**. A systemd container test is included
(`deploy/test/`) for when you have Docker. If the first install hiccups, that is the most likely place; the fix is usually one line.
