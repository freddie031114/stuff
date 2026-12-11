# The workstation: the Resident's own computer

What it is, how it is contained, how to run it. (Plain-language summary for the owner is at the top of `MORNING_REPORT.md`.)

## Parts
| Where | File | Job |
|---|---|---|
| ops box | `server/src/resident/workstation/main.ts` -> `release/workstation.mjs` | the worker: HTTP on 127.0.0.1:8791, bearer token, one action at a time |
| ops box | `workstation/browser.ts`, `chromium.ts` | the reader (no JavaScript) and real headless Chromium |
| ops box | `workstation/tools.ts` | search (Bing RSS + Wikipedia), wiki, RSS/Atom, weather/ISS/space/news/HN |
| ops box | `workstation/policy.ts`, `net.ts`, `proxy.ts` | address policy, safe GET, the egress proxy Chromium must use |
| ops box | `ops/workstation/landlock-exec.py` | the Landlock sandbox launcher (no root) |
| ops box | `ops/workstation/run.sh`, `tunnel.sh`, `provision.sh` | start/stop under systemd --user limits; reverse ssh tunnel to the server; give the server the address + token |
| Resident (ops box since 2026-12-10; was vpn2) | `workstation/client.ts` (`Workstation`, `RemoteWorkstation`, `WorkstationWeb`) | the Resident's side: actions, approvals, drafts/outbox, notes into memory |
| server | `outside/approvals.ts` kinds `workstation`, `draft` | owner approvals (never "always allow") |

## Layers of safety
1. **Address policy** (worker and proxy): only http/https on ports 80/443; every address a name resolves to must be public; the connection goes to the address that was checked; redirects re-checked; refused: private/loopback/link-local/CGNAT/multicast, this box's own addresses, vpn2 (198.13.43.133), adult/gambling/crypto, CAPTCHA pages.
2. **Landlock**: the worker and the browser can only see `/usr`, `/lib*`, `/etc`, `/proc`, `/sys`, `/dev`, node, Playwright and fonts (read-only) and their own folder `~/workstation` (read-write). TCP connect only to 80/443/53 and the local proxy port; bind only to the worker/proxy ports. `~/.ssh`, `~/.claude`, `~/.ntfy-topic`, `~/.git-credentials`, `~/.resident-ws-token`, the repo are invisible. Known gap: UDP.
3. **Secrets**: the worker token is read from stdin (`< ~/.resident-ws-token`), deleted from the environment, never in a file the browser can read. `env -i` starts the process with a clean environment. At start the worker checks what credentials its own account can still read and refuses Chromium if any.
4. **Untrusted text**: page text is screened in the worker and again in the Resident, instruction-like sentences are dropped, and the model only ever sees it inside `<web_page untrusted="true">`.
5. **Approval tiers**: reading is automatic; click on submit-like buttons, form submit, risky downloads need a single-use token issued with a screenshot and approved in the panel; drafts go to the Outbox on Approve; passwords/cards/CAPTCHAs/money/impersonation are refused in code.
6. **Limits and switches**: 20 actions/minute, 1500/day, 25 s per action, 50 MB workspace; cgroup limits 2 GB / 150% CPU / 300 tasks; STOP file, panel Freeze, global kill, Tools switch.

## Operating it
```
ops/workstation/run.sh start|stop|status|ensure|logs|freeze|resume
ops/workstation/tunnel.sh start|stop|status|ensure     # reverse tunnel to the server
ops/workstation/provision.sh                            # one time: writes URL + token into the server's env file (never prints them)
ops/tunnel-watch.sh start|status|once                   # public-link watcher (ntfy on change)
```
`WS_MODE_FORCED=1 WS_MODE=fetch ops/workstation/run.sh start` forces the reader. Without Landlock support the worker falls back to the reader automatically.

## Tests
`server/test/workstation-net.test.ts`, `workstation-worker.test.ts`, `workstation-client.test.ts` (fake browser, fake web, approval flow, kill switch, injection, drafts, curiosity habit, 6-day soak). Real Chromium: `npx tsx server/src/resident/workstation/chromium-check.ts` (from `server/`).

## The machine (a real computer of its own, no root)

The owner asked for "the functionality of a person with a computer": install software, run servers, build and host small projects, keep files, run scheduled jobs.

**Options looked at** (on the ops box, user `ops`, no root, kernel 7.0):
- *Rootless container with root inside (podman, bubblewrap, user namespaces):* not installed, and the kernel's AppArmor policy blocks unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns = 1`). Not possible without the owner.
- *proot (fake root with ptrace) plus a downloaded Alpine/Ubuntu root filesystem:* would give `apt`/`apk` as "root". It needs a prebuilt third-party binary fetched from the internet; the safety layer in this environment refused that download, so I did **not** do it. If the owner wants it, it is a one-time approval and a small addition (the machine already isolates by folder, so proot would only add the fake-root feel).
- *A container or VM on vpn2:* vpn2 also runs the owner's VPN, firewall and sshd. Putting an AI-controlled machine next to those is a worse risk than anything on the ops box. Not chosen.
- **Chosen: a plain user account locked in by Landlock, with software installed in user space.** The Landlock sandbox (same mechanism as the browser) lets the shell see only its own folder (read-write) and the system libraries (read-only). Software is installed without root by asking `apt` what is missing, downloading the signed `.deb` files through the policy proxy and unpacking them into the machine's own folder (`apt-get -s`, `apt-get download`, `dpkg-deb -x`); `npm -g` and `pip --user` install into its home. Tested for real: `jq`, `tree`, `python3-pip`, `gcc` + `make` (a C program compiled and ran), `requests`.

**What is inside** (`server/src/resident/workstation/machine.ts`): a persistent home (`~/workstation/machine/home`), a user-space system layer (`.../root`), a terminal (`sh`, with a time limit and capped output), background jobs with logs (`bg`, `jobs`, `log`, `stop`; at most 4), a file editor (`put`, `cat`, `ls`, `edit`), git and curl (from the host), scheduled jobs it controls (`cron`, at most 5, never more often than every 10 minutes), snapshots and a one-command reset (`snapshot`, `restore`, Computer tab "Reset"), and its own web page: files under `site/` are served at `/its-site/` (html, css, images only, no scripts, CSP sandbox, and an "this page was made by an AI" ribbon on every page).

**What it cannot reach:** the owner's files, the repo, the Resident's database and keys, the worker's own files (token, STOP file, logs), `/proc` of other processes (tested: `Permission denied`), localhost services, and any private address or the VPN server. The shell has no environment from the worker (tested: no keys or tokens appear in `env`).

**Network:** the shell can only open TCP connections to a second policy proxy (Landlock `--connect <port>`). That proxy applies the owner's **allowed-sites list**: package registries and code hosts by default (Ubuntu archives, PyPI, npm, GitHub, crates.io, Go proxy, Wikipedia); the owner adds or removes sites on the Computer tab, or turns on "any public site" (still never private addresses or this server). Everything is logged. Known limit: Landlock does not filter UDP, so a hijacked process could in theory send UDP packets; it has nothing secret to send.

**Accounts and the outside world** are unchanged: creating an account, submitting a form, posting or sending anything is a Tier 1 action that waits for the owner's tap (drafts go to the Outbox). The machine has no credentials of any kind, so `git push` or API posts to a site cannot succeed unless the owner adds the site *and* the Resident has been given a credential, which nothing does automatically. A free mailbox is **not** set up: every free mail provider needs a phone number or a CAPTCHA, which is exactly what the rules forbid.

**Owner controls (Computer tab in the panel):** STOP EVERYTHING NOW (kills all jobs and refuses new commands), allowed sites with toggles, snapshot and reset, a "what my computer can do now" card, the activity log.

## Round 2 additions: accounts, a lasting browser, a lasting "root"

**A browser that remembers (live).** The Resident's own Chromium now keeps one profile folder (`$WS_HOME/browser-profile`, inside the sandbox, mode 700) so cookies and logins for sites the owner approved last between restarts. The shell part of the machine cannot read that folder (it only sees `home`, `root`, `tmp`). Set `WS_PROFILE=throwaway` in the worker environment to go back to a fresh profile each run.

**Sign-up proposals (live).** The Resident asks with `request_account` (site, reason, handle). The owner sees one approval card in the panel saying exactly: the username (it always contains `ai` or `bot`), the display name (`Name (an AI)`), the bio (says it is an AI), and the reason. Nothing happens until the owner taps yes. Then the Resident's browser opens the site's sign-up page, types the username, display name, bio and a random password taken from the encrypted vault, and presses sign-up. It stops, creates nothing and tells the owner if it meets a CAPTCHA, a phone-number or SMS step, an email-verification wall, a payment or card field, or a page that asks it to prove it is human. No CAPTCHA solving, no phone tricks, no impersonation. Tests: `server/test/resident-wscomputer.test.ts`.

**Secret store (live).** `outside/vault.ts`: AES-256-GCM, key derived (scrypt) from `RESIDENT_VAULT_KEY` in `resident.env` (mode 600), stored as ciphertext in the Resident's database. Passwords are never in prompts, logs, the API, git or the machine; the only way out is the bridge that types them into a password field in the browser (the `vault` flag on the `type` action, which only the server can set; the model's own `type` action cannot, and card/CVV/ID/one-time-code fields are refused even for the vault).

**Fake root (waiting for the owner).** The owner approved `proot`. The box's safety layer refused my attempt to download it, so I did not work around it. The owner can run one command: `ops/workstation/install-proot.sh` (pinned to proot v5.5.0 from the project's own release page, SHA-256 checked against the release's `SHA256SUMS`, installed into the Resident's own `bin` folder, nothing else touched). After that I switch the machine's shell to `proot -0` over its own root folder and test it before announcing it.

**A container on vpn2 (not built, on purpose).** vpn2 has root, but it also holds the owner's VPN, firewall and SSH. I cannot prove from here that a container there would be isolated from them (rootless container tooling is not installed, installing it needs root changes on the VPN machine, and a wrong network or mount setting would expose the VPN keys), so I did not build it. Design if the owner ever wants it: a new unprivileged user with no sudo, rootless Podman with `--network none` plus a single proxy socket to the allowed-sites proxy, no host mounts, `--memory`, `--cpus`, `--pids-limit` and a disk quota, a separate firewall rule only for that user's UID, and a proof step that fails the install unless the container cannot read `/root`, `/etc/xray`, `/etc/ssh` or the Resident's env file. The ops box already gives the same isolation with Landlock, which is why it is the live option.
