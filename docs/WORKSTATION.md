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
