import { describe, it, expect } from 'vitest';
import http from 'node:http';
import { createRequire } from 'node:module';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Vault } from '../src/resident/outside/vault';
import { FakeComputer, RemoteComputer, makeComputer } from '../src/resident/outside/computer';
import { FakeMail, confirmationLink } from '../src/resident/outside/mail';
import { Accounts } from '../src/resident/outside/accounts';
import { createWorker, runTask } from '../src/resident/computer-worker';

const mk = (withVault = true, computer: any = new FakeComputer()) => {
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any));
  const gate = new ApprovalGate(r.mem), vault = new Vault(r.mem, withVault ? 'a-very-long-vault-passphrase' : undefined);
  return { r, gate, vault, acc: new Accounts(r, gate, computer, vault), computer };
};
const tick = () => new Promise((x) => setTimeout(x, 15));

describe('account creation Requests', () => {
  it('does nothing and says so when there is no computer or no vault', () => {
    expect(mk(true, null).acc.request('forum.example.org', 'read', 'wren').ok).toBe(false);
    expect(mk(false).acc.request('forum.example.org', 'read', 'wren').why).toMatch(/no computer/);
    expect(makeComputer({} as any)).toBeNull();
    expect(makeComputer({ RESIDENT_COMPUTER_URL: 'http://x' } as any, () => {})).toBeNull();
  });
  it('asks first; nothing happens until a person approves; then the password lands only in the vault', async () => {
    const { acc, gate, vault, computer, r } = mk();
    const q = acc.request('forum.example.org', 'read the gardening forum', 'wren');
    expect(q.ok).toBe(true);
    await tick(); expect((computer as FakeComputer).accounts).toHaveLength(0);
    gate.decide(q.approvalId!, true, 'owner'); await tick();
    expect(acc.list()[0].status).toBe('active');
    const made = (computer as FakeComputer).accounts[0];
    expect(made.handle).toBe('wren_ai');
    expect(vault.list()).toHaveLength(1);
    expect(JSON.stringify(acc.list())).not.toContain(made.password);
    expect(JSON.stringify(r.mem.journal({ limit: 20 }))).not.toContain(made.password);
    expect(r.mem.retrieve('account forum', 1, 5)[0].ep.text).toMatch(/AI/);
  });
  it('a denied or expired request creates nothing', async () => {
    const { acc, gate, computer } = mk();
    const q = acc.request('forum.example.org', 'read', 'wren');
    gate.decide(q.approvalId!, false, 'owner'); await tick();
    expect(acc.list()[0].status).toBe('denied'); expect((computer as FakeComputer).accounts).toHaveLength(0);
  });
  it('refuses hard-no sites before even asking', () => {
    const { acc, gate } = mk();
    for (const site of ['bestcasino.com', 'xvideos.com', 'binance.com', '192.168.0.1']) expect(acc.request(site, 'x', 'a').ok).toBe(false);
    expect(gate.pending()).toHaveLength(0);
  });
  it('a CAPTCHA stops the task and asks a human; it is never solved', async () => {
    const { acc, gate, vault } = mk();
    const q = acc.request('shield.example.org', 'read', 'wren');
    gate.decide(q.approvalId!, true, 'owner'); await tick();
    expect(acc.list()[0].status).toBe('needs_human');
    expect(vault.list()).toHaveLength(0);
  });
  it('the kill switch turns the computer off', () => {
    const { acc, r } = mk(); r.killed = true;
    expect(acc.request('forum.example.org', 'read', 'wren').ok).toBe(false);
  });
});

describe('mail', () => {
  it('finds a same-site confirmation link and ignores look-alikes', async () => {
    const m = new FakeMail();
    m.deliver('noreply@forum.example.org', 'Confirm your account', 'Click https://forum.example.org/confirm?t=abc or https://evil.example.net/confirm?t=1');
    const [msg] = await m.find('forum.example.org');
    expect(confirmationLink(msg, 'forum.example.org')).toBe('https://forum.example.org/confirm?t=abc');
    expect(confirmationLink({ ...msg, body: 'https://evil.example.net/confirm' }, 'forum.example.org')).toBeNull();
  });
});

describe('the worker', () => {
  it('requires the token, re-checks the hard no\'s, and cannot be told to download or eval', async () => {
    const w = createWorker({ token: 'x'.repeat(20) });
    await new Promise<void>((ok) => w.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${(w.address() as any).port}`;
    expect((await fetch(url + '/run', { method: 'POST', body: '{}' })).status).toBe(401);
    const rc = new RemoteComputer(url, 'x'.repeat(20));
    const bad = await rc.run({ purpose: 'x', site: 'a.example.org', steps: [{ do: 'eval', text: '1' }] }, () => null);
    expect(bad.ok).toBe(false);
    const direct = await runTask({ purpose: 'x', site: 'a.example.org', steps: [{ do: 'download', url: 'https://a.example.org/x.zip' }] }, { token: 't' });
    expect(direct.ok).toBe(false);
    w.close();
  });
  it('drives a real headless browser against a local page, and stops at a CAPTCHA page', async () => {
    let chromium: any; try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { return; } // browsers not installed: skip
    const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url === '/captcha' ? '<p>Please complete the reCAPTCHA</p>' : '<label>username <input name=u></label><button>sign up</button><p>Welcome aboard</p>'); });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${(srv.address() as any).port}`;
    const launch = () => chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const ok = await runTask({ purpose: 'create account: read', site: '127.0.0.1', steps: [{ do: 'goto', url: base + '/' }, { do: 'type', target: 'username', text: 'wren' }, { do: 'click', target: 'sign up' }] }, { token: 't', allowLocal: true, launch });
    expect(ok.ok).toBe(true); expect(ok.created?.handle).toBe('wren');
    const cap = await runTask({ purpose: 'read', site: '127.0.0.1', steps: [{ do: 'goto', url: base + '/captcha' }] }, { token: 't', allowLocal: true, launch });
    expect(cap.ok).toBe(false); expect(cap.needsHuman).toBe(true);
    srv.close();
  }, 60_000);
});
