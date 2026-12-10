# Performance and footprint

Target: a ~1 GB RAM Vultr box that also runs a VPN, which must never be disturbed.

## Measured (this build, release bundle, mock mind)

| Thing | Measured | Limit set by the installer |
|---|---|---|
| Resident memory (RSS) of `node server.mjs`, steady state | **≈ 96 MB** (96 → 97 MB over 20 s at accelerated speed) | `MemoryMax=450M`, `--max-old-space-size=320` |
| CPU while running at 3,000× life speed | 13 % at start, settling to ≈ 3 % | `CPUQuota=60%`, `Nice=10` |
| CPU at the default speed (one tick every 150 s) | effectively idle between heartbeats | |
| Release size | server bundle ≈ 4.1 MB, client ≈ 0.76 MB | |
| Headless 30-day life (≈ 4,300 ticks, 983 mind calls, mock) | ≈ 3.5 s | |
| 5,000-tick soak with visitors and all fake services (test) | ≈ 6 s | |
| Saved world JSON after 5,000 ticks | < 600 KB (asserted) | |
| Database growth | episodes are capped (< 4,500) by consolidation; the rest is journal, changes, call log | |

Measured on a 16 GB build container, not on the real 1 GB box; the Resident's memory use does not scale with the host. Real-model mode adds a few MB of
HTTP buffers. Discord adds the discord.js client (≈ 40–60 MB while connected); keep an eye on `status.sh` after enabling it.

## Why it is small

- One process, one SQLite file in WAL mode, no Redis, no workers, no image processing.
- The server bundle excludes the browser. Playwright runs only on the optional second machine.
- The world is 56 × 56 tiles; the saved state stores only *changes* from the seeded world plus one snapshot per day.
- The client renders with plain three.js and merged geometry: it is a few hundred draw calls on a phone.

## How the VPN is protected

- A **private Node** under `/opt/resident/node`: the system Node (which a VPN panel may rely on) is never upgraded or replaced.
- The service is `Nice=10`, `CPUQuota=60%`, `MemoryMax=450M`, `OOMScoreAdjust=500` (the kernel kills the Resident before the VPN in a memory crunch) and `Restart=always`.
- 2 GB swap with `vm.swappiness=10` (a private sysctl file) so a spike goes to disk instead of killing a neighbour.
- No firewall, SSH, DNS or network-interface changes. Port 8088 (or the next free one) on **127.0.0.1** only. The installer only *looks* at which ports are in use.
- Nightly backups run at `Nice=15` and use SQLite's online-backup API (no locking the live database).

## How to check

`/opt/resident/bin/status.sh` prints memory, swap, uptime, health, the DB size, the last backup and which ports are in use.
`systemctl show resident -p MemoryCurrent -p MemoryPeak` shows the service's own accounting.

## If memory ever gets tight

1. Turn off Discord (remove the token) to save ~50 MB.
2. Lower `MemoryMax` is not the answer; raise swap or reduce `RESIDENT_LIFE_SPEED` (fewer ticks per second means less work).
3. `RESIDENT_HEARTBEAT_SECONDS=300` halves the number of model calls and the per-call buffering.
