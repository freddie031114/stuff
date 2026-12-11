import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Machine } from '../src/resident/workstation/machine';

const proot = path.join(os.homedir(), 'workstation/bin/proot');
const ll = path.join(os.homedir(), 'workstation/bin/landlock-exec.py');
const real = fs.existsSync(proot) && fs.existsSync(ll);

describe('fake root: bind-mounts of installed packages', () => {
  it('shows the machine\'s own /usr/share/<pkg> only where the host has nothing of that name', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mach-b-')); const seen: string[][] = [];
    const m = new Machine({ dir: d, fakeRoot: '/opt/x/proot', confine: (a) => { seen.push(a); return ['/bin/true']; } });
    try {
      fs.mkdirSync(path.join(d, 'root/usr/share/zz-newpkg'), { recursive: true });
      fs.mkdirSync(path.join(d, 'root/usr/share/doc'), { recursive: true }); // exists on the host: must NOT be shadowed
      await m.sh('true');
      const a = seen[seen.length - 1].join(' ');
      expect(a).toContain(`-b ${path.join(d, 'root/usr/share/zz-newpkg')}:/usr/share/zz-newpkg`);
      expect(a).not.toContain(':/usr/share/doc');
    } finally { m.killAll(); fs.rmSync(d, { recursive: true, force: true }); }
  });
});

// The real thing: proot + Landlock, as the worker runs it. Skipped where proot is not installed.
describe.skipIf(!real)('fake root inside the real sandbox (guards)', () => {
  const mk = (dir: string) => new Machine({
    dir, fakeRoot: proot,
    confine: (argv, d) => ['/usr/bin/python3', ll, ...['/usr', '/lib', '/lib64', '/bin', '/sbin', '/etc', '/var/lib/apt', '/var/lib/dpkg', path.dirname(proot)].flatMap((x) => ['--ro', x]), '--rw', '/dev', ...[d.home, d.root, d.tmp].flatMap((x) => ['--rw', x]), '--', ...argv],
  });
  it('is uid 0 inside, but cannot read the owner\'s home, env files, tokens, /proc or other runtime dirs', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mach-r-')); const m = mk(d);
    const secret = path.join(os.homedir(), '.resident-ws-token');
    try {
      const r = await m.sh(`id -u; ls ${os.homedir()} 2>&1 | head -1; cat ${secret} 2>&1 | head -1; cat /etc/resident/resident.env 2>&1 | head -1; ls /proc 2>&1 | head -1; ls /run 2>&1 | head -1; ls ${os.homedir()}/.ssh 2>&1 | head -1; echo done`, 30);
      expect(r.text).toMatch(/^0\b/);
      const denied = ((r.text ?? '').match(/Permission denied|No such file/g) ?? []).length;
      expect(denied).toBeGreaterThanOrEqual(6);
      expect(r.text).not.toMatch(/AIza|ghp_|ntfy|BEGIN/);
      // it can write in its own root and home
      const w = await m.sh('echo hi > $MACHINE_ROOT/x.txt && cat $MACHINE_ROOT/x.txt', 10);
      expect(w.text).toContain('hi');
    } finally { m.killAll(); fs.rmSync(d, { recursive: true, force: true }); }
  }, 60_000);
  it('cannot write anywhere outside its own folders', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mach-w-')); const m = mk(d);
    try {
      const r = await m.sh(`touch /usr/oops 2>&1 | head -1; touch ${os.homedir()}/oops 2>&1 | head -1; touch /etc/oops 2>&1 | head -1`, 20);
      expect(fs.existsSync('/usr/oops') || fs.existsSync('/etc/oops') || fs.existsSync(path.join(os.homedir(), 'oops'))).toBe(false);
      expect(r.text).toMatch(/denied|Read-only|No such/i);
    } finally { m.killAll(); fs.rmSync(d, { recursive: true, force: true }); }
  }, 60_000);
});
