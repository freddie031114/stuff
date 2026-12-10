import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { Memory } from '../src/resident/memory';

const root = path.resolve(__dirname, '../..');
const scripts = fs.readdirSync(path.join(root, 'deploy')).filter((f) => f.endsWith('.sh'));
const has = (c: string) => spawnSync('sh', ['-c', `command -v ${c}`]).status === 0;
/** code lines only: no comments and no heredoc text */
const code = (f: string) => { const out: string[] = []; let end = ''; for (const l of fs.readFileSync(path.join(root, 'deploy', f), 'utf8').split('\n')) { if (end) { if (l.trim() === end) end = ''; continue; } if (/^\s*#/.test(l)) continue; out.push(l); const m = /<<-?\s*'?(\w+)'?/.exec(l); if (m) end = m[1]; } return out; };

describe('deploy scripts', () => {
  it('has the full set', () => { for (const s of ['install.sh', 'update.sh', 'uninstall.sh', 'status.sh', 'backup.sh', 'emergency-stop.sh', 'install-computer.sh']) expect(scripts).toContain(s); });
  it.skipIf(!has('shellcheck'))('passes shellcheck', () => { const r = spawnSync('shellcheck', ['-x', ...scripts.map((s) => path.join(root, 'deploy', s))], { encoding: 'utf8' }); expect(r.stdout + r.stderr).toBe(''); });
  it('all parse as bash', () => { for (const s of scripts) expect(spawnSync('bash', ['-n', path.join(root, 'deploy', s)]).status, s).toBe(0); });
  it('dry-run plan: limits, private port, own Node, and no root needed to read it', () => {
    const out = execFileSync('bash', [path.join(root, 'deploy/install.sh')], { env: { ...process.env, DRY_RUN: '1', RESIDENT_PORT: '8088' }, encoding: 'utf8' });
    for (const need of ['Restart=always', 'MemoryMax=450M', 'CPUQuota=60%', 'Nice=10', 'OOMScoreAdjust=500', 'HOST=127.0.0.1', 'User=resident', '/opt/resident/node', 'NoNewPrivileges=true']) expect(out, need).toContain(need);
    expect(out).toMatch(/Swap looks fine|Adding a 2 GB swap/);
    expect(out).toContain('Your VPN was not touched');
  });
  it('never touches the VPN, the firewall or SSH (checked in the code, not the comments)', () => {
    for (const s of scripts) {
      for (const l of code(s)) {
        if (/pgrep|say |warn |die |echo |printf|read -r|Description|cat <</.test(l)) continue;
        expect(l, `${s}: ${l}`).not.toMatch(/\b(ufw|iptables|ip6tables|nft|firewall-cmd|sshd|ssh_config)\b/);
        expect(l, `${s}: ${l}`).not.toMatch(/(xray|v2ray|x-ui|wireguard|wg-quick|openvpn|sing-box)/i);
      }
      for (const l of code(s).filter((x) => /systemctl/.test(x) && !/(command -v|die |warn )/.test(x))) expect(l, `${s}: ${l}`).toMatch(/resident|daemon-reload|is-active|is-enabled/);
    }
  });
  it('picks another port when the wanted one is busy, and only looks at what is listening', async () => {
    const srv = net.createServer(); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    const p = (srv.address() as net.AddressInfo).port;
    const out = await new Promise<string>((ok, bad) => { const c = require('node:child_process').spawn('bash', [path.join(root, 'deploy/install.sh')], { env: { ...process.env, DRY_RUN: '1', RESIDENT_PORT: String(p) } }); let b = ''; c.stdout.on('data', (d: Buffer) => (b += d)); c.stderr.on('data', (d: Buffer) => (b += d)); c.on('close', () => ok(b)); c.on('error', bad); });
    srv.close();
    expect(out).toMatch(new RegExp(`using ${p + 1} instead|using ${p + 2} instead`));
  });
  it('the computer installer refuses to share a box with a VPN and needs 2 GB', () => {
    const s = fs.readFileSync(path.join(root, 'deploy/install-computer.sh'), 'utf8');
    expect(s).toMatch(/pgrep -a 'xray\|v2ray/); expect(s).toMatch(/SEPARATE machine/); expect(s).toMatch(/-ge 1800/);
  });
  it('the backup script makes a restorable online copy and keeps only the newest 7', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
    fs.mkdirSync(path.join(base, 'data/self'), { recursive: true }); fs.mkdirSync(path.join(base, 'backups'));
    fs.symlinkSync(root, path.join(base, 'app')); // so node can resolve better-sqlite3 from the repo
    const m = new Memory(path.join(base, 'data/resident.db')); m.saveState('hello', { ok: 1 }, 5);
    fs.writeFileSync(path.join(base, 'data/self/v0001.md'), '# me');
    for (let i = 1; i <= 9; i++) { const f = path.join(base, 'backups', `resident-2020010${i}-000000.db.gz`); fs.writeFileSync(f, 'old'); const t = new Date(2020, 0, i); fs.utimesSync(f, t, t); }
    const out = execFileSync('bash', [path.join(root, 'deploy/backup.sh')], { env: { ...process.env, RESIDENT_BASE: base, RESIDENT_NODE: process.execPath }, encoding: 'utf8' });
    expect(out).toMatch(/backup ok/);
    const kept = fs.readdirSync(path.join(base, 'backups')).filter((f) => f.endsWith('.db.gz'));
    expect(kept).toHaveLength(7);
    const newest = kept.sort().filter((f) => !f.startsWith('resident-2020')).pop()!;
    execFileSync('sh', ['-c', `gunzip -c ${path.join(base, 'backups', newest)} > ${path.join(base, 'restored.db')}`]);
    expect(new Memory(path.join(base, 'restored.db')).loadState('hello')).toEqual({ ok: 1 });
    expect(fs.readdirSync(path.join(base, 'backups')).some((f) => f.startsWith('self-'))).toBe(true);
    m.close();
  });
});
