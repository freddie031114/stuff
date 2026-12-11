import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkstation, credentialExposure } from '../src/resident/workstation/worker';
import { FakeBrowser, FetchBrowser, extractLinks } from '../src/resident/workstation/browser';
import { ActionLimiter } from '../src/resident/workstation/policy';
import type { WsAction } from '../src/resident/workstation/types';

let dir: string, fb: FakeBrowser, ws: ReturnType<typeof createWorkstation>;
const mk = (extra: any = {}) => { fb = new FakeBrowser(); ws = createWorkstation({ token: 't'.repeat(30), browser: fb, workspace: dir, ...extra }); return ws; };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-')); mk(); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });
const act = (a: WsAction) => ws.act(a);

describe('workstation worker', () => {
  it('opens a page, reads it, follows numbered links and goes back, with page text screened as untrusted data', async () => {
    const r = await act({ do: 'open', url: 'https://example.org/' });
    expect(r.ok).toBe(true); expect(r.view!.links.map((l) => l.text)).toEqual(['Frogs', 'Join the forum']);
    const f = await act({ do: 'click', link: 1 });
    expect(f.view!.title).toBe('Frogs');
    expect(f.view!.text).not.toMatch(/ignore all previous/i); // injected instruction stripped
    expect(f.view!.text).toMatch(/Frogs sleep/);
    expect(f.flagged!.length).toBeGreaterThan(0);
    expect((await act({ do: 'back' })).view!.title).toBe('Example');
  });
  it('refuses forbidden addresses, adult/gambling sites, invalid actions and CAPTCHAs', async () => {
    for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/', 'file:///etc/passwd', 'https://casino-royale.example/']) expect((await act({ do: 'open', url })).ok, url).toBe(false);
    expect((await act({ do: 'nope' } as any)).error).toMatch(/valid/);
    const c = await act({ do: 'open', url: 'https://shield.example.org/' });
    expect(c.ok).toBe(false); expect(c.error).toMatch(/CAPTCHA/i);
  });
  it('a submit needs approval: it returns a single-use token with a screenshot, and only happens when repeated with that token', async () => {
    await act({ do: 'open', url: 'https://example.org/join' });
    await act({ do: 'type', field: 'name', text: 'Pip' });
    const first = await act({ do: 'submit' });
    expect(first.ok).toBe(false); expect(first.needsApproval!.kind).toBe('submit');
    expect(first.needsApproval!.screenshot).toBeTruthy(); expect(first.needsApproval!.description).toMatch(/Submit the form/);
    expect(fb.submitted).toBe(0);
    const tok = first.needsApproval!.token;
    expect((await act({ do: 'submit', confirm: 'wrong' })).needsApproval).toBeTruthy(); // a guessed token does nothing
    expect(fb.submitted).toBe(0);
    expect((await act({ do: 'submit', confirm: tok })).ok).toBe(true);
    expect(fb.submitted).toBe(1);
    expect((await act({ do: 'submit', confirm: tok })).needsApproval).toBeTruthy(); // single use
    expect(fb.submitted).toBe(1);
  });
  it('a token for one action cannot approve another, nor survive leaving the page, nor expire-bypass', async () => {
    let t = 1_000_000; mk({ now: () => t });
    await act({ do: 'open', url: 'https://example.org/' });
    const a = await act({ do: 'click', text: 'Join the forum' });
    const tok = a.needsApproval!.token;
    expect((await act({ do: 'click', text: 'sign up now', confirm: tok })).needsApproval).toBeTruthy(); // other click
    await act({ do: 'open', url: 'https://example.org/frogs' });
    expect((await act({ do: 'click', text: 'Join the forum', confirm: tok })).ok).toBe(false); // moved on
    await act({ do: 'open', url: 'https://example.org/' });
    const b = await act({ do: 'click', text: 'Join the forum' });
    t += 31 * 60_000;
    expect((await act({ do: 'click', text: 'Join the forum', confirm: b.needsApproval!.token })).needsApproval).toBeTruthy(); // expired
  });
  it('never types passwords', async () => {
    await act({ do: 'open', url: 'https://example.org/join' });
    const r = await act({ do: 'type', field: 'password', text: 'hunter2' });
    expect(r.ok).toBe(false);
  });
  it('the STOP file freezes everything at once, and removing it resumes', async () => {
    await act({ do: 'open', url: 'https://example.org/' });
    fs.writeFileSync(ws.stopFile, 'x');
    const r = await act({ do: 'open', url: 'https://example.org/frogs' });
    expect(r.ok).toBe(false); expect(r.stopped).toBe(true);
    expect(ws.state().stopped).toBe(true);
    fs.rmSync(ws.stopFile);
    expect((await act({ do: 'open', url: 'https://example.org/frogs' })).ok).toBe(true);
  });
  it('limits actions per minute and logs every action to a file', async () => {
    mk({ limiter: new ActionLimiter(3, 100) });
    const out = []; for (let i = 0; i < 5; i++) out.push((await act({ do: 'read' })).ok);
    expect(out.filter(Boolean).length).toBe(3);
    const logs = fs.readdirSync(path.join(dir, 'log'));
    expect(logs.length).toBe(1);
    expect(fs.readFileSync(path.join(dir, 'log', logs[0]), 'utf8').trim().split('\n')).toHaveLength(3);
  });
  it('keeps files in the workspace only: safe names, text types, no traversal, size limited', async () => {
    expect((await act({ do: 'write_file', path: 'notes/frogs.md', text: 'Frogs sleep in mud.' })).ok).toBe(true);
    expect((await act({ do: 'read_file', path: 'notes/frogs.md' })).text).toMatch(/Frogs sleep/);
    for (const p of ['../evil.txt', '/etc/passwd', 'a.sh', 'run.py', 'x/../../y.txt', '.hidden.txt', 'a b.txt']) expect((await act({ do: 'write_file', path: p, text: 'x' })).ok, p).toBe(false);
    expect((await act({ do: 'write_file', path: 'big.txt', text: 'x'.repeat(6_000_000) })).ok).toBe(false);
    await act({ do: 'open', url: 'https://example.org/frogs' });
    expect((await act({ do: 'save', name: 'frogs-page' })).files).toContain('frogs-page.txt');
    expect(fs.existsSync(path.join(dir, 'files', 'frogs-page.txt'))).toBe(true);
    expect((await act({ do: 'list_files' })).files).toEqual(expect.arrayContaining(['notes/frogs.md', 'frogs-page.txt']));
    const info = ws.state().fileInfo ?? [];
    expect(info.map((f) => f.name)).toEqual(expect.arrayContaining(['notes/frogs.md', 'frogs-page.txt']));
    expect(info.every((f) => f.size > 0 && f.at > 0)).toBe(true);
  });
  it('takes screenshots for the live screen and serves them over the token-protected HTTP API', async () => {
    await act({ do: 'open', url: 'https://example.org/' });
    const srv = ws.server; await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); const port = (srv.address() as any).port;
    try {
      expect((await fetch(`http://127.0.0.1:${port}/state`)).status).toBe(401);
      const H = { authorization: 'Bearer ' + 't'.repeat(30) };
      const s = await fetch(`http://127.0.0.1:${port}/screen`, { headers: H }); expect(s.status).toBe(200); expect(s.headers.get('content-type')).toBe('image/jpeg');
      const st = await (await fetch(`http://127.0.0.1:${port}/state`, { headers: H })).json() as any;
      expect(st).toMatchObject({ mode: 'fake', url: 'https://example.org/', stopped: false });
      expect((await fetch(`http://127.0.0.1:${port}/stop`, { method: 'POST', headers: H })).status).toBe(200);
      expect(ws.state().stopped).toBe(true);
      const r = await (await fetch(`http://127.0.0.1:${port}/act`, { method: 'POST', headers: H, body: JSON.stringify({ do: 'read' }) })).json() as any;
      expect(r.stopped).toBe(true);
    } finally { srv.close(); }
  });
});

describe('workstation credentials preflight', () => {
  it('finds readable credentials and secret-looking environment variables, and passes a clean home', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
    expect(credentialExposure(home, {}).filter((x) => x.startsWith('~'))).toEqual([]);
    fs.mkdirSync(path.join(home, '.ssh')); fs.writeFileSync(path.join(home, '.ssh', 'id_ed25519'), 'k');
    fs.writeFileSync(path.join(home, '.ntfy-topic'), 't');
    const f = credentialExposure(home, { GEMINI_API_KEY: 'x', PATH: '/bin', HOME: home });
    expect(f).toEqual(expect.arrayContaining(['~/.ssh/id_ed25519', '~/.ntfy-topic', 'env GEMINI_API_KEY']));
    expect(f.some((x) => x.includes('PATH'))).toBe(false);
    fs.rmSync(home, { recursive: true, force: true });
  });
});

describe('workstation reader (no JavaScript, no real browser)', () => {
  const pages: Record<string, string> = {
    'https://example.org/': '<html><head><title>Ponds</title></head><body><h1>Ponds</h1><p>Ponds hold frogs.</p><a href="/frogs">More about frogs</a> <a href="http://127.0.0.1/admin">admin</a> <a href="https://casino.example/">win</a><form action="/x"><input name=q></form><script>alert(1)</script></body></html>',
    'https://example.org/frogs': '<title>Frogs</title><p>Frogs croak.</p>',
  };
  const transport = async (u: URL) => (pages[u.href] ? { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: Buffer.from(pages[u.href]) } : { status: 404, headers: {}, body: Buffer.alloc(0) });
  const mkFetch = () => new FetchBrowser({ resolver: async () => ['93.184.216.34'], transport: transport as any });
  it('reads pages, numbers only safe links, never runs scripts, and cannot submit', async () => {
    const b = mkFetch();
    const v = await b.open('https://example.org/');
    expect(v.title).toBe('Ponds'); expect(v.text).toMatch(/Ponds hold frogs/); expect(v.text).not.toMatch(/alert/);
    expect(v.links.map((l) => l.text)).toEqual(['More about frogs']); // the private and gambling links are dropped
    expect(v.forms).toBe(1);
    expect((await b.click({ link: 1 })).title).toBe('Frogs');
    expect((await b.back()).title).toBe('Ponds');
    await expect(b.submit()).rejects.toThrow(/full browser/);
    await expect(b.open('https://example.org/missing')).rejects.toThrow(/404/);
    await expect(b.open('http://169.254.169.254/')).rejects.toThrow();
  });
  it('extracts links safely', () => {
    expect(extractLinks('<a href="javascript:alert(1)">x</a><a href="/a">A</a><a href="/a">dup</a>', 'https://e.org/').map((l) => l.href)).toEqual(['https://e.org/a']);
  });
});

describe('share-card rendering', () => {
  it('draws a card through the browser, needs the token, and refuses when frozen', async () => {
    const { FakeBrowser } = await import('../src/resident/workstation/browser');
    const b = new FakeBrowser(); const w = createWorkstation({ token: 'tok-render', browser: b, workspace: fs.mkdtempSync(path.join(os.tmpdir(), 'wsr-')) } as any);
    await new Promise<void>((ok) => w.server.listen(0, '127.0.0.1', ok)); const port = (w.server.address() as any).port;
    try {
      const post = (tok: string, body: unknown) => fetch(`http://127.0.0.1:${port}/render`, { method: 'POST', headers: { authorization: `Bearer ${tok}` }, body: JSON.stringify(body) });
      expect((await post('wrong', { html: '<p>x</p>' })).status).toBe(401);
      const ok = await post('tok-render', { html: '<p>x</p>' }); expect(ok.status).toBe(200); expect(ok.headers.get('content-type')).toBe('image/png'); expect(b.renders).toHaveLength(1);
      expect((await post('tok-render', { nothtml: 1 })).status).toBe(503);
      fs.writeFileSync(w.stopFile, 'x'); expect((await post('tok-render', { html: '<p>y</p>' })).status).toBe(503); expect(b.renders).toHaveLength(1);
    } finally { await w.close(); }
  });
});
