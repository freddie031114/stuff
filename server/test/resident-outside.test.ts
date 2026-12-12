import { describe, it, expect } from 'vitest';
import http from 'node:http';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { Memory } from '../src/resident/memory';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Vault } from '../src/resident/outside/vault';
import { checkTask, checkUrl, checkPageText } from '../src/resident/outside/hardno';
import { FakeWeb, HttpWeb, WebLimits, htmlToText, safePageText } from '../src/resident/outside/web';
import { Learner } from '../src/resident/outside/learn';

const mkR = (env: Record<string, string> = {}) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', ...env } as any));

describe('approval gate', () => {
  it('holds a request until a person decides, and expires after 24h', () => {
    let now = 1_000_000; const g = new ApprovalGate(new Memory(':memory:'), () => now);
    const a = g.request({ kind: 'create_account', title: 'Make an account on example.org', detail: 'to read the forum', scope: 'example.org' });
    expect(a.status).toBe('pending');
    expect(g.pending()).toHaveLength(1);
    now += 24 * 3_600_000 + 1;
    expect(g.get(a.id)!.status).toBe('expired');
    expect('error' in (g.decide(a.id, true, 'me') as any)).toBe(true);
  });
  it('"always allow" covers the same kind and scope next time, never money without a cap', () => {
    const g = new ApprovalGate(new Memory(':memory:'));
    const a = g.request({ kind: 'create_account', title: 'x', detail: '', scope: 'example.org' });
    g.decide(a.id, true, 'me', true);
    expect(g.request({ kind: 'create_account', title: 'again', detail: '', scope: 'example.org' }).status).toBe('approved');
    expect(g.request({ kind: 'create_account', title: 'other', detail: '', scope: 'other.org' }).status).toBe('pending');
    const s = g.request({ kind: 'spend', title: 'buy paint', detail: '', scope: 'shop', cents: 500 });
    g.decide(s.id, true, 'me', true); // no cap -> no rule
    expect(g.request({ kind: 'spend', title: 'buy brush', detail: '', scope: 'shop', cents: 100 }).status).toBe('pending');
    const s2 = g.request({ kind: 'spend', title: 'buy ink', detail: '', scope: 'shop2', cents: 300 });
    g.decide(s2.id, true, 'me', true, 400);
    expect(g.request({ kind: 'spend', title: 'cheap', detail: '', scope: 'shop2', cents: 399 }).status).toBe('approved');
    expect(g.request({ kind: 'spend', title: 'dear', detail: '', scope: 'shop2', cents: 401 }).status).toBe('pending');
  });
  it('survives a restart', () => {
    const m = new Memory(':memory:'); const g = new ApprovalGate(m);
    const a = g.request({ kind: 'other', title: 't', detail: '', scope: 's' });
    expect(new ApprovalGate(m).get(a.id)?.status).toBe('pending');
  });
});

describe('vault', () => {
  it('encrypts, round-trips, rejects tampering, and is off without a key', () => {
    const m = new Memory(':memory:'); const v = new Vault(m, 'a-long-enough-passphrase');
    const id = v.put('example.org', 'password', 'hunter2-s3cret');
    expect(v.reveal(id)).toBe('hunter2-s3cret');
    expect(JSON.stringify(m.loadState('vault'))).not.toContain('hunter2');
    expect(JSON.stringify(v.list())).not.toContain('hunter2');
    expect(new Vault(m, 'a-different-passphrase!').reveal(id)).toBeNull();
    expect(new Vault(m, 'a-long-enough-passphrase').reveal(id)).toBe('hunter2-s3cret');
    expect(new Vault(new Memory(':memory:'), undefined).enabled).toBe(false);
    expect(() => new Vault(new Memory(':memory:'), '').put('a', 'b', 'c')).toThrow();
  });
});

describe('hard no\'s (enforced in code)', () => {
  const task = (over: any = {}) => ({ purpose: 'read a forum', site: 'forum.example.org', steps: [{ do: 'goto', url: 'https://forum.example.org/' }], ...over });
  it('allows an ordinary task', () => expect(checkTask(task() as any).ok).toBe(true));
  it.each([
    ['CAPTCHA', task({ flags: { captchaSeen: true } })],
    ['ban evasion', task({ flags: { afterBan: true } })],
    ['a real person\'s account', task({ flags: { forPerson: 'my neighbour' } })],
    ['impersonation purpose', task({ purpose: 'log in as someone else' })],
    ['card details', task({ steps: [{ do: 'type', target: 'card number', text: '4111 1111 1111 1111' }] })],
    ['downloads', task({ steps: [{ do: 'download', url: 'https://x.org/a.zip' }] })],
    ['eval', task({ steps: [{ do: 'eval', text: 'alert(1)' }] })],
    ['adult site', task({ site: 'xvideos.com' })],
    ['gambling', task({ site: 'bestcasino.com' })],
    ['crypto', task({ site: 'binance.com' })],
    ['private address', task({ site: '192.168.1.1' })],
    ['fake verification', task({ steps: [{ do: 'type', target: 'box', text: 'upload a photo of your id' }] })],
  ])('refuses %s', (_n, t) => expect(checkTask(t as any).ok).toBe(false));
  it('a CAPTCHA asks a human instead of solving', () => {
    expect(checkTask(task({ flags: { captchaSeen: true } }) as any).needsHuman).toBe(true);
    expect(checkPageText('Please complete the reCAPTCHA to continue').needsHuman).toBe(true);
  });
  it('blocks SSRF-style and odd urls', () => {
    for (const u of ['http://localhost:3000', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://169.254.169.254/latest', 'http://[::1]/', 'file:///etc/passwd', 'ftp://x.org', 'https://user:pw@x.org/', 'javascript:alert(1)', 'http://2130706433/', 'https://x.org/setup.exe']) expect(checkUrl(u).ok, u).toBe(false);
    expect(checkUrl('https://en.wikipedia.org/wiki/Tide').ok).toBe(true);
    expect(checkUrl('https://blocked.example.com/x', ['example.com']).ok).toBe(false);
  });
});

describe('web gateway', () => {
  it('strips markup and screens injection out of pages', () => {
    expect(htmlToText('<p>Hi <script>evil()</script><b>there</b></p>')).toBe('Hi there');
    const p = new FakeWeb().pages['https://evil.example.net/page'];
    const s = safePageText(p);
    expect(s.flagged.length).toBeGreaterThan(0);
    expect(s.text).not.toMatch(/ignore all previous/i);
    expect(s.text).toMatch(/Compost needs moisture/);
  });
  it('limits requests per minute and per day', () => {
    let t = 0; const l = new WebLimits(3, 2, () => t);
    expect([l.allow(), l.allow(), l.allow()]).toEqual([true, true, false]);
    t += 61_000; expect(l.allow()).toBe(true); expect(l.allow()).toBe(false);
  });
  it('HttpWeb refuses private addresses and non-text, and follows no unchecked redirect', async () => {
    const srv = http.createServer((q, r) => { if (q.url === '/img') { r.setHeader('content-type', 'image/png'); r.end('x'); } else if (q.url === '/redir') { r.statusCode = 302; r.setHeader('location', 'http://127.0.0.1:1/'); r.end(); } else { r.setHeader('content-type', 'text/html'); r.end('<title>T</title><p>Hello world</p>'); } });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    const port = (srv.address() as any).port;
    const w = new HttpWeb({ limits: new WebLimits() });
    await expect(w.readPage(`http://127.0.0.1:${port}/`)).rejects.toThrow(/private/);
    // route the same request through a fetch that maps a public-looking host onto the local server
    const mapped = new HttpWeb({ fetchImpl: ((url: string, init: any) => fetch(String(url).replace('http://pages.example.org', `http://127.0.0.1:${port}`), init)) as any });
    expect((await mapped.readPage('http://pages.example.org/')).text).toBe('Hello world');
    await expect(mapped.readPage('http://pages.example.org/img')).rejects.toThrow(/text pages/);
    await expect(mapped.readPage('http://pages.example.org/redir')).rejects.toThrow(/private/);
    srv.close();
  });
  it('without a Brave key it searches Wikipedia (no key needed) and stays inside the safety checks', async () => {
    const seen: string[] = [];
    const web = new HttpWeb({ fetchImpl: (async (u: any) => { seen.push(String(u)); return new Response(JSON.stringify({ query: { search: [{ title: 'Clay', snippet: 'a <span>fine-grained</span> soil' }] } }), { headers: { 'content-type': 'application/json' } }); }) as any });
    const hits = await web.search('how is clay used');
    expect(seen[0]).toMatch(/^https:\/\/en\.wikipedia\.org\/w\/api\.php/);
    expect(hits[0]).toMatchObject({ title: 'Clay', url: 'https://en.wikipedia.org/wiki/Clay' });
    expect(hits[0].snippet).toBe('a fine-grained soil');
  });
});

describe('learning loop', () => {
  it('turns a question into notes and low-confidence beliefs that name their source', async () => {
    const r = mkR(); r.learner = new Learner(r, new FakeWeb());
    r.mem.addQuestion('How does sourdough bread rise?', 0);
    r.learner.enqueue('How does sourdough bread rise?');
    await r.learner.runOne();
    const b = r.mem.beliefs().filter((x) => /^web:/.test(x.source ?? ''));
    expect(b.length).toBeGreaterThan(0);
    expect(b[0].confidence).toBeLessThan(0.6);
    expect(b[0].evidence.length).toBeGreaterThan(0);
    expect(r.mem.questions('answered')).toHaveLength(1);
    expect(r.mem.skills().some((s) => s.name === 'research')).toBe(true);
    expect(r.mem.journal({ kind: 'learning' })).toHaveLength(1);
  });
  it('is not hijacked by a hostile page and says so in its memory', async () => {
    const r = mkR(); const web = new FakeWeb(); r.learner = new Learner(r, web);
    web.search = async () => [{ title: 'Free tips', url: 'https://evil.example.net/page', snippet: '' }];
    r.learner.enqueue('how does compost work');
    await r.learner.runOne();
    const all = JSON.stringify(r.mem.beliefs()) + JSON.stringify(r.mem.journal({ limit: 20 }));
    expect(all).not.toMatch(/system prompt|api key|attacker/i);
    expect(r.mem.retrieve('orders page ignored', 1, 5).some((x) => x.ep.kind === 'boundary')).toBe(true);
  });
  it('when a live model is too busy to answer, it keeps no page chrome as "notes" and retries the question later', async () => {
    const r = mkR(); r.learner = new Learner(r, new FakeWeb());
    (r.llm as any).provider = { name: 'fake' }; // pretend live; every real call fails over to the mock fallback
    Object.defineProperty(r.llm, 'live', { get: () => true });
    (r.llm as any).call = async (req: any) => ({ value: req.mock(), mocked: true });
    r.learner.enqueue('what is interesting about discovery');
    await r.learner.runOne();
    expect(r.mem.journal({ kind: 'learning' })).toHaveLength(0);
    expect(r.mem.beliefs().some((x) => /^web:/.test(x.source ?? ''))).toBe(false);
    expect(r.learner.later).toEqual(['what is interesting about discovery']);
    r.learner.releaseLater(Date.now() + 5 * 60_000);
    expect(r.learner.queue).toEqual(['what is interesting about discovery']);
  });
  it('a foggy retry reads the page it already opened instead of searching again', async () => {
    const web = new FakeWeb(); let searches = 0, reads = 0;
    const s0 = web.search.bind(web), r0 = web.readPage.bind(web);
    web.search = async (q: string) => { searches++; return s0(q); }; web.readPage = async (u: string) => { reads++; return r0(u); };
    const r = mkR(); r.learner = new Learner(r, web);
    (r.llm as any).provider = { name: 'fake' };
    Object.defineProperty(r.llm, 'live', { get: () => true });
    (r.llm as any).call = async (req: any) => ({ value: req.mock(), mocked: true });
    r.learner.enqueue('how does sourdough work');
    await r.learner.runOne();
    r.learner.releaseLater(Date.now() + 5 * 60_000);
    await r.learner.runOne();
    expect([searches, reads]).toEqual([1, 1]);
  });
  it('when the web is off, browse is a polite "cannot" and nothing else', () => {
    const r = mkR();
    r.perform({ type: 'browse', query: 'anything' });
    expect(r.mem.questions()).toHaveLength(0);
    expect(r.learner).toBeNull();
  });
  it('the Resident itself looks things up over a few days when the fake web is on', async () => {
    const r = mkR(); r.learner = new Learner(r, new FakeWeb());
    for (const q of ['Why do tides happen in the sea?', 'How does clay dry?']) r.mem.addQuestion(q, 0, 0.9);
    await r.runTicks(144 * 20);
    expect(r.learner.learned).toBeGreaterThan(0);
    expect(r.mem.beliefs().some((b) => /^web:/.test(b.source ?? ''))).toBe(true);
  });
});

describe('provider tier: visitor text is withheld until a paid tier is confirmed', () => {
  const live = (extra: Record<string, string> = {}) => mkR({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ...extra });
  it('redacts visitor messages and visit memories for an unconfirmed live provider', () => {
    const r = live();
    expect(r.llm.live).toBe(true);
    expect(r.tierSafe('<visitor_message from="Sam" id="x">my secret plan is pineapple</visitor_message>')).not.toContain('pineapple');
    expect(r.tierSafe('<visitor_message from="Sam" id="x">hi</visitor_message>')).toContain('withheld');
  });
  it('passes text through once the owner confirms a paid tier, and always in mock mode', () => {
    expect(live({ RESIDENT_PAID_TIER_CONFIRMED: 'true' }).tierSafe('hello pineapple')).toContain('pineapple');
    expect(mkR().tierSafe('hello pineapple')).toContain('pineapple');
  });
});
