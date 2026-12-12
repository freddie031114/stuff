import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import QRCode from 'qrcode';
import { brainsView } from './api.js';
import { healthView } from './health.js';
import { parseQuiet } from './alerts.js';
import type { Resident } from './resident.js';
import type { ResidentRunner } from './runner.js';
import type { VisitorDesk } from './visitors.js';
import type { ChatDesk } from './chat.js';
import type { Outside } from './outside/index.js';
import { RateLimiter } from './safety.js';

const DAYS = 14;
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/**
 * The owner's phone panel. Password login (rate limited), a signed HttpOnly cookie, and one-tap approvals.
 * Off (with a log line) when RESIDENT_PANEL_PASSWORD is missing or shorter than 8 characters.
 */
export function registerPanel(app: FastifyInstance, d: { r: Resident; runner: ResidentRunner; desk: VisitorDesk; outside: Outside; chat?: ChatDesk; log?: (s: string) => void }) {
  const { r, runner, desk, outside } = d; const log = d.log ?? console.log;
  const password = r.cfg.panelPassword;
  if (password.length < 8) { app.get('/panel/whoami', async (_req, reply) => reply.header('cache-control', 'no-store').send({ owner: false })); log('[resident] the owner panel is off: set RESIDENT_PANEL_PASSWORD (8+ characters) to enable /panel.'); return false; }
  let key = r.mem.loadState<string>('panelKey');
  if (!key) { key = randomBytes(32).toString('hex'); r.mem.saveState('panelKey', key, 0); }
  const sign = (exp: number) => `${exp}.${createHmac('sha256', key!).update(String(exp)).digest('hex')}`;
  const valid = (tok: string | undefined) => { if (!tok) return false; const [exp, sig] = tok.split('.'); if (!exp || !sig || Number(exp) < Date.now()) return false; return eq(sign(Number(exp)), tok); };
  const cookieOf = (req: FastifyRequest) => /(?:^|;\s*)rp=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const limiter = new RateLimiter();
  const auth = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!valid(cookieOf(req))) return reply.code(401).send({ error: 'login required' });
    if (req.method !== 'GET' && req.headers['x-panel'] !== '1') return reply.code(403).send({ error: 'missing header' });
    // the owner just opened the panel through the public address: alerts can link back to it
    const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '');
    if (host) r.alerts?.learnOrigin(`${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`);
  };

  app.post<{ Body: { password?: string } }>('/panel/login', async (req, reply) => {
    if (!limiter.allow(`login:${req.ip}`, 6, 600_000)) return reply.code(429).send({ error: 'too many tries, wait ten minutes' });
    if (!eq(String(req.body?.password ?? ''), password)) return reply.code(401).send({ error: 'wrong password' });
    const exp = Date.now() + DAYS * 86_400_000;
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    reply.header('set-cookie', `rp=${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DAYS * 86400}${secure}`);
    return { ok: true };
  });
  app.post('/panel/logout', async (_req, reply) => { reply.header('set-cookie', 'rp=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'); return { ok: true }; });

  const A = { preHandler: auth };
  app.get('/panel/whoami', async (req, reply) => reply.header('cache-control', 'no-store').send({ owner: valid(cookieOf(req)) })); // 200 either way, so a visitor's console stays clean
  app.get('/panel/api/overview', A, async () => {
    const e = r.engine;
    return { name: r.me.name ?? 'Unnamed', day: e.time.day + 1, time: e.time.label, mood: r.me.mood.word, status: r.me.status, paused: runner.paused, provider: r.llm.name, live: r.llm.live, resting: r.llm.resting, restReason: r.llm.stats.restReason,
      pendingApprovals: outside.gate.pending().length, callsToday: r.llm.stats.callsToday, costTodayUsd: Math.round(r.llm.stats.costTodayUsd * 10000) / 10000, budgetUsd: r.cfg.dailyBudgetUsd, lastError: runner.lastError, outside: outside.status(), selfVersion: r.selfStore.latest()?.version ?? 0, tierConfirmed: r.cfg.paidTierConfirmed };
  });
  app.get('/panel/api/approvals', A, async () => ({ pending: outside.gate.pending(), recent: outside.gate.recent(30).filter((a) => a.status !== 'pending'), rules: outside.gate.rules }));
  app.post<{ Params: { id: string }; Body: { action?: string; maxCents?: number } }>('/panel/api/approvals/:id', A, async (req, reply) => {
    const act = String(req.body?.action ?? '');
    if (!['approve', 'deny', 'always'].includes(act)) return reply.code(400).send({ error: 'bad action' });
    const res = outside.gate.decide(Number(req.params.id), act !== 'deny', 'panel', act === 'always', req.body?.maxCents);
    return 'error' in res ? reply.code(409).send(res) : res;
  });
  app.delete<{ Querystring: { kind?: string; scope?: string } }>('/panel/api/rules', A, async (req) => { outside.gate.removeRule(String(req.query.kind) as any, String(req.query.scope)); return { ok: true }; });
  app.get('/panel/api/tools', A, async () => ({ tools: outside.tools.view(), activity: outside.tools.recent(80), alerts: { enabled: !!r.alerts?.enabled, sent: r.alerts?.sent ?? 0, lastError: r.alerts?.lastError ?? '' }, killed: outside.killed }));
  app.post<{ Body: { tool?: string; mode?: string } }>('/panel/api/tools', A, async (req, reply) => (outside.tools.set(String(req.body?.tool) as any, String(req.body?.mode) as any) ? { ok: true, tools: outside.tools.view() } : reply.code(400).send({ error: 'not allowed' })));
  /** The owner (and only the owner) can read the Resident's private notes. */
  app.get('/panel/api/inventions', A, async () => r.inventions.ownerView());
  app.post<{ Params: { id: string; on: string } }>('/panel/api/inventions/:id/:on', A, async (req) => ({ ok: r.inventions.disable(Number(req.params.id), req.params.on !== 'enable') }));
  app.post('/panel/api/inventions-rollback', A, async () => ({ ok: r.inventions.rollback() }));
  app.post<{ Params: { id: string; status: string } }>('/panel/api/wishes/:id/:status', A, async (req) => ({ ok: ['open', 'seen', 'done', 'declined'].includes(req.params.status) && r.inventions.setWish(Number(req.params.id), req.params.status as any) }));
  app.get('/panel/api/notes', A, async () => ({ notes: r.mem.journal({ kind: 'private', limit: 40 }), goals: r.inner.publicView().goals, drives: r.inner.publicView().drives, relationships: r.inner.relationships() }));
  app.get('/panel/api/accounts', A, async () => ({ accounts: outside.accounts.list(), vault: outside.vault.list(), computer: outside.computer?.name ?? 'off', mail: outside.mail?.name ?? 'off' }));
  app.get('/panel/api/money', A, async () => ({ balanceCents: outside.wallet.balance(), totals: outside.wallet.totals(), entries: outside.wallet.entries(100), listings: outside.shop.listings.slice(-30).reverse(), payments: outside.payments?.name ?? 'off', reconcile: outside.wallet.reconcile(outside.payments ? await outside.payments.sales() : null) }));
  app.get('/panel/api/money.csv', A, async (_req, reply) => reply.type('text/csv').header('content-disposition', 'attachment; filename="resident-ledger.csv"').send(outside.wallet.csv()));
  app.get<{ Params: { id: string } }>('/panel/api/ws/shot/:id', A, async (req) => { const b = r.mem.loadState<string>(`wsshot:${Number(req.params.id)}`); return { img: b ? (b.startsWith('data:') ? b : `data:image/jpeg;base64,${b}`) : null }; });
  if (d.chat) {
    const chat = d.chat;
    app.get('/panel/api/chat', A, async () => ({ ...chat.thread('owner'), chat: chat.status(), visitors: [...chat.threads.values()].filter((t) => !t.owner).sort((a, b) => b.updated - a.updated).slice(0, 12).map((t) => ({ name: t.name || 'a visitor', msgs: t.msgs.slice(-6), updated: t.updated })) }));
    app.post<{ Body: { text?: string } }>('/panel/api/chat', A, async (req, reply) => { const res = await chat.send('owner', 'the owner', String(req.body?.text ?? ''), { owner: true }); return res.ok ? res : reply.code(400).send(res); });
  }
  app.get('/panel/api/sites', A, async () => r.sitelife.ownerView(outside.accounts.list().map((a: any) => ({ site: String(a.site ?? ''), handle: String(a.handle ?? ''), status: String(a.status ?? '') }))));
  app.post<{ Body: { host?: string; level?: string } }>('/panel/api/sites/trust', A, async (req, reply) => (r.sitelife.setTrust(String(req.body?.host ?? ''), String(req.body?.level ?? '')) ? { ok: true } : reply.code(400).send({ error: 'unknown site or level' })));
  app.get('/panel/api/outbox', A, async () => ({ items: outside.workstation?.outbox() ?? [] }));
  app.post<{ Params: { id: string } }>('/panel/api/outbox/:id/done', A, async (req) => { const w = outside.workstation; if (w) r.mem.saveState('outbox', w.outbox().filter((x) => x.id !== Number(req.params.id)), r.engine.tick); return { ok: true }; });
  app.post<{ Body: { do?: string; url?: string; query?: string } }>('/panel/api/computer/try', A, async (req, reply) => {
    const w = outside.workstation; if (!w) return reply.code(400).send({ error: 'no computer is connected' });
    const b = req.body ?? {}; const url = String(b.url ?? '').slice(0, 500), query = String(b.query ?? '').slice(0, 160);
    const res = b.do === 'search' ? await w.perform({ do: 'search', query }) : await w.perform({ do: 'open', url });
    await w.refreshState(); return { ok: res.ok, text: res.text };
  });
  app.get('/panel/api/computer', A, async () => { const w = outside.workstation; if (!w) return { enabled: false }; await w.refreshState(); return { enabled: true, mode: w.last?.mode ?? 'unknown', reachable: w.publicView().reachable, frozen: w.frozen, preflight: w.last?.preflight ?? [], toolMode: outside.tools.mode('computer'), view: w.publicView(), log: w.last?.log.slice(-40).reverse() ?? [], files: w.last?.files ?? [], fileInfo: w.last?.fileInfo ?? [], proxy: w.last?.proxy ?? null, queued: w.queue.length, machine: w.last?.machine ?? null }; });
  app.post<{ Body: { op?: string; host?: string; on?: boolean } }>('/panel/api/machine/sites', A, async (req, reply) => { const w = outside.workstation; const gw: any = w?.gateway; if (!gw?.sites) return reply.code(400).send({ error: 'no machine' }); const b = req.body ?? {}; const res = await gw.sites({ op: b.op, host: b.host, on: b.on }); return res.ok === false ? reply.code(400).send(res) : res; });
  app.post<{ Body: { op?: string; name?: string } }>('/panel/api/machine/admin', A, async (req, reply) => { const w = outside.workstation; const gw: any = w?.gateway; if (!gw?.admin) return reply.code(400).send({ error: 'no machine' }); const res = await gw.admin({ op: req.body?.op, name: req.body?.name }); return res.ok === false ? reply.code(400).send(res) : res; });
  // the Resident's own web page: public, read-only, no scripts, always marked as made by an AI
  app.get<{ Params: { '*': string } }>('/its-site/*', async (req, reply) => {
    const w = outside.workstation; const gw: any = w?.gateway; if (!gw?.site || w!.frozen) return reply.code(404).send('not found');
    const f = await gw.site('/' + (req.params['*'] ?? '')); if (!f) return reply.code(404).send('not found');
    reply.header('content-type', f.type).header('x-content-type-options', 'nosniff').header('cache-control', 'public, max-age=60').header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox; base-uri 'none'; form-action 'none'");
    if (/^text\/html/.test(f.type)) {
      const ribbon = `<div style="background:#14161b;color:#eceef2;font:13px system-ui;padding:8px 12px;text-align:center">This page was made by ${(r.me.name ?? 'the Resident').replace(/[<>&"]/g, '')}, an AI, on its own computer. <a style="color:#7fb4f0" href="/">Watch it live</a></div>`;
      const html = f.body.toString('utf8'); return reply.send(/<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m: string) => m + ribbon) : ribbon + html);
    }
    return reply.send(f.body);
  });
  app.post<{ Body: { frozen?: boolean; showScreen?: boolean } }>('/panel/api/computer', A, async (req, reply) => { const w = outside.workstation; if (!w) return reply.code(400).send({ error: 'no computer is connected' }); if (typeof req.body?.showScreen === 'boolean') w.setShowScreen(req.body.showScreen); if (typeof req.body?.frozen === 'boolean') { w.queue.length = 0; const ok = await w.freeze(req.body.frozen); if (!ok) return reply.code(502).send({ error: 'the computer did not answer' }); } return { ok: true, frozen: w.frozen, showScreen: w.showScreen }; });
  app.get('/panel/api/brains', A, async () => brainsView(r));
  // things that need the owner's eyes but are not approvals: budget, rest, backups, services, a stalled world
  let tickSeen = { tick: -1, at: Date.now() };
  app.get('/panel/api/needs', A, async () => {
    const day = new Date().toISOString().slice(0, 10), alerts: { id: string; level: 'warn' | 'bad'; text: string }[] = [];
    const st = r.llm.stats, cap = r.cfg.dailyBudgetUsd;
    if (cap > 0 && st.costTodayUsd >= cap * 0.9) alerts.push({ id: `budget:${day}`, level: st.costTodayUsd >= cap ? 'bad' : 'warn', text: `Spend today is $${st.costTodayUsd.toFixed(2)} of the $${cap.toFixed(2)} cap.` });
    if (r.llm.resting) alerts.push({ id: `rest:${day}`, level: 'warn', text: `It is resting: ${st.restReason ?? 'to save energy'}.` });
    const tk = r.engine.tick; if (tk !== tickSeen.tick) tickSeen = { tick: tk, at: Date.now() };
    const stuck = Math.round((Date.now() - tickSeen.at) / 60000); if (stuck >= 5 && !runner.paused) alerts.push({ id: `stuck:${day}`, level: 'bad', text: `The world has not moved for ${stuck} minutes.` });
    if (runner.lastError) alerts.push({ id: `err:${String(runner.lastError).slice(0, 30)}`, level: 'warn', text: `Last error: ${String(runner.lastError).slice(0, 120)}` });
    try { for (const l of healthView(r, runner).lines) if (l.level === 'bad' || (l.level === 'warn' && /backup/i.test(l.label))) alerts.push({ id: `h:${l.label}:${day}`, level: l.level as any, text: `${l.label}: ${l.value}` }); } catch { /* health snapshot not available */ }
    return { alerts: alerts.slice(0, 6) };
  });
  app.get('/panel/api/health', A, async () => healthView(r, runner));
  // ---- notifications card
  app.get('/panel/api/notify', A, async () => {
    const a = r.alerts, p = r.push;
    const link = a?.ntfyEnabled ? `${a.server.replace(/\/+$/, '')}/${a.topic}` : '';
    return {
      ntfy: { enabled: !!a?.ntfyEnabled, server: a?.server ?? '', topic: a?.topic ?? '', link, qr: link ? await QRCode.toString(link, { type: 'svg', margin: 1, width: 220 }) : '' },
      push: { enabled: !!p?.enabled, publicKey: p?.publicKey ?? '', owners: p?.count('owner') ?? 0, subscribers: p?.count('public') ?? 0 },
      quiet: a?.quiet ?? null, tz: a?.tz ?? 'UTC', maxPerHour: a?.maxPerHour ?? 6, baseUrl: a?.baseUrl() ?? '', sent: a?.sent ?? 0, lastError: a?.lastError ?? '', history: a?.history(20) ?? [],
    };
  });
  app.post('/panel/api/notify/test', A, async (_req, reply) => { if (!r.alerts?.enabled) return reply.code(400).send({ error: 'no alert channel is set up yet' }); const rec = await r.alerts.test(); return { ok: !!rec?.ok, record: rec }; });
  app.post<{ Body: { from?: number; to?: number; off?: boolean } }>('/panel/api/notify/quiet', A, async (req, reply) => {
    if (!r.alerts) return reply.code(400).send({ error: 'alerts are not available' });
    if (req.body?.off) { r.alerts.setQuiet(null); return { quiet: null }; }
    const q = parseQuiet(`${req.body?.from}-${req.body?.to}`);
    if (!q) return reply.code(400).send({ error: 'give two different hours, 0 to 23' });
    r.alerts.setQuiet(q); return { quiet: q };
  });
  app.post<{ Body: { subscription?: unknown } }>('/panel/api/push/subscribe', A, async (req, reply) => { const res = r.push?.subscribe(req.body?.subscription, 'owner') ?? { ok: false, error: 'push is not set up' }; return res.ok ? res : reply.code(400).send(res); });
  app.post<{ Body: { endpoint?: string } }>('/panel/api/push/unsubscribe', A, async (req) => { if (req.body?.endpoint) r.push?.unsubscribe(String(req.body.endpoint)); return { ok: true }; });
  app.get('/panel/api/costs', A, async () => ({ byDay: r.mem.spendByDay(), budgetUsd: r.cfg.dailyBudgetUsd, provider: r.llm.name, models: r.cfg.models }));
  app.get('/panel/api/visitors', A, async () => ({ visitors: r.mem.visitors(), blocked: desk.blocks.toJSON().blocked, exhibit: desk.exhibit.slice(-30).reverse() }));
  app.post<{ Params: { id: string } }>('/panel/api/block/:id', A, async (req) => { desk.block(req.params.id); return { ok: true }; });
  app.post<{ Params: { id: string } }>('/panel/api/exhibit/:id/hide', A, async (req) => { desk.hideExhibit(Number(req.params.id)); return { ok: true }; });
  app.post<{ Body: { on?: boolean } }>('/panel/api/kill', A, async (req) => { outside.kill(!!req.body?.on, 'panel'); return outside.status(); });
  app.post('/panel/api/pause', A, async () => { runner.pause(); return { paused: true }; });
  app.post('/panel/api/resume', A, async () => { runner.resume(); return { paused: false }; });
  app.get('/panel/api/safety', A, async () => ({ tierConfirmed: r.cfg.paidTierConfirmed, provider: r.llm.name, live: r.llm.live, withholding: r.withholdVisitors, killed: outside.killed, notes: outside.notes.slice(-20) }));

  app.get('/panel', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').header('content-security-policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'").send(PANEL_HTML));
  log('[resident] owner panel ready at /panel');
  return true;
}

const PANEL_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Resident control panel</title>
<style>
:root{color-scheme:dark;--bg:#12151a;--card:#1b2028;--ink:#e8edf2;--dim:#9aa6b2;--line:#2a313b;--ok:#00a888;--bad:#e24d8b;--warn:#e76624;--accent:#338ced}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,sans-serif;padding-bottom:80px}
header{padding:14px 16px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;background:var(--bg)}
h1{font-size:18px;margin:0}main{padding:12px 14px;max-width:720px;margin:auto}

.chatlog{max-height:46vh;overflow:auto;display:flex;flex-direction:column;gap:6px;margin:8px 0;padding:4px 0}.bub{max-width:85%;padding:8px 12px;border-radius:14px;background:#242a33;align-self:flex-start;white-space:pre-wrap}.bub.you{align-self:flex-end;background:#25507f}.bub.note{align-self:center;font-style:italic;color:var(--dim)}
nav{position:fixed;bottom:0;left:0;right:0;display:flex;background:#0e1115;border-top:1px solid var(--line);overflow-x:auto}
nav button{flex:0 0 auto;white-space:nowrap;min-width:76px;padding:14px 12px;background:none;border:0;color:var(--dim);font:inherit;font-size:14px}nav button.on{color:var(--ink);border-top:2px solid var(--accent)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0}.card h3{margin:0 0 4px;font-size:16px}.dim{color:var(--dim);font-size:14px}
button.b{font:inherit;font-weight:600;padding:14px 16px;border-radius:10px;border:0;margin:8px 8px 0 0;min-width:96px;color:#fff;background:#3a4452}
.yes{background:#00875f!important}.no{background:#b3374f!important}.alt{background:#2e5f9e!important}.danger{background:#b3374f!important;width:100%}
input{font:inherit;padding:14px;border-radius:10px;border:1px solid var(--line);background:#0e1115;color:var(--ink);width:100%;margin:8px 0}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:6px 4px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.bigbtns{display:flex;gap:10px;margin-top:14px}.bigbtns button.b{flex:1;min-height:66px;font-size:20px;margin:0;border-radius:14px}
.badge{display:inline-block;min-width:20px;padding:0 6px;margin-left:5px;border-radius:99px;background:var(--bad);color:#fff;font-size:12px;line-height:20px}
.seg{display:flex;gap:6px;margin-top:8px}.seg button{flex:1;padding:12px 4px;border-radius:10px;border:1px solid var(--line);background:#222a34;color:var(--ink);font:inherit}.seg button.on{background:var(--accent);border-color:var(--accent);font-weight:700}
.draftbox{white-space:pre-wrap;word-break:break-word;background:#0f1218;border:1px solid var(--line);border-radius:8px;padding:10px;font:14px/1.45 inherit;margin:8px 0;max-height:260px;overflow:auto}.outitem{border-top:1px solid var(--line);padding:10px 0}a.b{display:flex;align-items:center;justify-content:center;flex:1;min-height:66px;line-height:1.2;font-size:20px;font-weight:600;border-radius:14px;color:#fff;background:#3a4452;text-decoration:none;text-align:center;box-sizing:border-box}.bigbtns{flex-wrap:wrap}.kindtag{display:inline-block;padding:2px 9px;border-radius:99px;background:#2e3a4d;font-size:12px;margin-bottom:6px}
.hdot{display:inline-block;width:12px;height:12px;border-radius:50%;background:#555}.hdot.ok{background:#4cc38a}.hdot.warn{background:#e8b34a}.hdot.bad{background:#e5575b}
.pill{display:inline-block;padding:2px 8px;border-radius:99px;background:#2a313b;font-size:12px}.err{color:var(--bad)}
#glance{position:sticky;top:57px;z-index:5;display:flex;align-items:center;gap:10px;padding:8px 16px;background:#12161d;border-bottom:1px solid var(--line);font-size:13px;color:#aab3c2}#glance .g{flex:1;display:flex;gap:12px;flex-wrap:wrap;align-items:center}#glance .g b{color:#e6ebf2}#glance .stop{flex:0 0 auto;min-height:40px;padding:0 14px;border-radius:10px;border:0;background:#b3374a;color:#fff;font-weight:800;font-size:14px}#glance .stop.on{background:#1f8f4e}
#toast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%) translateY(20px);opacity:0;pointer-events:none;background:#1f2630;color:#fff;border:1px solid #3a4658;padding:10px 18px;border-radius:22px;font-size:15px;box-shadow:0 6px 20px #000a;transition:.25s;z-index:50;max-width:90vw}#toast.show{opacity:1;transform:translateX(-50%)}#toast.bad{background:#5a2229;border-color:#a04050}
nav::after{content:'';position:sticky;right:0;flex:0 0 26px;background:linear-gradient(90deg,transparent,#0e1115)}
</style></head><body><header><h1 id="t">Resident panel</h1><button class="b" id="out" style="margin:0;display:none">Log out</button></header><div id="glance"></div><main id="m"></main><nav id="n"></nav><div id="toast" role="status"></div>
<script>
const $=s=>document.querySelector(s);
function h(tag,a,...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(a||{})){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v)}for(const c of kids.flat()){if(c==null)continue;e.append(c.nodeType?c:document.createTextNode(String(c)))}return e}
async function api(p,o){const r=await fetch('/panel/api/'+p,Object.assign({credentials:'same-origin',headers:{'x-panel':'1','content-type':'application/json'}},o||{}));if(r.status===401){login();throw new Error('login')}return r.json()}
const post=(p,b)=>api(p,{method:'POST',body:JSON.stringify(b||{})});
const aud=c=>'$'+(c/100).toFixed(2);
let tab=location.hash.slice(1)||'approvals';
const row2=(k,v)=>h('tr',{},h('td',{class:'dim'},k),h('td',{},String(v)));
async function sitesCard(){const d=await api('sites').catch(()=>null);if(!d)return null;const lv={read:'Read only',post:'May post as its own account',message:'May also message people'};
 const acc=d.accounts.map(a=>h('div',{class:'row'},h('span',{style:'flex:1'},a.site+' as '+a.handle+' ('+a.status+')'),h('select',{onchange:async(ev)=>{await post('sites/trust',{host:a.site,level:ev.target.value});show()}},['read','post','message'].map(k=>h('option',Object.assign({value:k},a.trust===k?{selected:''}:{}),lv[k])))));
 return h('div',{class:'card'},h('h3',{},'Its life on the internet'),h('div',{class:'dim'},d.outing.out?('Out now: '+(d.outing.topic||'')+(d.outing.here?' at '+d.outing.here.host:'')):'At home right now. It reads pages only; every site is read only unless you change it below.'),
  h('h4',{},'Accounts it made (through your approval)'),acc.length?acc:h('div',{class:'dim'},'None yet. When it wants one it asks on the Approvals tab.'),
  h('h4',{},'Places it likes and avoids'),d.sites.slice(0,12).map(x=>h('div',{class:'dim'},x.host+' · '+x.tag+' · '+x.visits+' visits · '+x.habit)),
  h('h4',{},'What it did out there (newest first)'),d.activity.slice(0,12).map(x=>h('div',{class:'dim'},(x.label||'')+' · '+x.site+' · '+x.what+(x.url?' ':''),x.url?h('a',{href:x.url,target:'_blank',rel:'noopener'},'link'):null))) }
const TABS=[['approvals','Approvals'],['inventions','Inventions'],['talk','Talk'],['tools','Tools'],['notify','Notifications'],['computer','Computer'],['health','Health'],['brains','Brains'],['overview','Overview'],['notes','Private notes'],['costs','Costs'],['accounts','Accounts'],['money','Money'],['visitors','Visitors'],['safety','Safety']];
let pend=0;
function nav(){const n=$('#n');n.replaceChildren(...TABS.map(([k,l])=>h('button',{class:k===tab?'on':'',onclick:()=>{tab=k;location.hash=k;nav();show()}},l,k==='approvals'&&pend?h('span',{class:'badge'},pend):null)))}
async function poll(){try{const o=await api('overview');if(o.pendingApprovals!==pend){pend=o.pendingApprovals;nav();document.title=(pend?'('+pend+') ':'')+'Resident panel'}}catch(e){}}
function login(){$('#n').replaceChildren();$('#out').style.display='none';const pw=h('input',{type:'password',placeholder:'Panel password',autocomplete:'current-password'});const msg=h('p',{class:'err'});
$('#m').replaceChildren(h('div',{class:'card'},h('h3',{},'Owner login'),pw,h('button',{class:'b yes',onclick:async()=>{const r=await fetch('/panel/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:pw.value})});if(r.ok){start()}else msg.textContent=(await r.json()).error}},'Log in'),msg))}
async function show(){const m=$('#m');try{await VIEWS[tab](m)}catch(e){if(e.message!=='login')m.replaceChildren(h('p',{class:'err'},'Something went wrong: '+e.message))}}
const VIEWS={
async approvals(m){const d=await api('approvals');const ob=await api('outbox');pend=d.pending.length;nav();const cards=d.pending.map(a=>h('div',{class:'card'},h('span',{class:'kindtag'},a.kind.replace('_',' ')+(a.cents?' · '+aud(a.cents):'')),h('h3',{},a.title),a.kind==='draft'?h('pre',{class:'draftbox'},a.payload.text):h('div',{class:'dim'},a.detail),a.kind==='workstation'?shotOf(a.id):null,h('div',{class:'dim'},'Expires '+new Date(a.expiresAt).toLocaleString()),
 h('div',{class:'bigbtns'},h('button',{class:'b yes',onclick:()=>decide(a.id,'approve')},'Approve'),h('button',{class:'b no',onclick:()=>decide(a.id,'deny')},'Deny')),
 a.scope&&a.kind!=='spend'&&a.kind!=='workstation'?h('button',{class:'b alt',onclick:()=>decide(a.id,'always')},'Always allow this'):null,
 a.kind==='spend'?h('button',{class:'b alt',onclick:()=>decide(a.id,'always',a.cents)},'Always allow up to '+aud(a.cents)):null));
 m.replaceChildren(...[...(cards.length?cards:[h('div',{class:'card'},h('h3',{},'Nothing waiting'),h('div',{class:'dim'},'When the Resident asks for something, it shows up here and in #admin-approvals on Discord.'))]),
  ob.items.length?h('div',{class:'card'},h('h3',{},'Outbox: drafts you approved, ready for you to send'),ob.items.map(x=>h('div',{class:'outitem'},h('b',{},x.kind.replace('_',' ')+': '+x.title),x.to?h('div',{class:'dim'},'To: '+x.to):null,h('pre',{class:'draftbox'},x.text),h('div',{class:'bigbtns'},h('button',{class:'b yes',onclick:(ev)=>{navigator.clipboard.writeText(x.text);ev.target.textContent='Copied'}},'Copy text'),x.to&&x.to.indexOf('@')>0?h('a',{class:'b alt',href:'mailto:'+x.to+'?subject='+encodeURIComponent(x.title)+'&body='+encodeURIComponent(x.text)},'Open in mail'):null,h('button',{class:'b no',onclick:async()=>{await post('outbox/'+x.id+'/done');show()}},'Done, remove'))))):null,
  d.rules.length?h('div',{class:'card'},h('h3',{},'Always-allow rules'),d.rules.map(x=>h('div',{},x.kind+' · '+x.scope+(x.maxCents?' · up to '+aud(x.maxCents):'')+' ',h('button',{class:'b no',style:'padding:6px 10px;min-width:0;margin:0',onclick:async()=>{await api('rules?kind='+encodeURIComponent(x.kind)+'&scope='+encodeURIComponent(x.scope),{method:'DELETE'});show()}},'Remove')))):null,
  h('div',{class:'card'},h('h3',{},'Recently decided'),h('table',{},d.recent.map(a=>h('tr',{},h('td',{},a.title),h('td',{},a.status+(a.viaRule?' (rule)':''))))))].filter(Boolean)) },
async computer(m){const d=await api('computer');if(!d.enabled){m.replaceChildren(h('div',{class:'card'},h('h3',{},'Computer'),h('div',{class:'dim'},'Not connected. Set RESIDENT_WORKSTATION_URL and RESIDENT_WORKSTATION_TOKEN to give the Resident its sandboxed computer.')));return}
 const v=d.view;
 m.replaceChildren(h('div',{class:'card'},h('h3',{},'Its own computer: '+(d.frozen?'FROZEN':d.reachable?'running ('+d.mode+')':'not reachable')),h('div',{class:'dim'},d.mode==='fetch'?'Reader mode: it can open and read pages (no scripts, no clicking or typing).':d.mode==='chromium'?'Real Chromium, locked in a Landlock sandbox (it cannot see any keys or files outside its own folder) and behind the policy proxy.':'Test mode.'),h('div',{class:'dim'},'Setting: '+d.toolMode+' (change it in Tools). Queued: '+d.queued+(d.proxy?' · proxy allowed '+d.proxy.allowed+' denied '+d.proxy.denied:'')),
  h('div',{class:'bigbtns'},d.frozen?h('button',{class:'b yes',onclick:async()=>{await post('computer',{frozen:false});show()}},'Resume'):h('button',{class:'b no',style:'font-size:20px;padding:20px',onclick:async()=>{await post('computer',{frozen:true});show()}},'STOP EVERYTHING NOW')),
  h('button',{class:'b alt',onclick:async()=>{await post('computer',{showScreen:!v.showScreen});show()}},v.showScreen?'Hide the public screen':'Show the public screen')),

 d.machine?h('div',{class:'card'},h('h3',{},'What its computer can do now'),h('div',{class:'dim'},'A private Linux home of its own, kept between days (root inside its own machine only: it is a pretend root, so it can install packages but still cannot touch your files or the host): run commands, write and edit files, install software, run servers and scheduled jobs, keep snapshots, and publish a small web page. Its browser keeps its cookies between days. It can ask you for an account on a site (you see the exact name, bio and reason in Approvals and tap yes or no); passwords go into an encrypted store and are only typed into the form, never shown. It will not solve CAPTCHAs, use a phone number, pay, or claim to be a person. It can reach only the sites below. It cannot see your files, keys or this app, and STOP kills everything it is running.'),h('div',{},'Running now: '+d.machine.running+' · scheduled: '+d.machine.cron+' · disk used: '+d.machine.diskMB+' MB · snapshots: '+(d.machine.snapshots.join(', ')||'none')+(d.machine.stopped?' · STOPPED':'')),h('div',{class:'dim'},'Root: '+(d.machine.fakeRoot?'yes (fake, sandboxed)':'no')+' · Sandbox: '+d.machine.sandbox+' · shell network allowed '+d.machine.shellNet.allowed+' denied '+d.machine.shellNet.denied),d.machine.site.length?h('div',{},'Its web page: ',h('a',{href:'/its-site/',target:'_blank',style:'color:var(--accent)'},'open it'),' ('+d.machine.site.length+' files)'):h('div',{class:'dim'},'No web page published yet.'),
  h('div',{class:'bigbtns'},h('button',{class:'b alt',onclick:async()=>{const n=prompt('Name for this snapshot (letters and numbers)','manual');if(!n)return;const x=await post('machine/admin',{op:'snapshot',name:n}).catch(()=>({text:'failed'}));alert(x.text||x.error||'done');show()}},'Take a snapshot'),h('button',{class:'b no',onclick:async()=>{if(!confirm('Wipe its machine back to empty? A snapshot called before-reset is kept.'))return;const x=await post('machine/admin',{op:'reset'}).catch(()=>({error:'failed'}));alert(x.text||x.error||'done');show()}},'Reset to a clean machine'))):null,
 d.machine?h('div',{class:'card'},h('h3',{},'Sites its machine may reach'),h('div',{class:'dim'},'Package registries and code hosts are on by default. Add a site to let it fetch from there; remove it to revoke. Nothing else gets through.'),h('div',{class:'dim'},'Default: '+d.machine.sites.defaults.join(', ')),
  d.machine.sites.allowed.map(x=>h('div',{class:'row'},h('span',{style:'flex:1'},x),h('button',{class:'b no',style:'width:auto',onclick:async()=>{await post('machine/sites',{op:'remove',host:x});show()}},'Remove'))),
  h('div',{class:'row'},h('input',{id:'siteadd',placeholder:'example.org',style:'flex:1;padding:12px;margin:8px 0;border-radius:10px;border:1px solid var(--line);background:#0f1218;color:inherit;font:inherit'}),h('button',{class:'b yes',style:'width:auto',onclick:async()=>{const v=$('#siteadd').value.trim();if(!v)return;try{await post('machine/sites',{op:'add',host:v})}catch(e){alert('That site was refused.')}show()}},'Allow')),
  h('div',{class:'seg'},h('button',{class:d.machine.sites.any?'on':'',onclick:async()=>{if(!d.machine.sites.any&&!confirm('Let its machine reach ANY public website (still never private addresses or this server)? It can then send data anywhere on the web. Only if you are sure.'))return;await post('machine/sites',{op:'any',on:!d.machine.sites.any});show()}},'Any public site: '+(d.machine.sites.any?'ON (tap to turn off)':'off')))):null,
 await sitesCard(),
 h('div',{class:'card'},h('h3',{},'Show it something'),h('div',{class:'dim'},'Give it a page to open or something to search. It reads it like anything else (you will see it in the log below).'),h('input',{id:'tryq',placeholder:'https://... or words to search',style:'width:100%;box-sizing:border-box;padding:12px;margin:8px 0;border-radius:10px;border:1px solid var(--line);background:#0f1218;color:inherit;font:inherit'}),h('div',{class:'bigbtns'},h('button',{class:'b yes',onclick:async()=>{const q=$('#tryq').value.trim();if(!q)return;const isurl=/^https?:/.test(q);const x=await post('computer/try',isurl?{do:'open',url:q}:{do:'search',query:q});alert(x.ok?'Done: '+x.text:'It could not: '+(x.text||'try another'));show()}},'Go'))),
 h('div',{class:'card'},h('h3',{},'Now on screen'),h('div',{class:'dim'},v.url?(v.title+' · '+v.url+' · page '+v.page):'Nothing open.'),h('div',{},v.excerpt||'(nothing readable)')),
 h('div',{class:'card'},h('h3',{},'Safety checks'),(d.preflight.length?d.preflight:['No problems found.']).map(x=>h('div',{class:'dim'},x))),
 h('div',{class:'card'},h('h3',{},'What it did'),h('table',{},d.log.map(l=>h('tr',{},h('td',{},new Date(l.ts).toLocaleTimeString()),h('td',{},l.do),h('td',{},String(l.target).slice(0,60)),h('td',{},l.ok?'ok':'no'))))),
 h('div',{class:'card'},h('h3',{},'Its files'),(d.fileInfo&&d.fileInfo.length?d.fileInfo.slice(0,40).map(f=>h('div',{class:'row'},h('span',{style:'flex:1;word-break:break-all'},f.name),h('span',{class:'dim'},(f.size<1024?f.size+' B':f.size<1048576?(f.size/1024).toFixed(1)+' KB':(f.size/1048576).toFixed(1)+' MB')+' · '+(f.at?new Date(f.at).toLocaleString():'')))):h('div',{class:'dim'},d.files.length?d.files.join(', '):'None yet.'))))},
async tools(m){const d=await api('tools');
 m.replaceChildren(h('div',{class:'card'},h('h3',{},'What it may do on its own'),h('div',{class:'dim'},'Auto = just does it and logs it. Ask = waits for your tap. Off = never. The hard no-go rules (no CAPTCHA tricks, no pretending to be human, no adult/gambling/crypto sites, no card details) and the kill switch always apply.')),
  ...d.tools.map(t=>h('div',{class:'card'},h('h3',{},t.label),h('div',{class:'dim'},t.help),h('div',{class:'seg'},t.modes.map(md=>h('button',{class:md===t.mode?'on':'',onclick:async()=>{await post('tools',{tool:t.id,mode:md});show()}},md[0].toUpperCase()+md.slice(1)))))),
  h('div',{class:'card'},h('h3',{},'Phone alerts (ntfy)'),h('div',{class:'dim'},d.alerts.enabled?'On. Sent '+d.alerts.sent+' so far'+(d.alerts.lastError?' · last error: '+d.alerts.lastError:'')+'.':'Off. Set RESIDENT_NTFY_TOPIC on the server to turn on alerts for surprising moments and approvals.')),
  h('div',{class:'card'},h('h3',{},'Activity log'),d.activity.length?h('table',{},d.activity.map(l=>h('tr',{},h('td',{class:'dim'},new Date(l.at).toLocaleTimeString()),h('td',{},l.tool.replace('_',' ')),h('td',{},l.what),h('td',{},l.outcome)))):h('p',{class:'dim'},'Nothing yet.')))},
async notify(m){const d=await api('notify');
 const b64=s=>{const p='='.repeat((4-s.length%4)%4);const r=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(r,c=>c.charCodeAt(0))};
 const when=t=>new Date(t).toLocaleString();
 const qr=h('div',{class:'qr'});if(d.ntfy.qr)qr.innerHTML=d.ntfy.qr;
 const status=h('div',{class:'dim'},'');
 const enable=async()=>{try{if(!('serviceWorker' in navigator)||!('PushManager' in window)){status.textContent='This browser cannot do push. On iPhone: Share, then Add to Home Screen, then open it from the home screen.';return}
  const reg=await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;
  if(await Notification.requestPermission()!=='granted'){status.textContent='Notifications were blocked for this site.';return}
  const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(d.push.publicKey)});
  await post('push/subscribe',{subscription:sub.toJSON()});status.textContent='This device will now get alerts.';show()}catch(e){status.textContent='Could not turn on push: '+e.message}};
 const from=h('input',{type:'number',min:'0',max:'23',value:d.quiet?d.quiet.from:22,style:'width:60px'}),to=h('input',{type:'number',min:'0',max:'23',value:d.quiet?d.quiet.to:7,style:'width:60px'});
 m.replaceChildren(
 h('div',{class:'card'},h('h3',{},'Set up phone alerts'),h('ol',{},h('li',{},'Install the free ntfy app (or open the link below) and subscribe to your topic.'),h('li',{},'Or add this site to your home screen (iPhone: Share, Add to Home Screen) and tap Enable push below.'),h('li',{},'Press Send test notification. It should buzz within seconds.')),
  h('button',{class:'b yes',onclick:async()=>{try{const x=await post('notify/test');status.textContent=x.ok?'Sent.':'Tried, but it failed: '+(x.record&&x.record.error||'unknown');show()}catch(e){status.textContent='Could not send: '+e.message}}},'Send test notification'),status),
 h('div',{class:'card'},h('h3',{},'ntfy'),d.ntfy.enabled?h('div',{},h('div',{class:'dim'},'Server '+d.ntfy.server+' · topic (keep it private):'),h('div',{style:'font-family:monospace;word-break:break-all;margin:6px 0'},d.ntfy.topic),h('a',{href:d.ntfy.link},'Open subscribe link'),qr):h('div',{class:'dim'},'Off. Set RESIDENT_NTFY_TOPIC on the server to a long random name.')),
 h('div',{class:'card'},h('h3',{},'Push to this device'),h('div',{class:'dim'},d.push.enabled?('Your devices: '+d.push.owners+' · public subscribers: '+d.push.subscribers):'Off. The server needs RESIDENT_VAPID_PUBLIC and RESIDENT_VAPID_PRIVATE (run deploy/gen-vapid.sh).'),d.push.enabled?h('button',{class:'b alt',onclick:enable},'Enable push on this device'):null),
 h('div',{class:'card'},h('h3',{},'Quiet hours'),h('div',{class:'dim'},(d.quiet?'Muted from '+d.quiet.from+':00 to '+d.quiet.to+':00':'Off')+' · time zone '+d.tz+' · at most '+d.maxPerHour+' alerts an hour'),
  h('div',{},'From ',from,' to ',to,' o-clock ',h('button',{class:'b alt',style:'min-width:0',onclick:async()=>{await post('notify/quiet',{from:Number(from.value),to:Number(to.value)});show()}},'Save'),h('button',{class:'b no',style:'min-width:0',onclick:async()=>{await post('notify/quiet',{off:true});show()}},'Off'))),
 h('div',{class:'card'},h('h3',{},'Last 20 sent'),d.history.length?h('table',{},d.history.map(x=>h('tr',{},h('td',{class:'dim'},when(x.ts)),h('td',{},x.kind),h('td',{},x.title+': '+x.message),h('td',{},x.ok?'sent via '+x.channels.join(', '):'failed '+(x.error||''))))):h('p',{class:'dim'},'Nothing sent yet.')))},
async health(m){const d=await api('health');const dot=l=>h('span',{class:'hdot '+l});const at=t=>new Date(t).toLocaleString();
 m.replaceChildren(h('div',{class:'card'},h('h3',{},'Health ',h('span',{class:'pill'},d.worst==='ok'?'all good':d.worst==='warn'?'check soon':'needs a look')),h('div',{class:'dim'},'Read-only. Refreshes when you open this tab.'),h('table',{},d.lines.map(l=>h('tr',{},h('td',{},dot(l.level)),h('td',{class:'dim'},l.label),h('td',{},l.value))))),
  h('div',{class:'card'},h('h3',{},'Model quota today'),d.router?h('table',{},h('tr',{},h('th',{},'Model'),h('th',{},'Used'),h('th',{},'Left'),h('th',{},'State')),d.models.map(x=>h('tr',{},h('td',{},x.model),h('td',{},x.callsToday+(x.dayLimit?' / '+x.dayLimit:'')),h('td',{},x.quotaLeft===null?'-':x.quotaLeft),h('td',{},x.state)))):h('div',{class:'dim'},'Single-model mode.'),d.resetsAt?h('div',{class:'dim'},'Quotas reset at '+at(d.resetsAt)+' (midnight Pacific).'):null),
  h('div',{class:'card'},h('h3',{},'Last 5 errors'),d.errors.length?h('table',{},d.errors.map(e=>h('tr',{},h('td',{class:'dim'},at(e.ts)),h('td',{},e.where),h('td',{},e.message)))):h('p',{class:'dim'},'None recently.')))},
async brains(m){const b=await api('brains');
 if(!b.router){m.replaceChildren(h('div',{class:'card'},h('h3',{},'Brains'),h('div',{class:'dim'},'Single-model mode. Set RESIDENT_ROUTER=free to rotate through the free-tier models.'),h('table',{},(b.models||[]).map(x=>h('tr',{},h('td',{},x.model),h('td',{},x.callsToday+' calls'))))));return}
 const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<90?s+'s ago':Math.round(s/60)+' min ago'};
 const left=t=>{const s=Math.max(0,Math.round((t-Date.now())/1000));return s<90?s+'s':Math.round(s/60)+' min'};
 const col=x=>x.state==='ready'?'#7fd18b':x.state==='cooldown'||x.state==='breaker'?'#ef6f6f':'#e8c45a';
 m.replaceChildren(h('div',{class:'card'},h('h3',{},'Brains'),h('div',{class:'dim'},'Quota day (Pacific) '+b.day+' · resets in '+left(b.resetsAt)+' · using at most '+Math.round(b.headroom*100)+'% of every limit')),
 ...b.models.map(x=>h('div',{class:'card'},h('h3',{},x.model+' ',h('span',{style:'color:'+col(x)},'● '+x.state)),
  h('table',{},row2('Calls today',x.callsToday+(x.dayLimit?' of '+x.dayLimit:'')),row2('Quota left today',x.quotaLeft===null?'no limit set':x.quotaLeft),row2('This minute',x.callsThisMinute+' calls · '+x.tokensThisMinute+' tokens'),row2('Tokens today',x.tokensToday),row2('Rate limited today',x.rateLimitedToday),row2('Errors today',x.errorsToday),
   x.cooldownUntil?row2('Cooldown','resumes in '+left(x.cooldownUntil)):null,x.breakerUntil?row2('Breaker open','skipped for '+left(x.breakerUntil)):null),
  x.recentErrors.length?h('div',{class:'dim'},x.recentErrors.map(e=>h('div',{},ago(e.ts)+' · '+e.status+' · '+e.message))):null)))},
async inventions(m){const d=await api('inventions');const st={kept:'kept',trial:'on trial',disabled:'switched off'};
 m.replaceChildren(h('div',{class:'card'},h('h3',{},'What it has invented'),h('div',{class:'dim'},'Scripts run in a sealed sandbox (no files, no network, 50 ms, 2 MB). Switch any of them off, or roll the whole list back one step. Scripts used today: '+d.runsToday+' of 20.'),
  h('div',{class:'bigbtns'},h('button',{class:'b alt',onclick:async()=>{if(confirm('Roll the list of inventions back to just before the latest change?')){await api('inventions-rollback',{method:'POST'});show()}}},'Roll back one step ('+d.snapshots+' saved)'))),
  h('div',{class:'card'},h('h3',{},'Inventions'),!d.list.length?h('div',{class:'dim'},'Nothing yet.'):d.list.filter(x=>x.status!=='discarded').map(x=>h('div',{class:'outitem'},h('b',{},x.name+' ('+x.kind+', '+(st[x.status]||x.status)+')'),h('div',{class:'dim'},x.text||''),x.script?h('pre',{class:'draftbox'},x.script):null,x.lastError?h('div',{class:'dim'},'last problem: '+x.lastError):null,
   h('button',{class:'b '+(x.status==='disabled'?'alt':'no'),style:'min-width:0',onclick:async()=>{await api('inventions/'+x.id+'/'+(x.status==='disabled'?'enable':'disable'),{method:'POST'});show()}},x.status==='disabled'?'Switch on':'Switch off')))),
  h('div',{class:'card'},h('h3',{},'Wishes for the world'),h('div',{class:'dim'},'Things it would like to be able to do. Reviewed each round; mark what you have seen or done.'),!d.wishes.length?h('div',{class:'dim'},'None yet.'):d.wishes.map(w=>h('div',{class:'outitem'},h('b',{},w.text),h('div',{class:'dim'},'day '+(w.day+1)+' · '+w.status+' · from '+w.from),
   ['seen','done','declined'].map(k=>h('button',{class:'b alt',style:'min-width:0;margin-right:6px',onclick:async()=>{await api('wishes/'+w.id+'/'+k,{method:'POST'});show()}},k))))))},
async talk(m){const d=await api('chat');const box=h('div',{class:'chatlog'});const draw=(msgs)=>{box.replaceChildren(...msgs.map(x=>h('div',{class:'bub '+x.from},x.text)));box.scrollTop=box.scrollHeight};draw(d.msgs);const inp=h('input',{placeholder:'Say something, or ask it to do something',maxlength:'300'});const st=h('div',{class:'dim'},d.chat.line);const go=async()=>{const t=inp.value.trim();if(!t)return;inp.value='';draw(d.msgs.concat([{from:'you',text:t}]));st.textContent='Thinking...';try{const r=await post('chat',{text:t});d.msgs=d.msgs.concat([r.user,r.reply]);draw(d.msgs);st.textContent=r.chat.line}catch(e){st.textContent='That did not go through.'}};inp.addEventListener('keydown',e=>{if(e.key==='Enter')go()});m.replaceChildren(h('div',{class:'card'},h('h3',{},'Talk to it'),st,box,h('div',{class:'row'},inp,h('button',{class:'b yes',onclick:go},'Send')),h('div',{class:'dim'},'You are the owner here. Things you ask for are proposals: it can look things up on its own, but anything that sends, posts, signs up or buys still waits for your tap in Approvals.')),h('div',{class:'card'},h('h3',{},'Recent visitor chats'),d.visitors.length?d.visitors.map(v=>h('div',{class:'outitem'},h('b',{},v.name),v.msgs.map(x=>h('div',{class:'dim'},(x.from==='you'?'They: ':'It: ')+x.text)))):h('div',{class:'dim'},'Nobody yet.')))},
async notes(m){const d=await api('notes');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Private notes'),h('div',{class:'dim'},'Only you can read these. It writes them to itself each night; they shape what it does next.')),
  ...d.notes.map(n=>h('div',{class:'card'},h('div',{class:'dim'},'Day '+(n.day+1)),h('div',{},n.text))),
  h('div',{class:'card'},h('h3',{},'Goals'),d.goals.map(g=>h('div',{},(g.status==='achieved'?'✅ ':g.status==='dropped'?'🍂 ':'🎯 ')+g.text+' · '+Math.round(g.progress*100)+'%'))),
  h('div',{class:'card'},h('h3',{},'Drives'),h('div',{},'Restless '+d.drives.boredom+' · Curious '+d.drives.curiosity)))},
async overview(m){const o=await api('overview');const row=(k,v)=>h('tr',{},h('td',{class:'dim'},k),h('td',{},String(v)));
 m.replaceChildren(h('div',{class:'card'},h('h3',{},o.name+' · day '+o.day),h('div',{class:'dim'},o.time+' · feeling '+o.mood+' · '+o.status)),
 h('div',{class:'card'},h('table',{},row('Mind',o.live?o.provider+' (live)':'mock (free)'),row('Resting',o.resting?'yes: '+o.restReason:'no'),row('Calls today',o.callsToday),row('Spent today','US$'+o.costTodayUsd+' of US$'+o.budgetUsd),row('Self-model version','v'+o.selfVersion),row('Paused',o.paused?'yes':'no'),row('Last error',o.lastError||'none'),
  Object.entries(o.outside).map(([k,v])=>row('Outside · '+k,v)))),
 h('div',{class:'card'},h('button',{class:'b '+(o.paused?'yes':'alt'),onclick:async()=>{await post(o.paused?'resume':'pause');show()}},o.paused?'Resume life':'Pause life'),
  h('button',{class:'b danger',onclick:async()=>{if(confirm(o.outside.killed?'Switch the outside world back on?':'Switch OFF everything outside (web, computer, accounts, selling, spending)?')){await post('kill',{on:!o.outside.killed});show()}}},o.outside.killed?'Outside is OFF: tap to switch on':'KILL SWITCH: switch off everything outside')))},
async costs(m){const c=await api('costs');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Spend by day'),h('div',{class:'dim'},'Daily cap US$'+c.budgetUsd+' · provider '+c.provider),h('table',{},h('tr',{},h('th',{},'Day'),h('th',{},'Calls'),h('th',{},'US$')),c.byDay.map(d=>h('tr',{},h('td',{},d.day),h('td',{},d.calls),h('td',{},d.cost.toFixed(4)))))))},
async accounts(m){const a=await api('accounts');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Accounts the Resident has'),h('div',{class:'dim'},'Computer: '+a.computer+' · Mailbox: '+a.mail+'. Passwords live only in the encrypted vault and are never shown.'),a.accounts.length?h('table',{},a.accounts.map(x=>h('tr',{},h('td',{},x.site),h('td',{},x.handle),h('td',{},x.status+(x.note?' ('+x.note+')':''))))):h('p',{class:'dim'},'None yet.')))},
async money(m){const d=await api('money');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Wallet '+aud(d.balanceCents)+' AUD'),h('div',{class:'dim'},'Payments: '+d.payments+' · Reconciliation: '+(d.reconcile.ok?'OK':'PROBLEM: '+d.reconcile.problems.join('; '))),h('p',{},'Sales '+aud(d.totals.sale||0)+' · Spent '+aud(-(d.totals.spend||0))),h('a',{href:'/panel/api/money.csv'},'Download CSV')),
 h('div',{class:'card'},h('h3',{},'Listings'),d.listings.length?h('table',{},d.listings.map(l=>h('tr',{},h('td',{},l.title),h('td',{},aud(l.priceCents)),h('td',{},l.status+' · sold '+l.sold)))):h('p',{class:'dim'},'Nothing listed.')),
 h('div',{class:'card'},h('h3',{},'Ledger'),h('table',{},d.entries.map(e=>h('tr',{},h('td',{},new Date(e.ts).toLocaleDateString()),h('td',{},e.kind),h('td',{},aud(e.cents)),h('td',{class:'dim'},e.memo))))))},
async visitors(m){const v=await api('visitors');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Visitors'),h('table',{},v.visitors.map(x=>h('tr',{},h('td',{},x.name),h('td',{class:'dim'},'familiarity '+Math.round(x.familiarity)),h('td',{},h('button',{class:'b no',style:'padding:6px 10px;min-width:0;margin:0',onclick:async()=>{await post('block/'+encodeURIComponent(x.id));show()}},'Block')))))),
 h('div',{class:'card'},h('h3',{},'Exhibition'),v.exhibit.map(x=>h('div',{},h('b',{},x.title),' by '+x.by+' · '+x.status+' ',x.status==='shown'?h('button',{class:'b no',style:'padding:6px 10px;min-width:0;margin:0',onclick:async()=>{await post('exhibit/'+x.id+'/hide');show()}},'Hide'):null))))},
async safety(m){const s=await api('safety');m.replaceChildren(h('div',{class:'card'},h('h3',{},'Safety'),h('table',{},h('tr',{},h('td',{class:'dim'},'Provider'),h('td',{},s.live?s.provider+' (live)':'mock')),h('tr',{},h('td',{class:'dim'},'Paid tier confirmed'),h('td',{},s.tierConfirmed?'yes':'no')),h('tr',{},h('td',{class:'dim'},'Visitor text withheld from provider'),h('td',{},s.withholding?'YES (set RESIDENT_PAID_TIER_CONFIRMED=true on a paid key to lift)':'no')),h('tr',{},h('td',{class:'dim'},'Outside killed'),h('td',{},s.killed?'yes':'no')))),h('div',{class:'card'},h('h3',{},'Recent notes'),s.notes.map(n=>h('div',{class:'dim'},n))))}};
function shotOf(id){const box=h('div',{class:'dim'},'Loading screenshot...');api('ws/shot/'+id).then(function(d){if(d.img){box.replaceChildren(h('img',{src:d.img,style:'width:100%;border-radius:8px;border:1px solid #444'}))}else{box.textContent='No screenshot was kept.'}}).catch(function(){box.textContent='Screenshot unavailable.'});return box}
let tt=0;function toast(msg,bad){const t=$('#toast');t.textContent=msg;t.className='show'+(bad?' bad':'');clearTimeout(tt);tt=setTimeout(()=>{t.className=''},3200);try{navigator.vibrate&&navigator.vibrate(bad?[15,40,15]:25)}catch(e){}}
async function decide(id,action,maxCents){try{const r=await post('approvals/'+id,{action,maxCents});if(r&&r.error)toast('Not done: '+r.error,true);else toast(action==='deny'?'Declined':action==='always'?'Approved, and remembered':'Approved ✓')}catch(e){if(e.message!=='login')toast('That did not go through',true)}glance();show()}
async function glance(){try{const[o,hl,c]=await Promise.all([api('overview'),api('health').catch(()=>null),api('computer').catch(()=>null)]);const g=$('#glance');const lines=(hl&&hl.lines)||[];const bk=lines.find(x=>x.label==='Last backup');const frozen=!!(c&&c.frozen);const st=frozen?'STOPPED':o.paused?'Paused':o.resting?'Resting':'Running';
g.replaceChildren(h('div',{class:'g'},h('span',{},h('span',{class:'hdot '+(frozen||o.paused?'bad':o.resting?'warn':'ok')}),' ',h('b',{},st)),h('span',{},'Spent ',h('b',{},'$'+o.costTodayUsd.toFixed(2)),' of $'+o.budgetUsd.toFixed(2)),bk?h('span',{},'Backup ',h('b',{},String(bk.value).split(' (')[0])):null,o.pendingApprovals?h('span',{},h('b',{},o.pendingApprovals),' waiting'):null),
c&&c.enabled?h('button',{class:'stop'+(frozen?' on':''),onclick:async()=>{if(frozen){await post('computer',{frozen:false});toast('Resumed')}else if(confirm('Stop its computer and everything it does outside right now?')){await post('computer',{frozen:true});toast('Stopped. Nothing outside will run.')}glance()}},frozen?'Resume':'STOP'):null)}catch(e){}}
async function start(){$('#out').style.display='';nav();show();glance()}
$('#out').onclick=async()=>{await fetch('/panel/logout',{method:'POST'});login()};
api('overview').then(o=>{$('#t').textContent=o.name+' · panel';start()}).catch(()=>login());
setInterval(()=>{if(document.visibilityState==='visible'){poll();glance();if(tab==='approvals')show()}},20000);
</script></body></html>`;
