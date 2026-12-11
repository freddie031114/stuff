import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

/**
 * The Resident's machine: a persistent home folder it can run commands in, install software into, keep servers and scheduled jobs on,
 * and publish a small web page from. It is a PLAIN user account inside a kernel sandbox (Landlock), not root:
 *   - files: only its own folder (read-write) and the system libraries (read-only). Nothing of the owner's, no secrets, no worker files.
 *   - network: TCP only to a policy proxy that applies the owner's "allowed sites" list (package registries and code hosts by default).
 *   - limits: output caps, time limits, a handful of background jobs, a disk quota, a kill switch.
 * The sandbox is added by `confine` (see ops/workstation/landlock-exec.py); tests pass their own.
 */
export interface MachineOpts {
  dir: string;
  /** wraps a command line so it runs inside the sandbox; the identity function in tests */
  /** path to the official `proot`: commands then run as a pretend root (uid 0) inside the same Landlock sandbox; `sudo`, `apt` and `apt-get` shims make installs work */
  fakeRoot?: string;
  confine?: (argv: string[], dirs: { home: string; root: string; tmp: string }) => string[];
  proxyPort?: number;
  now?: () => number;
  quotaBytes?: number;
  /** extra directories for PATH (e.g. the node install) */
  pathExtra?: string[];
  maxJobs?: number;
}
export interface Job { id: string; cmd: string; startedAt: number; endedAt?: number; code?: number | null; pid?: number; cron?: string }
export interface CronEntry { id: string; cmd: string; everyMin: number; last: number }
export interface Result { ok: boolean; text?: string; error?: string; code?: number | null; job?: string }
const MAX_OUT = 12_000;
const PKG = /^[a-z0-9][a-z0-9+.\-_:=@/]{0,60}$/i;
const SITE_TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon' };

export class Machine {
  readonly home: string; readonly root: string; readonly tmp: string; private jobsDir: string; private snapDir: string; private stateFile: string;
  jobs = new Map<string, Job & { child?: ChildProcess }>();
  cron: CronEntry[] = [];
  private seq = 1;
  private now: () => number;
  private killed = false;
  private timer: NodeJS.Timeout | null = null;
  constructor(private o: MachineOpts) {
    this.now = o.now ?? Date.now;
    const d = o.dir;
    this.home = path.join(d, 'home'); this.root = path.join(d, 'root'); this.tmp = path.join(d, 'tmp'); this.jobsDir = path.join(d, 'jobs'); this.snapDir = path.join(d, 'snapshots'); this.stateFile = path.join(d, 'state.json');
    for (const x of [this.home, this.root, this.tmp, this.jobsDir, this.snapDir, path.join(this.home, 'site')]) fs.mkdirSync(x, { recursive: true });
    if (o.fakeRoot) this.writeShims();
    try { const s = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); this.cron = s.cron ?? []; this.seq = s.seq ?? 1; } catch { /* first start */ }
  }
  /** `sudo` just runs the command (we are already the pretend root); `apt`/`apt-get install` fetches signed .deb files through the policy proxy and unpacks them into the machine's own root folder */
  private writeShims() {
    const bin = path.join(this.home, '.local/bin'); fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'sudo'), '#!/bin/bash\nwhile [ "${1:-}" != "" ] && [ "${1#-}" != "$1" ]; do shift; done\nexec "$@"\n', { mode: 0o755 });
    const apt = `#!/bin/bash
# apt inside the Resident's machine: installs work, files land in the machine's own root folder (not the host)
cmd="\${1:-}"; shift || true
case "$cmd" in
  install)
    pk=(); for a in "$@"; do case "$a" in -*) ;; *) pk+=("$a");; esac; done
    [ \${#pk[@]} -gt 0 ] && [ \${#pk[@]} -le 8 ] || { echo "give 1 to 8 package names"; exit 1; }
    for a in "\${pk[@]}"; do [[ "$a" =~ ^[a-zA-Z0-9][a-zA-Z0-9+.:_-]{0,60}$ ]] || { echo "bad package name: $a"; exit 1; }; done
    set -e; mkdir -p "$TMPDIR/debs"; cd "$TMPDIR/debs"
    want=$(/usr/bin/apt-get -s -o Debug::NoLocking=1 install --no-install-recommends -y "\${pk[@]}" 2>/dev/null | awk '/^Inst /{print $2}')
    [ -n "$want" ] || { echo "nothing new to install (already present, or not found)"; exit 0; }
    echo "fetching: $want"
    /usr/bin/apt-get -o Debug::NoLocking=1 -o Acquire::http::Proxy="$http_proxy" download $want >/dev/null
    for f in *.deb; do /usr/bin/dpkg-deb --fsys-tarfile "$f" | /usr/bin/tar -x -C "$MACHINE_ROOT" --no-same-owner; done; rm -f ./*.deb
    echo "installed into the machine: $want";;
  update|upgrade|dist-upgrade|clean|autoclean|autoremove) echo "ok (nothing to do: the package lists are the system's and your packages live in your own root folder)";;
  *) echo "only 'install' is supported in this machine"; exit 1;;
esac
`;
    for (const n of ['apt', 'apt-get']) fs.writeFileSync(path.join(bin, n), apt, { mode: 0o755 });
  }
  private save() { try { fs.writeFileSync(this.stateFile, JSON.stringify({ cron: this.cron, seq: this.seq })); } catch { /* best effort */ } }

  // ------------------------------------------------------------------ the environment a command sees: nothing from the worker
  env(): Record<string, string> {
    const p = this.o.proxyPort ? `http://127.0.0.1:${this.o.proxyPort}` : '';
    const lib = path.join(this.root, 'usr/lib/x86_64-linux-gnu');
    const e: Record<string, string> = {
      HOME: this.home, USER: 'kami', LOGNAME: 'kami', SHELL: '/bin/bash', LANG: 'C.UTF-8', TERM: 'xterm', TMPDIR: this.tmp,
      PATH: [path.join(this.home, '.local/bin'), path.join(this.root, 'usr/bin'), path.join(this.root, 'usr/sbin'), path.join(this.root, 'usr/games'), ...(this.o.pathExtra ?? []), '/usr/local/bin', '/usr/bin', '/bin'].join(':'),
      LD_LIBRARY_PATH: `${lib}:${path.join(this.root, 'usr/lib')}`,
      PYTHONUSERBASE: path.join(this.home, '.local'), PYTHONPATH: path.join(this.root, 'usr/lib/python3/dist-packages'), NPM_CONFIG_PREFIX: path.join(this.home, '.local'), NPM_CONFIG_CACHE: path.join(this.tmp, 'npm'), PIP_CACHE_DIR: path.join(this.tmp, 'pip'),
      XDG_CONFIG_HOME: path.join(this.home, '.config'), XDG_DATA_HOME: path.join(this.home, '.local/share'), XDG_CACHE_HOME: path.join(this.tmp, 'cache'),
      PIP_BREAK_SYSTEM_PACKAGES: '1', PIP_ROOT_USER_ACTION: 'ignore', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
    };
    e.MACHINE_ROOT = this.root;
    if (this.o.fakeRoot) Object.assign(e, { USER: 'root', LOGNAME: 'root', PROOT_TMP_DIR: this.tmp });
    if (p) Object.assign(e, { http_proxy: p, https_proxy: p, HTTP_PROXY: p, HTTPS_PROXY: p, ALL_PROXY: p, no_proxy: '', NO_PROXY: '' });
    return e;
  }

  // ------------------------------------------------------------------ paths and files (always inside home)
  resolve(p: string): string {
    const rel = String(p ?? '').replace(/^~\/?/, '').replace(/^\/+/, '');
    if (!rel || rel.includes('\0') || rel.split('/').includes('..') || rel.length > 200) throw new Error('that path is not allowed');
    const full = path.join(this.home, rel);
    // a symlink inside home must not lead out of it
    let probe = full; while (!fs.existsSync(probe) && probe !== this.home) probe = path.dirname(probe);
    const real = fs.realpathSync(probe);
    if (real !== fs.realpathSync(this.home) && !real.startsWith(fs.realpathSync(this.home) + path.sep)) throw new Error('that path leaves the home folder');
    return full;
  }
  diskBytes(): number { const sz = (d: string): number => { let n = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); n += e.isDirectory() ? sz(f) : e.isSymbolicLink() ? 0 : fs.statSync(f).size; } } catch { /* vanished */ } return n; }; return sz(this.home) + sz(this.root); }
  private roomFor(bytes: number) { return this.diskBytes() + bytes <= (this.o.quotaBytes ?? 3_000_000_000); }
  put(p: string, text: string): Result {
    if (Buffer.byteLength(text) > 400_000) return { ok: false, error: 'that file is too big to write in one go (400 KB)' };
    if (!this.roomFor(Buffer.byteLength(text))) return { ok: false, error: 'the machine is out of disk space' };
    try { const f = this.resolve(p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return { ok: true, text: `wrote ${path.relative(this.home, f)} (${Buffer.byteLength(text)} bytes)` }; } catch (e) { return { ok: false, error: (e as Error).message }; }
  }
  cat(p: string): Result {
    try { const f = this.resolve(p); const st = fs.statSync(f); if (st.isDirectory()) return { ok: false, error: 'that is a folder; use ls' }; const b = fs.readFileSync(f); if (b.includes(0)) return { ok: false, error: 'that looks like a binary file' }; return { ok: true, text: b.toString('utf8').slice(0, 60_000) + (b.length > 60_000 ? '\n[cut: file is longer]' : '') }; } catch (e) { return { ok: false, error: (e as Error).message.replace(/ENOENT.*/, 'no such file') }; }
  }
  ls(p = '.'): Result {
    try { const f = p === '.' || p === '' ? this.home : this.resolve(p); const names = fs.readdirSync(f, { withFileTypes: true }).slice(0, 200).map((e) => (e.isDirectory() ? e.name + '/' : e.name)); return { ok: true, text: names.join('\n') || '(empty)' }; } catch (e) { return { ok: false, error: (e as Error).message.replace(/ENOENT.*/, 'no such folder') }; }
  }
  edit(p: string, oldText: string, newText: string): Result {
    try { const f = this.resolve(p); const t = fs.readFileSync(f, 'utf8'); const n = t.split(oldText).length - 1; if (!oldText || n !== 1) return { ok: false, error: n === 0 ? 'that text is not in the file' : 'that text appears more than once; include more around it' }; return this.put(p, t.replace(oldText, () => newText)); } catch (e) { return { ok: false, error: (e as Error).message.replace(/ENOENT.*/, 'no such file') }; }
  }

  // ------------------------------------------------------------------ commands
  private launch(cmd: string, logFd?: number): ChildProcess {
    const inner = this.o.fakeRoot ? [this.o.fakeRoot, '-0', ...this.rootBinds(), '-w', this.home, '/bin/bash', '-c', cmd] : ['/bin/bash', '-c', cmd];
    const argv = (this.o.confine ?? ((a) => a))(inner, { home: this.home, root: this.root, tmp: this.tmp });
    return spawn(argv[0], argv.slice(1), { cwd: this.home, env: this.env(), detached: true, stdio: logFd !== undefined ? ['ignore', logFd, logFd] : ['ignore', 'pipe', 'pipe'] });
  }
  /** installed packages expect their files under /usr/share/<pkg>, /usr/lib/<pkg>, /usr/games; show the machine's own copies there, but only where the host has nothing of that name (so the host's files are never shadowed) */
  private rootBinds(): string[] {
    const out: string[] = [];
    for (const d of ['usr/share', 'usr/lib', 'usr/libexec']) {
      let names: string[] = []; try { names = fs.readdirSync(path.join(this.root, d)); } catch { continue; }
      for (const n of names.slice(0, 200)) { if (!/^[\w.+-]+$/.test(n) || fs.existsSync(`/${d}/${n}`)) continue; out.push('-b', `${path.join(this.root, d, n)}:/${d}/${n}`); }
    }
    if (!fs.existsSync('/usr/games') && fs.existsSync(path.join(this.root, 'usr/games'))) out.push('-b', `${path.join(this.root, 'usr/games')}:/usr/games`);
    return out;
  }
  private running() { return [...this.jobs.values()].filter((j) => j.endedAt === undefined); }
  private guard(cmd: string): string | null {
    if (this.killed) return 'the machine is stopped by the owner';
    if (!cmd.trim() || cmd.length > 4000) return 'the command is empty or too long';
    return null;
  }
  /** run a command and wait for it (up to `secs`), returning what it printed. */
  async sh(cmd: string, secs = 60): Promise<Result> {
    const bad = this.guard(cmd); if (bad) return { ok: false, error: bad };
    if (!this.roomFor(0)) return { ok: false, error: 'the machine is out of disk space; delete something first' };
    const limit = Math.max(1, Math.min(300, Math.floor(secs))) * 1000;
    return new Promise((done) => {
      const c = this.launch(cmd); let out = '', over = false;
      const add = (b: Buffer) => { if (out.length < MAX_OUT * 3) out += b.toString('utf8'); else over = true; };
      c.stdout?.on('data', add); c.stderr?.on('data', add);
      const t = setTimeout(() => { try { process.kill(-c.pid!, 'SIGKILL'); } catch { /* gone */ } done({ ok: false, error: `stopped after ${limit / 1000}s`, text: this.trim(out, over) }); }, limit);
      c.on('error', (e) => { clearTimeout(t); done({ ok: false, error: `could not start (${e.message})` }); });
      c.on('close', (code) => { clearTimeout(t); try { process.kill(-c.pid!, 'SIGKILL'); } catch { /* nothing left */ } done({ ok: code === 0, code, text: this.trim(out, over), ...(code === 0 ? {} : { error: `exit code ${code}` }) }); });
    });
  }
  private trim(s: string, over: boolean) { const t = s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); return t.length > MAX_OUT ? `${t.slice(0, MAX_OUT / 3)}\n[… cut …]\n${t.slice(-MAX_OUT * 2 / 3)}` : over ? t + '\n[output cut]' : t; }

  /** start something that keeps running (a server, a long build); read it with log(), stop it with stop() */
  start(cmd: string, cronId?: string): Result {
    const bad = this.guard(cmd); if (bad) return { ok: false, error: bad };
    if (this.running().length >= (this.o.maxJobs ?? 4)) return { ok: false, error: `at most ${this.o.maxJobs ?? 4} things can run at once; stop one first` };
    const id = `j${this.seq++}`; this.save();
    const fd = fs.openSync(path.join(this.jobsDir, `${id}.log`), 'a');
    const job: Job & { child?: ChildProcess } = { id, cmd: cmd.slice(0, 200), startedAt: this.now(), ...(cronId ? { cron: cronId } : {}) };
    try {
      const c = this.launch(cmd, fd); job.child = c; job.pid = c.pid;
      c.on('close', (code) => { job.code = code; job.endedAt = this.now(); job.child = undefined; try { fs.closeSync(fd); } catch { /* closed */ } });
      c.on('error', () => { job.endedAt = this.now(); job.code = -1; });
      c.unref();
    } catch (e) { return { ok: false, error: (e as Error).message }; }
    this.jobs.set(id, job);
    if (this.jobs.size > 40) { const old = [...this.jobs.values()].find((j) => j.endedAt !== undefined); if (old) this.jobs.delete(old.id); }
    return { ok: true, job: id, text: `started ${id}` };
  }
  jobList(): string { return [...this.jobs.values()].map((j) => `${j.id} ${j.endedAt === undefined ? 'running' : `ended (${j.code})`} ${j.cron ? `[cron ${j.cron}] ` : ''}${j.cmd}`).join('\n') || 'nothing is running'; }
  log(id: string, tail = 4000): Result {
    if (!/^j\d+$/.test(id)) return { ok: false, error: 'no such job' };
    try { const t = fs.readFileSync(path.join(this.jobsDir, `${id}.log`), 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); return { ok: true, text: t.slice(-Math.min(tail, 12_000)) || '(no output yet)' }; } catch { return { ok: false, error: 'no such job' }; }
  }
  stop(id: string): Result {
    const j = this.jobs.get(id); if (!j) return { ok: false, error: 'no such job' };
    if (j.pid && j.endedAt === undefined) { try { process.kill(-j.pid, 'SIGKILL'); } catch { /* gone */ } }
    return { ok: true, text: `stopped ${id}` };
  }
  /** the big red button */
  killAll() { this.killed = true; for (const j of this.jobs.values()) if (j.pid && j.endedAt === undefined) { try { process.kill(-j.pid, 'SIGKILL'); } catch { /* gone */ } } }
  resume() { this.killed = false; }

  // ------------------------------------------------------------------ scheduled jobs it controls (cron-like, every 10 minutes at the soonest)
  cronSet(cmd: string, everyMin: number, id?: string): Result {
    const bad = this.guard(cmd); if (bad) return { ok: false, error: bad };
    const every = Math.max(10, Math.min(1440, Math.floor(everyMin) || 60));
    const ex = id ? this.cron.find((c) => c.id === id) : undefined;
    if (ex) { ex.cmd = cmd; ex.everyMin = every; this.save(); return { ok: true, text: `updated ${ex.id}: every ${every} min` }; }
    if (this.cron.length >= 5) return { ok: false, error: 'at most 5 scheduled jobs; remove one first' };
    const e = { id: `c${this.seq++}`, cmd, everyMin: every, last: this.now() }; this.cron.push(e); this.save();
    return { ok: true, text: `scheduled ${e.id}: every ${every} min: ${cmd.slice(0, 80)}` };
  }
  cronDel(id: string): Result { const n = this.cron.length; this.cron = this.cron.filter((c) => c.id !== id); this.save(); return n === this.cron.length ? { ok: false, error: 'no such scheduled job' } : { ok: true, text: `removed ${id}` }; }
  cronList(): string { return this.cron.map((c) => `${c.id} every ${c.everyMin} min: ${c.cmd.slice(0, 100)}`).join('\n') || 'no scheduled jobs'; }
  /** call about once a minute */
  tick() { if (this.killed) return; for (const c of this.cron) if (this.now() - c.last >= c.everyMin * 60_000) { c.last = this.now(); const r = this.start(c.cmd, c.id); if (!r.ok) c.last = this.now(); } this.save(); }
  startTimer() { if (!this.timer) { this.timer = setInterval(() => this.tick(), 60_000); this.timer.unref(); } }
  stopTimer() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  // ------------------------------------------------------------------ software
  async install(via: string, pkgs: string): Promise<Result> {
    const list = pkgs.split(/[\s,]+/).filter(Boolean);
    if (!list.length || list.length > 8 || !list.every((p) => PKG.test(p) && !p.startsWith('-'))) return { ok: false, error: 'give up to 8 plain package names' };
    const p = list.join(' ');
    if (via === 'apt') {
      // no root: ask apt what is missing, fetch those .deb files (signed archive, through the proxy) and unpack them into our own folder
      const cmd = `set -e; mkdir -p "$TMPDIR/debs" && cd "$TMPDIR/debs"; want=$(apt-get -s -o Debug::NoLocking=1 install --no-install-recommends -y ${p} 2>/dev/null | awk '/^Inst /{print $2}'); [ -n "$want" ] || { echo "nothing new to install (already present, or not found)"; exit 0; }; echo "fetching: $want"; apt-get -o Debug::NoLocking=1 ${this.o.proxyPort ? `-o Acquire::http::Proxy=http://127.0.0.1:${this.o.proxyPort}/` : ''} download $want >/dev/null; for f in *.deb; do dpkg-deb -x "$f" "${this.root}"; done; rm -f ./*.deb; echo installed into the machine: $want`;
      return this.sh(cmd, 240);
    }
    if (via === 'npm') return this.sh(`npm install -g --no-audit --no-fund ${p}`, 240);
    if (via === 'pip') return this.sh(`python3 -m pip install --user --disable-pip-version-check ${p}`, 240);
    return { ok: false, error: 'install via apt, npm or pip' };
  }

  // ------------------------------------------------------------------ snapshots and reset
  async snapshot(name: string): Promise<Result> {
    if (!/^[a-z0-9][a-z0-9_-]{0,24}$/i.test(name)) return { ok: false, error: 'snapshot names are short letters, numbers, - and _' };
    const have = fs.readdirSync(this.snapDir).filter((f) => f.endsWith('.tgz')).sort();
    if (have.length >= 3 && !have.includes(`${name}.tgz`)) return { ok: false, error: 'three snapshots already exist; restore or overwrite one' };
    const r = await this.run(['tar', '-czf', path.join(this.snapDir, `${name}.tgz`), '-C', path.dirname(this.home), 'home', 'root']);
    return r.ok ? { ok: true, text: `snapshot ${name} saved` } : r;
  }
  snapshots(): string[] { return fs.readdirSync(this.snapDir).filter((f) => f.endsWith('.tgz')).map((f) => f.replace(/\.tgz$/, '')); }
  async restore(name: string): Promise<Result> {
    if (!this.snapshots().includes(name)) return { ok: false, error: 'no such snapshot' };
    this.killAll(); this.resume();
    fs.rmSync(this.home, { recursive: true, force: true }); fs.rmSync(this.root, { recursive: true, force: true });
    const r = await this.run(['tar', '-xzf', path.join(this.snapDir, `${name}.tgz`), '-C', path.dirname(this.home)]);
    fs.mkdirSync(path.join(this.home, 'site'), { recursive: true }); fs.mkdirSync(this.root, { recursive: true });
    return r.ok ? { ok: true, text: `restored ${name}` } : r;
  }
  /** a clean machine again (a snapshot of the old state is kept first) */
  async reset(): Promise<Result> {
    const s = await this.snapshot('before-reset').catch(() => null);
    this.killAll(); this.resume();
    fs.rmSync(this.home, { recursive: true, force: true }); fs.rmSync(this.root, { recursive: true, force: true });
    fs.mkdirSync(path.join(this.home, 'site'), { recursive: true }); fs.mkdirSync(this.root, { recursive: true });
    this.cron = []; this.save();
    return { ok: true, text: s?.ok ? 'the machine is clean again (the old state is kept as the snapshot "before-reset")' : 'the machine is clean again' };
  }
  private run(argv: string[]): Promise<Result> {
    return new Promise((done) => { const c = spawn(argv[0], argv.slice(1), { stdio: 'ignore' }); c.on('error', (e) => done({ ok: false, error: e.message })); c.on('close', (code) => done(code === 0 ? { ok: true } : { ok: false, error: `${argv[0]} failed (${code})` })); });
  }

  // ------------------------------------------------------------------ its own web page: ~/site, served read-only with no scripts
  siteFile(urlPath: string): { file: string; type: string } | null {
    let rel = decodeURIComponent(urlPath.split('?')[0]).replace(/^\/+/, '');
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    if (rel.includes('..') || rel.includes('\0') || rel.split('/').some((s) => s.startsWith('.'))) return null;
    const ext = path.extname(rel).toLowerCase(); const type = SITE_TYPES[ext]; if (!type) return null;
    const f = path.join(this.home, 'site', rel);
    try { const real = fs.realpathSync(f); const base = fs.realpathSync(path.join(this.home, 'site')); if (!real.startsWith(base + path.sep) || fs.statSync(real).size > 2_000_000) return null; return { file: real, type }; } catch { return null; }
  }
  siteFiles(): string[] { const out: string[] = []; const walk = (d: string, pre: string) => { try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; if (e.isDirectory()) walk(path.join(d, e.name), `${pre}${e.name}/`); else out.push(pre + e.name); } } catch { /* none */ } }; walk(path.join(this.home, 'site'), ''); return out.slice(0, 50); }

  status() { return { running: this.running().length, cron: this.cron.length, diskMB: Math.round(this.diskBytes() / 1e6), snapshots: this.snapshots(), site: this.siteFiles(), stopped: this.killed, fakeRoot: !!this.o.fakeRoot }; }
}
