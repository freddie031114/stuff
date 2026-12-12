import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import { renderMap } from './act2.js';
import { renderMomentCard, renderDayCard, renderWorkCard, baseUrl, momentImageHtml, dayImageHtml } from './share.js';
import { ROOT } from '../config.js';
import type { Resident } from './resident.js';
import { todayView } from './today.js';
import { RateLimiter } from './safety.js';
import type { ResidentRunner } from './runner.js';
import type { VisitorDesk } from './visitors.js';
import type { ChatDesk } from './chat.js';
import { PIECES, RECIPES } from './data.js';
import { W, H } from './state.js';
import { renderDoc, SECTIONS, SECTION_TITLE } from './self.js';
import { NODE_ITEM } from './world.js';
import { storyFeed, looksRaw, recap, renderBlog, renderRss, blogPosts } from './story.js';

export interface ApiDeps { r: Resident; runner: ResidentRunner; desk: VisitorDesk; chat?: ChatDesk; extra?: (app: FastifyInstance) => Promise<void> | void }

/** What a visitor may see. No keys, no prompts, no paths. */
/** The "brains" section: for every model in the router, calls today, quota left, cooldown and recent errors. */
export function brainsView(r: Resident) {
  const rt = r.llm.router;
  if (!rt) return { router: false, models: Object.entries(r.llm.stats.byModel).map(([model, calls]) => ({ model, callsToday: calls })), note: 'single-model mode' };
  return { router: true, ...rt.status() };
}

export function publicState(r: Resident, paused = false, ff = false) {
  const e = r.engine, me = e.me, t = e.time;
  const self = r.selfStore.latest();
  return {
    residentId: r.residentId, name: me.name, form: me.form, tick: e.tick,
    time: { label: t.label, day: t.day, hour: t.hour, minute: t.minute, season: t.season, daylight: Math.round(t.daylight * 100) / 100, dayOfYear: t.dayOfYear },
    weather: e.state.weather.kind, x: me.x, y: me.y, facing: me.facing, status: me.status, plan: me.plan ? { kind: me.plan.kind, label: me.plan.label, progress: Math.min(1, me.plan.ticks / me.plan.total) } : null,
    needs: Object.fromEntries(Object.entries(me.needs).map(([k, v]) => [k, Math.round(v)])), mood: me.mood.word, inventory: me.inventory,
    ...r.inner.purpose(), interests: r.interests.publicView(), adventures: r.adventures.publicView(), tone: r.inner.moodTone(), sky: r.wonders.s.sky ? { kind: r.wonders.s.sky.kind, label: r.wonders.s.sky.label } : null,
    thought: r.orch.thoughts[r.orch.thoughts.length - 1] ?? '', thoughtSeq: r.orch.thoughtSeq ?? 0, brain: r.orch.thoughtLog?.[r.orch.thoughtLog.length - 1]?.model ?? null, intent: r.orch.thoughtLog?.[r.orch.thoughtLog.length - 1]?.action ?? null, goals: r.inner.active.map((g) => ({ text: g.text, progress: r.inner.shown(g) })), goal: e.state.flags.goal?.text ?? null, selfVersion: self?.version ?? 0,
    resting: r.llm.resting, restReason: r.llm.resting ? r.llm.stats.restReason : null, provider: r.llm.name, live: r.llm.live, paused, ff,
    rev: `${e.state.structures.length}.${e.state.crops.reduce((a, c) => a + c.stage, 0)}.${e.state.ground.length}.${e.state.nextId}.${t.day}`,
    counts: { structures: e.state.structures.length, crops: e.state.crops.length, recipes: Object.keys(me.known).length, blueprints: Object.keys(me.blueprints).length, creations: e.state.creations.length, collapses: e.state.stats.collapses ?? 0 },
    lifeSpeed: r.cfg.lifeSpeed,
  };
}

export async function buildResidentApp(d: ApiDeps): Promise<FastifyInstance> {
  const { r, runner, desk } = d;
  const app = Fastify({ logger: false, trustProxy: process.env.TRUST_PROXY === '1', bodyLimit: 64 * 1024 });
  await app.register(cors, { origin: true });
  await app.register(websocket);
  const e = () => r.engine;
  const m = () => r.mem;
  const clientKey = (req: FastifyRequest) => String(req.ip);
  const pushLimit = new RateLimiter();

  app.get('/api/health', async () => ({ ok: true, app: 'The Resident', mode: 'resident', tick: e().tick, provider: r.llm.name, resting: r.llm.resting }));
  app.get('/api/resident', async () => publicState(r, runner.paused, runner.ff));
  app.get('/api/world', async () => {
    const eng = e();
    const nodes = eng.world.allNodes().filter((n) => !n.dead).map((n) => ({ id: n.id, k: n.kind, x: n.x, y: n.y, a: Math.round(n.amount * 10) / 10, m: n.max, l: n.logs }));
    return {
      w: W, h: H, terrain: Buffer.from(eng.world.terrain).toString('base64'), nodes,
      structures: eng.state.structures.map((p) => ({ id: p.id, k: p.kind, fn: PIECES[p.kind]?.fn, x: p.x, y: p.y, hp: Math.round(p.hp), max: p.maxHp, fuel: p.fuel, color: PIECES[p.kind]?.color })),
      crops: eng.state.crops.map((c) => ({ id: c.id, x: c.x, y: c.y, stage: c.stage })), ground: eng.state.ground, places: eng.me.places, pieces: Object.fromEntries(Object.entries(PIECES).map(([k, v]) => [k, { fn: v.fn, color: v.color }])),
      creations: eng.state.creations.slice(-30).map((c) => ({ id: c.id, kind: c.kind, title: c.title, day: c.day, quality: c.quality })),
    };
  });
  app.get('/api/journal', async (req) => {
    const q = req.query as any;
    if (q.kind === 'private') return [];
    return m().journal({ kind: q.kind || undefined, q: q.q ? String(q.q).slice(0, 60) : undefined, day: q.day !== undefined ? Number(q.day) : undefined, limit: Math.min(300, Number(q.limit ?? 100) || 100) + 40 }).filter((j) => j.kind !== 'private').slice(0, Math.min(300, Number(q.limit ?? 100) || 100));
  });
  app.get('/api/life', async () => r.inner.publicView());
  app.get('/api/feed', async (req) => storyFeed(r, { days: Math.min(60, Number((req.query as any).days ?? 14) || 14) }));
  app.get('/api/recap', async (req) => recap(r, Math.max(0, Number((req.query as any).since ?? 0) || 0)));
  app.get('/api/moments', async (req) => { const q = req.query as any; return r.moments.list({ sinceTick: Number(q.since ?? -1), minIntensity: Number(q.min ?? 1) || 1, limit: Number(q.limit ?? 100) || 100, kind: q.kind || undefined }); });
  app.get<{ Params: { id: string } }>('/api/moment/:id', async (req, reply) => r.moments.get(Number(req.params.id)) ?? reply.code(404).send({ error: 'unknown moment' }));
  /** "Watch it think": the live mind, transparently. Private notes are NOT included. */
  app.get('/api/mind', async () => {
    const w = r.wonders.promptLines();
    return { name: r.me.name, thoughts: (r.orch.thoughtLog ?? []).slice(-30).reverse(), goals: r.inner.publicView().goals.filter((g) => g.status === 'active'), mood: r.inner.publicView().mood, drives: r.inner.publicView().drives, beliefs: m().beliefs().slice(0, 6).map((b) => ({ statement: b.statement, confidence: Math.round(b.confidence * 100) / 100, source: b.source })), tastes: m().presentTastes().slice(0, 6).map((t) => ({ label: m().tasteLabel(t), affect: Math.round(t.affect * 100) / 100 })), needs: e().me.needs, sensing: w, live: r.llm.live, provider: r.llm.name, plan: e().me.plan ? e().me.plan!.label : null };
  });
  app.get('/api/poll', async () => r.interact.view());
  app.post<{ Body: { option?: string; visitorId?: string } }>('/api/poll/vote', async (req, reply) => { const b = req.body ?? {}; const res = r.interact.vote(String(b.option ?? ''), `${clientKey(req)}|${String(b.visitorId ?? '').slice(0, 24)}`); return res.ok ? res : reply.code(400).send(res); });
  app.post<{ Body: { kind?: string; visitorId?: string } }>('/api/nudge', async (req, reply) => { const b = req.body ?? {}; const res = r.interact.nudge(String(b.kind ?? ''), `${clientKey(req)}|${String(b.visitorId ?? '').slice(0, 24)}`); return res.ok ? res : reply.code(429).send(res); });
  app.get('/api/blog', async () => blogPosts(r));
  app.get('/blog', async (_req, reply) => reply.type('text/html; charset=utf-8').send(renderBlog(r)));
  app.get<{ Params: { id: string } }>('/blog/:id', async (req, reply) => reply.type('text/html; charset=utf-8').send(renderBlog(r, { post: Number(req.params.id) || -1 })));
  // share-preview pictures: drawn once on the Resident's computer, kept in memory; if it is busy or off we answer with the plain icon
  const og = new Map<string, { png: Buffer; at: number }>();
  const ogSend = async (key: string, html: string | null, reply: any) => {
    if (!html) return reply.code(404).send({ error: 'unknown' });
    let hit = og.get(key);
    if (!hit || Date.now() - hit.at > 6 * 3600_000) {
      const png = await r.workstation?.renderCard(html).catch(() => null);
      if (png) { hit = { png, at: Date.now() }; og.set(key, hit); if (og.size > 80) og.delete(og.keys().next().value as string); }
    }
    if (!hit) return reply.code(302).header('cache-control', 'no-store').header('location', '/icon-512.png').send();
    return reply.type('image/png').header('cache-control', 'public, max-age=3600').send(hit.png);
  };
  app.get<{ Params: { id: string } }>('/og/moment/:id.png', async (req, reply) => { const id = Number(req.params.id); return ogSend(`m${id}`, Number.isInteger(id) ? momentImageHtml(r, id) : null, reply); });
  app.get<{ Params: { n: string } }>('/og/day/:n.png', async (req, reply) => { const n = Number(req.params.n); return ogSend(`d${n}`, Number.isInteger(n) ? dayImageHtml(r, n) : null, reply); });
  app.get<{ Params: { id: string } }>('/moment/:id', async (req, reply) => { const h = renderMomentCard(r, Number(req.params.id), baseUrl(req.headers as any)); return h ? reply.type('text/html; charset=utf-8').send(h) : reply.code(404).type('text/plain').send('No such moment'); });
  app.get('/map', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(renderMap(r)));
  app.get<{ Params: { n: string } }>('/day/:n', async (req, reply) => { const h = renderDayCard(r, Number(req.params.n), baseUrl(req.headers as any)); return h ? reply.type('text/html; charset=utf-8').send(h) : reply.code(404).type('text/plain').send('No such day'); });
  app.get('/api/works', async () => r.works.list(30));
  app.get('/api/follow', async () => r.follow.publicView());
  app.get('/api/workshop', async () => r.workshop.publicView());
  app.get<{ Params: { id: string } }>('/work/:id', async (req, reply) => { const h = renderWorkCard(r, Number(req.params.id), baseUrl(req.headers as any)); return h ? reply.type('text/html; charset=utf-8').send(h) : reply.code(404).type('text/plain').send('No such work'); });
  app.get('/blog.rss', async (req, reply) => reply.type('application/rss+xml; charset=utf-8').send(renderRss(r, `${req.protocol}://${req.headers.host ?? 'localhost'}`)));
  app.get('/api/world2', async () => r.wonders.publicView());
  app.get('/api/changes', async (req) => { const q = req.query as any; return m().changes({ kind: q.kind || undefined, sinceDay: Number(q.since ?? 0) || 0, limit: Math.min(1000, Number(q.limit ?? 200) || 200) }); });
  app.get<{ Params: { id: string } }>('/api/episode/:id', async (req, reply) => { const ep = m().episode(Number(req.params.id)); return ep ?? reply.code(404).send({ error: 'unknown or forgotten' }); });
  app.get('/api/self', async () => {
    const all = r.selfStore.all();
    return { latest: all[all.length - 1] ?? null, versions: all.map((v) => ({ version: v.version, day: v.day, summary: v.summary, changes: v.changes, stays: v.stays })), sections: SECTIONS.map((s) => ({ id: s, title: SECTION_TITLE[s] })) };
  });
  app.get<{ Params: { v: string } }>('/api/self/:v', async (req, reply) => { const v = r.selfStore.get(Number(req.params.v)); return v ?? reply.code(404).send({ error: 'unknown version' }); });
  app.get<{ Params: { v: string } }>('/api/self/:v/md', async (req, reply) => { const v = r.selfStore.get(Number(req.params.v)); if (!v) return reply.code(404).send({ error: 'unknown version' }); return reply.type('text/markdown').send(renderDoc(v)); });
  app.get('/api/growth', async () => m().growth());
  app.get('/api/tastes', async () => m().tastes().filter((t) => t.count >= 2).slice(0, 80).map((t) => ({ ...t, label: m().tasteLabel(t) })));
  app.get('/api/beliefs', async () => m().beliefs(true));
  app.get('/api/skills', async () => m().skills());
  app.get('/api/wonder', async () => m().questions());
  app.get('/api/dayone', async () => {
    const all = r.selfStore.all();
    const g = m().growth();
    return { first: all[0] ?? null, latest: all[all.length - 1] ?? null, firstGrowth: g[0] ?? null, latestGrowth: g[g.length - 1] ?? null, firstJournal: m().journal({ kind: 'first_waking', limit: 1 })[0] ?? null, latestJournal: m().journal({ kind: 'reflection', limit: 1 })[0] ?? null, ledger: m().changes({ limit: 5000 }).length };
  });
  /** "Things I got wrong": beliefs that were replaced or abandoned, with what changed its mind. */
  app.get('/api/wrong', async () => m().beliefs(true).filter((b) => b.history.length || b.status === 'abandoned').map((b) => ({
    id: b.id, statement: b.statement, status: b.status, source: b.source, confidence: Math.round(b.confidence * 100) / 100, firstDay: b.first_day,
    changes: b.history.map((h) => ({ from: h.from, to: h.to, day: h.day, because: h.because, evidence: (h as any).evidence ?? [] })),
  })).sort((a, b) => (b.changes[b.changes.length - 1]?.day ?? 0) - (a.changes[a.changes.length - 1]?.day ?? 0)));
  /** The life story: milestones, chapters (weekly summaries), best and hardest moments. */
  app.get('/api/story', async () => {
    const db = m().db;
    const milestones = (db.prepare("SELECT day, kind, title FROM changes WHERE kind='identity' ORDER BY id LIMIT 12").all() as any[]).map((c) => ({ day: c.day, text: c.title }));
    const firsts = (db.prepare("SELECT day, kind, text FROM episodes WHERE kind IN ('build','discovery','collapse','sale','learned','account') AND importance >= 5 ORDER BY id LIMIT 400").all() as any[]);
    const seen = new Set<string>(); const firstOf: Array<{ day: number; text: string }> = [];
    for (const f of firsts) {
      let text = String(f.text);
      if (f.kind === 'learned') { // never show raw page text here: keep the question, drop a page dump
        const q = text.match(/^I looked up "[^"]+"/)?.[0];
        if (looksRaw(text) || /^On my computer/.test(text)) { if (!q) continue; text = q; }
      }
      if (seen.has(f.kind)) continue; seen.add(f.kind);
      firstOf.push({ day: f.day, text: `First ${f.kind === 'build' ? 'big build' : f.kind === 'learned' ? 'thing looked up' : f.kind}: ${text.slice(0, 160)}` });
    }
    const best = db.prepare('SELECT day, text FROM episodes ORDER BY valence DESC, importance DESC LIMIT 3').all() as any[];
    const hardest = db.prepare('SELECT day, text FROM episodes ORDER BY valence ASC, importance DESC LIMIT 3').all() as any[];
    return {
      name: r.me.name, days: e().time.day + 1, chapters: m().summaries(30).reverse().map((c) => ({ start: c.start_day, end: c.end_day, text: c.text })),
      milestones: [...milestones, ...firstOf].sort((a, b) => a.day - b.day), best: best.map((x) => ({ day: x.day, text: String(x.text).slice(0, 220) })), hardest: hardest.map((x) => ({ day: x.day, text: String(x.text).slice(0, 220) })),
      versions: r.selfStore.all().length, creations: e().state.creations.length, pieces: e().state.structures.length,
    };
  });
  app.get('/api/timelapse', async () => m().snapshots().map((s) => ({ day: s.day, ...s.snap })));
  app.get('/api/knowhow', async () => ({
    known: Object.entries(e().me.known).map(([id, k]) => { const rec = RECIPES.find((x) => x.id === id)!; return { id, day: k.day, how: k.how, story: k.story, inputs: rec.inputs, out: rec.out, skill: rec.skill }; }),
    hints: e().me.hints, blueprints: Object.values(e().me.blueprints), undiscovered: RECIPES.length - Object.keys(e().me.known).length,
  }));
  app.get('/api/stats', async () => ({ memory: m().stats(), llm: { provider: r.llm.name, live: r.llm.live, resting: r.llm.resting, callsToday: r.llm.stats.callsToday, costTodayUsd: Math.round(r.llm.stats.costTodayUsd * 10000) / 10000, budgetUsd: r.cfg.dailyBudgetUsd, costTotalUsd: Math.round(r.llm.stats.costTotalUsd * 10000) / 10000, byModel: r.llm.stats.byModel, lastModel: r.llm.stats.lastModel }, brains: brainsView(r), world: { seed: r.cfg.worldSeed, difficulty: r.cfg.difficulty }, spendByDay: m().spendByDay() }));
  app.get('/api/gallery', async () => ({ creations: e().state.creations.slice(-40).reverse(), exhibit: desk.exhibit.filter((x) => x.status === 'shown').slice(-30).reverse() }));
  app.get('/api/thoughts', async () => r.orch.thoughts.slice(-12));

  // ---------------------------------------------------------------- Talk: a conversation (strangers' words are untrusted data; no tools, no settings)
  if (d.chat) {
    const chat = d.chat;
    app.get<{ Querystring: { vid?: string } }>('/api/chat', async (req) => { const t = chat.thread(String(req.query.vid ?? '').slice(0, 40)); return { ...t, chat: chat.status(), notes: chat.publicNotes(), ai: true }; });
    app.get('/api/chat/status', async () => chat.status());
    app.post<{ Body: { name?: string; text?: string; visitorId?: string } }>('/api/chat', async (req, reply) => {
      const b = req.body ?? {};
      const res = await chat.send(String(b.visitorId ?? clientKey(req)), String(b.name ?? ''), String(b.text ?? ''), { ipKey: clientKey(req) });
      if (res.ok) return res;
      return reply.code(res.status === 'rate_limited' ? 429 : res.status === 'blocked' ? 403 : 400).send(res.status === 'rate_limited' ? { ...res, reply: 'That is a lot of messages. Let us pause for a bit and talk again soon.' } : res);
    });
  }

  // ---------------------------------------------------------------- dares from watchers: data it may accept or refuse, with cooldowns
  const dareHits = new Map<string, number[]>(); let dareDay = ''; let dareToday = 0;
  app.get('/api/audience', async () => r.audience.publicView());
  app.post<{ Body: { name?: string; newName?: string; kind?: string; target?: string; visitorId?: string } }>('/api/audience/name', async (req, reply) => {
    const b = req.body ?? {}, k = `${clientKey(req)}|${String(b.visitorId ?? '').slice(0, 24)}`;
    const res = r.audience.suggest(k, String(b.name ?? ''), String(b.kind ?? ''), String(b.target ?? ''), String(b.newName ?? ''));
    return res.ok ? res : reply.code(400).send(res);
  });
  app.get('/api/episodes', async (req) => r.episodes.publicView(Math.min(40, Number((req.query as any).limit ?? 10) || 10)));
  app.get('/api/ladder', async () => r.ladder.publicView());
  app.get('/api/neighbors', async () => r.neighbors.publicView());
  app.get('/api/creatures', async () => ({ ...r.creatures.publicView(), scene: r.creatures.sceneList() }));
  app.get('/api/adventures', async () => r.adventures.publicView());
  app.get('/api/today', async () => todayView(r));
  app.get('/api/outing', async () => r.sitelife.outingView());
  app.get('/api/sites', async () => ({ sites: r.sitelife.favourites() }));
  app.get('/api/inventions', async () => r.inventions.publicView());
  app.get('/api/islands', async () => r.islands.view());
  app.get('/api/wider', async () => { const v = r.verbs.publicView(); return { ...v, scene: { ...v.scene, bridges: r.projects.bridges(), glow: r.inventions.fx.glow(), kite: r.projects.kiteView(), bowl: r.inventions.fx.fx().bowl }, voyage: r.voyage.view(), projects: r.projects.view(), urges: r.urges.report() }; });
  app.get('/api/interests', async () => r.interests.publicView());
  app.post<{ Body: { name?: string; text?: string } }>('/api/dare', async (req, reply) => {
    const b = req.body ?? {}, k = clientKey(req), now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    if (dareDay !== day) { dareDay = day; dareToday = 0; }
    const hits = (dareHits.get(k) ?? []).filter((t) => now - t < 3_600_000);
    if (hits.length >= 3 || dareToday >= 40) return reply.code(429).send({ ok: false, why: 'Plenty of dares for now. Try again a little later.' });
    const res = r.adventures.addDare(String(b.name ?? ''), String(b.text ?? ''));
    if (!res.ok) return reply.code(400).send(res);
    hits.push(now); dareHits.set(k, hits); dareToday++;
    return res;
  });

  // ---------------------------------------------------------------- visitors (influence, not control)
  app.post<{ Body: { name?: string; text?: string; visitorId?: string } }>('/api/whisper', async (req, reply) => {
    const b = req.body ?? {};
    const res = desk.whisper(String(b.visitorId ?? clientKey(req)), String(b.name ?? 'Visitor'), String(b.text ?? ''), clientKey(req));
    if (res.status === 'rate_limited') return reply.code(429).send(res);
    if (res.status === 'blocked') return reply.code(403).send(res);
    return res;
  });
  app.post<{ Body: { name?: string; item?: string; n?: number; note?: string; visitorId?: string } }>('/api/offer', async (req, reply) => {
    const b = req.body ?? {};
    const res = desk.offer(String(b.visitorId ?? clientKey(req)), String(b.name ?? 'Visitor'), String(b.item ?? ''), Number(b.n ?? 1), String(b.note ?? ''));
    return res.ok ? res : reply.code(400).send(res);
  });
  app.post<{ Body: { name?: string; title?: string; text?: string; visitorId?: string } }>('/api/exhibit', async (req, reply) => {
    const b = req.body ?? {};
    const res = desk.submitExhibit(String(b.visitorId ?? clientKey(req)), String(b.name ?? 'Visitor'), String(b.title ?? ''), String(b.text ?? ''));
    return res.ok ? res : reply.code(400).send(res);
  });
  // ---------------------------------------------------------------- web push for the installed app (public: highlights and the daily story only)
  app.get('/api/computer', async () => (r.workstation ? { ...r.workstation.publicView(), latest: { topic: r.follow.s.topic || null, items: r.follow.s.items.slice(-4).reverse().map((i) => ({ title: i.title, source: i.source })) } } : { enabled: false }));
  app.get('/api/computer/screen.jpg', async (_req, reply) => { const b = r.workstation ? await r.workstation.screenshot() : null; return b ? reply.type('image/jpeg').header('cache-control', 'no-store').send(b) : reply.code(204).send(); });
  app.get('/api/push/key', async () => ({ enabled: !!r.push?.enabled, key: r.push?.enabled ? r.push.publicKey : '' }));
  app.post<{ Body: { subscription?: unknown } }>('/api/push/subscribe', async (req, reply) => {
    if (!pushLimit.allow(`sub:${clientKey(req)}`, 8, 3_600_000)) return reply.code(429).send({ ok: false, error: 'slow down' });
    const res = r.push?.subscribe(req.body?.subscription, 'public') ?? { ok: false, error: 'push is not set up' };
    return res.ok ? res : reply.code(400).send(res);
  });
  app.post<{ Body: { endpoint?: string } }>('/api/push/unsubscribe', async (req) => { if (req.body?.endpoint && typeof req.body.endpoint === 'string') r.push?.unsubscribe(req.body.endpoint); return { ok: true }; });
  app.get<{ Querystring: { since?: string } }>('/api/replies', async (req) => desk.recentReplies(Number(req.query.since ?? 0) || 0));
  app.get('/api/gifts/allowed', async () => ['berries', 'fruit', 'nuts', 'herbs', 'grain', 'branch', 'stone', 'flint', 'clay', 'sand', 'reeds', 'fish', 'mushrooms']);

  // ---------------------------------------------------------------- admin (token) — kill switch and control
  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    const token = r.cfg.adminToken;
    if (!token) return reply.code(403).send({ error: 'admin is disabled: set ADMIN_TOKEN' });
    const got = String(req.headers['x-admin-token'] ?? (req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (got !== token) return reply.code(401).send({ error: 'bad token' });
  };
  app.post('/api/admin/pause', { preHandler: requireAdmin }, async () => { runner.pause(); return { paused: true }; });
  app.post('/api/admin/resume', { preHandler: requireAdmin }, async () => { runner.resume(); return { paused: false }; });
  app.post<{ Params: { id: string } }>('/api/admin/block/:id', { preHandler: requireAdmin }, async (req) => { desk.block(req.params.id); return { ok: true }; });
  app.post<{ Params: { id: string } }>('/api/admin/exhibit/:id/hide', { preHandler: requireAdmin }, async (req) => { desk.hideExhibit(Number(req.params.id)); return { ok: true }; });
  app.get('/api/admin/status', { preHandler: requireAdmin }, async () => ({ llm: r.llm.stats, memory: m().stats(), paused: runner.paused, lastError: runner.lastError }));
  app.get('/api/admin/inventions', { preHandler: requireAdmin }, async () => r.inventions.ownerView());
  app.post<{ Params: { id: string; on: string } }>('/api/admin/inventions/:id/:on', { preHandler: requireAdmin }, async (req) => ({ ok: r.inventions.disable(Number(req.params.id), req.params.on !== 'enable') }));
  app.post('/api/admin/inventions-rollback', { preHandler: requireAdmin }, async () => ({ ok: r.inventions.rollback() }));
  app.post<{ Params: { id: string; status: string } }>('/api/admin/wishes/:id/:status', { preHandler: requireAdmin }, async (req) => ({ ok: ['open', 'seen', 'done', 'declined'].includes(req.params.status) && r.inventions.setWish(Number(req.params.id), req.params.status as any) }));
  if (d.extra) await d.extra(app);

  // ---------------------------------------------------------------- websocket: a small state message every tick
  app.get('/ws', { websocket: true }, (socket) => {
    const send = (msg: unknown) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg)); };
    send({ type: 'hello', state: publicState(r, runner.paused, runner.ff) });
    const off = runner.subscribe((msg) => send(msg));
    socket.on('message', (raw: Buffer) => { try { const msg = JSON.parse(raw.toString()); if (msg.type === 'ping') send({ type: 'pong' }); } catch { /* ignore */ } });
    socket.on('close', () => off());
  });

  // ---------------------------------------------------------------- static client
  const dist = path.join(ROOT, 'client/dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    // hashed files under /assets never change: let phones keep them (fast second visit); everything else (index, sw.js, manifest) revalidates
    await app.register(fastifyStatic, { root: dist, wildcard: false, cacheControl: false, setHeaders: (res, file) => { res.setHeader('cache-control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache'); } });
    app.setNotFoundHandler((req, reply) => ((req.url.startsWith('/api') || req.url.startsWith('/panel') || req.url.startsWith('/blog') || req.url.startsWith('/moment/') || req.url.startsWith('/work/') || req.url.startsWith('/day/')) ? reply.code(404).send({ error: 'not found' }) : reply.sendFile('index.html')));
  }
  void NODE_ITEM;
  return app;
}
