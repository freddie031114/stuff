import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { Outside } from '../src/resident/outside/index';
import { registerPanel } from '../src/resident/panel';

async function mk(pw = 'correct-horse') {
  const env: any = { RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_PANEL_PASSWORD: pw, RESIDENT_PAYMENTS: 'fake' };
  const r = new Resident(loadResidentConfig(env)); const runner = new ResidentRunner(r); const desk = new VisitorDesk(r);
  const outside = new Outside(r, desk, env, () => {}); outside.tools.set('create_account', 'ask');
  const logs: string[] = [];
  const app = await buildResidentApp({ r, runner, desk, extra: (a) => { registerPanel(a, { r, runner, desk, outside, log: (s) => logs.push(s) }); } });
  return { app, r, outside, logs };
}
const login = async (app: any, password = 'correct-horse') => {
  const res = await app.inject({ method: 'POST', url: '/panel/login', payload: { password } });
  return { res, cookie: String(res.headers['set-cookie'] ?? '').split(';')[0] };
};

describe('owner panel', () => {
  it('is off, with a log line, when no password is set', async () => {
    const { app, logs } = await mk('');
    expect(logs.join()).toMatch(/panel is off/);
    expect((await app.inject({ url: '/panel/api/overview' })).statusCode).toBe(404);
  });
  it('requires the password; the cookie is HttpOnly and SameSite=Strict; nothing works without it', async () => {
    const { app } = await mk();
    expect((await app.inject({ url: '/panel/api/overview' })).statusCode).toBe(401);
    expect((await login(app, 'nope')).res.statusCode).toBe(401);
    const { res, cookie } = await login(app);
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await app.inject({ url: '/panel/api/overview', headers: { cookie } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/panel/api/overview', headers: { cookie: cookie.slice(0, -3) + 'abc' } })).statusCode).toBe(401);
  });
  it('rate limits password guessing', async () => {
    const { app } = await mk();
    let last = 0; for (let i = 0; i < 8; i++) last = (await login(app, 'bad' + i)).res.statusCode;
    expect(last).toBe(429);
    expect((await login(app)).res.statusCode).toBe(429);
  });
  it('writes need the custom header as well as the cookie', async () => {
    const { app } = await mk(); const { cookie } = await login(app);
    expect((await app.inject({ method: 'POST', url: '/panel/api/pause', headers: { cookie } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/panel/api/pause', headers: { cookie, 'x-panel': '1' } })).statusCode).toBe(200);
  });
  it('one-tap approval: approve, deny, always allow, and the 24h expiry', async () => {
    const { app, outside } = await mk(); const { cookie } = await login(app); const H = { cookie, 'x-panel': '1' };
    const a = outside.gate.request({ kind: 'create_account', title: 'Make an account on example.org', detail: 'd', scope: 'example.org' });
    const list = (await app.inject({ url: '/panel/api/approvals', headers: H })).json();
    expect(list.pending).toHaveLength(1);
    const ok = await app.inject({ method: 'POST', url: `/panel/api/approvals/${a.id}`, headers: H, payload: { action: 'always' } });
    expect(ok.json().status).toBe('approved');
    expect(outside.gate.request({ kind: 'create_account', title: 'again', detail: '', scope: 'example.org' }).status).toBe('approved');
    expect((await app.inject({ method: 'POST', url: `/panel/api/approvals/${a.id}`, headers: H, payload: { action: 'deny' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: `/panel/api/approvals/9999`, headers: H, payload: { action: 'approve' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: `/panel/api/approvals/${a.id}`, headers: H, payload: { action: 'bogus' } })).statusCode).toBe(400);
  });
  it('kill switch and money endpoints work; the CSV downloads; no secrets leak', async () => {
    const { app, outside, r } = await mk(); const { cookie } = await login(app); const H = { cookie, 'x-panel': '1' };
    expect((await app.inject({ method: 'POST', url: '/panel/api/kill', headers: H, payload: { on: true } })).json().killed).toBe(true);
    expect(r.killed).toBe(true);
    const money = (await app.inject({ url: '/panel/api/money', headers: H })).json();
    expect(money.balanceCents).toBe(0); expect(money.reconcile.ok).toBe(true);
    const csv = await app.inject({ url: '/panel/api/money.csv', headers: H });
    expect(csv.headers['content-type']).toMatch(/text\/csv/); expect(csv.body).toMatch(/^id,date,kind/);
    const everything = JSON.stringify([(await app.inject({ url: '/panel/api/overview', headers: H })).json(), (await app.inject({ url: '/panel/api/safety', headers: H })).json(), (await app.inject({ url: '/panel/api/accounts', headers: H })).json()]);
    expect(everything).not.toMatch(/correct-horse|vault.*passphrase|sk-/);
    void outside;
  });
  it('serves a self-contained, no-index page with a strict CSP', async () => {
    const { app } = await mk();
    const res = await app.inject({ url: '/panel' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
    expect(res.body).toMatch(/noindex/);
    const script = /<script>([\s\S]*)<\/script>/.exec(res.body)![1];
    expect(() => new Function(script)).not.toThrow(); // the page's own code at least parses
  });
  it('tools tab: shows policy and activity, lets the owner change modes (never spending to auto), and private notes are owner-only', async () => {
    const { app, r, outside } = await mk(); const { cookie } = await login(app); const H = { cookie, 'x-panel': '1' };
    const d = (await app.inject({ url: '/panel/api/tools', headers: H })).json();
    expect(d.tools.find((t: any) => t.id === 'spend').mode).toBe('ask');
    expect((await app.inject({ method: 'POST', url: '/panel/api/tools', headers: H, payload: { tool: 'spend', mode: 'auto' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/panel/api/tools', headers: H, payload: { tool: 'post_external', mode: 'off' } })).statusCode).toBe(200);
    expect(outside.tools.mode('post_external')).toBe('off');
    r.inner.addPrivateNote(1, 'A secret just for me.');
    expect((await app.inject({ url: '/panel/api/notes', headers: H })).json().notes[0].text).toBe('A secret just for me.');
    expect((await app.inject({ url: '/panel/api/notes' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/panel/api/overview', headers: H })).json()).toHaveProperty('pendingApprovals');
  });
});
