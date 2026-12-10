import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import type { ClientMessage, Newspaper } from '@town/shared';
import { ROOT } from '../config.js';
import type { SimRuntime } from '../sim/runtime.js';
import { calendarEntries } from '../sim/calendar.js';
import { characterDetail, graphView, snapshot, stats, timelineViews } from './views.js';
import { traceFact, whoKnowsWhat } from '../agent/gossip.js';
import { WORLD_EVENTS, triggerWorldEvent } from '../world/worldEvents.js';
import { registerVisitorRoutes } from './visitors.js';
import { newspaperFor, newspaperList } from '../sim/newspaper.js';
import { economyView } from '../sim/economy.js';
import { projectViews } from '../sim/projects.js';
import { ADMIN_HTML, adminView } from './admin.js';

export async function buildApp(rt: SimRuntime): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, trustProxy: process.env.TRUST_PROXY === '1' });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  const w = () => rt.world;

  // ---------------------------------------------------------------- public REST
  app.get('/api/health', async () => ({ ok: true, app: 'Tiny Town', tick: w().state.tick, provider: w().llm.stats.provider }));
  app.get('/api/map', async () => {
    const m = w().map;
    return { width: m.width, height: m.height, tiles: m.tiles, locations: m.locations, objects: m.objects, decorations: m.decorations };
  });
  app.get('/api/state', async () => snapshot(rt));
  app.get('/api/characters', async () =>
    w().chars.map((c) => ({ id: c.id, name: c.profile.name, job: c.profile.job?.title ?? null, mood: c.mood, action: c.action, locationId: c.locationId, appearance: c.profile.appearance, age: c.profile.age })),
  );
  app.get<{ Params: { id: string } }>('/api/characters/:id', async (req, reply) => {
    const d = characterDetail(w(), req.params.id);
    if (!d) return reply.code(404).send({ error: 'unknown character' });
    return d;
  });
  app.get<{ Querystring: { since?: string; limit?: string; char?: string; kind?: string; place?: string } }>('/api/events', async (req) => {
    const since = Number(req.query.since ?? 0) || 0;
    const limit = Math.min(500, Number(req.query.limit ?? 100) || 100);
    const { char, kind, place } = req.query;
    const filter = (e: { id: number; actors: string[]; kind: string; place?: string }) =>
      e.id > since && (!char || e.actors.includes(char)) && (!kind || kind.split(',').includes(e.kind)) && (!place || e.place === place);
    const ring = w().recentEvents;
    let out = ring.filter(filter);
    // older than the in-memory ring? fall back to the database
    if (w().db && ring.length && since < ring[0].id - 1) {
      const rows = w().db!.db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id ASC LIMIT ?').all(since, 2000) as any[];
      out = rows
        .map((r) => ({ id: r.id, tick: r.tick, day: r.day, time: r.time, kind: r.kind, actors: JSON.parse(r.actors), place: r.place ?? undefined, text: r.text, importance: r.importance }))
        .filter(filter);
    }
    return out.slice(-limit);
  });
  app.get('/api/newspapers', async () => newspaperList(w()));
  app.get<{ Params: { date: string } }>('/api/newspaper/:date', async (req, reply) => {
    const paper: Newspaper | null = newspaperFor(w(), req.params.date);
    if (!paper) return reply.code(404).send({ error: 'no newspaper for that date yet' });
    return paper;
  });
  app.get('/api/calendar', async () => calendarEntries(w()));
  app.get('/api/replay', async () => rt.replay());
  app.get('/api/stats', async () => stats(rt));
  app.get('/api/economy', async () => economyView(w()));
  app.get('/api/projects', async () => projectViews(w()));
  app.get('/api/relationships', async () => graphView(w()));
  app.get('/api/timeline', async () => timelineViews(w()));
  app.get('/api/gossip', async () => whoKnowsWhat(w()).map((g) => ({ id: g.root.id, kind: g.root.kind, text: g.root.text, about: g.root.subject, knownBy: g.knownBy, versions: g.versions })));
  app.get<{ Params: { id: string } }>('/api/gossip/:id/trace', async (req) => {
    const t = traceFact(w(), Number(req.params.id));
    return { root: t.root, steps: t.steps.map((s) => ({ ...s, fromName: s.from ? w().name(s.from) : null, toName: w().name(s.to) })) };
  });
  app.get('/api/world-events', async () => WORLD_EVENTS.filter((e) => e.visitor).map((e) => ({ id: e.id, label: e.label, description: e.description })));

  registerVisitorRoutes(app, rt);

  // ---------------------------------------------------------------- admin
  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    const token = rt.cfg.adminToken;
    if (!token) return reply.code(404).send({ error: 'admin disabled (set ADMIN_TOKEN)' });
    const auth = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? (req.headers['x-admin-token'] as string | undefined);
    if (auth !== token) return reply.code(401).send({ error: 'unauthorized' });
  };
  app.post('/api/admin/pause', { preHandler: requireAdmin }, async () => (rt.pause(), { paused: true }));
  app.post('/api/admin/resume', { preHandler: requireAdmin }, async () => (rt.resume(), { paused: false }));
  app.post('/api/admin/step', { preHandler: requireAdmin }, async () => {
    const r = await rt.step();
    return { tick: r.tick, events: r.events.length };
  });
  app.post<{ Body: { multiplier?: number } }>('/api/admin/speed', { preHandler: requireAdmin }, async (req, reply) => {
    const m = Number(req.body?.multiplier);
    if (!Number.isFinite(m) || m <= 0) return reply.code(400).send({ error: 'multiplier must be a positive number' });
    rt.setSpeed(m);
    return { speed: rt.speed };
  });
  app.post<{ Body: { kind?: string } }>('/api/admin/event', { preHandler: requireAdmin }, async (req, reply) => {
    if (!triggerWorldEvent(w(), String(req.body?.kind ?? ''))) return reply.code(400).send({ error: 'unknown event', known: WORLD_EVENTS.map((e) => e.id) });
    return { ok: true };
  });
  app.post<{ Body: { confirm?: boolean } }>('/api/admin/reset', { preHandler: requireAdmin }, async (req, reply) => {
    if (req.body?.confirm !== true) return reply.code(400).send({ error: 'send {"confirm": true} to reset the town' });
    await rt.reset();
    return { ok: true };
  });
  app.get('/api/admin/stats', { preHandler: requireAdmin }, async () => stats(rt));
  app.get('/api/admin/health', { preHandler: requireAdmin }, async () => adminView(rt));
  // the page itself is static (the token is asked for in the browser); the data endpoints above are what is protected
  app.get('/admin', async (_req, reply) => reply.header('cache-control', 'no-store').type('text/html').send(ADMIN_HTML));

  // ---------------------------------------------------------------- websocket
  app.get('/ws', { websocket: true }, (socket) => {
    rt.visitorJoined();
    const send = (m: unknown) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m));
    };
    send({ type: 'hello', snapshot: snapshot(rt) });
    const unsub = rt.subscribe((m) => send(m));
    socket.on('message', (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientMessage;
        if (msg.type === 'ping') send({ type: 'pong' });
        else if (msg.type === 'subscribe') send({ type: 'hello', snapshot: snapshot(rt) });
      } catch {
        /* ignore malformed */
      }
    });
    socket.on('close', () => {
      unsub();
      rt.visitorLeft();
    });
  });

  // ---------------------------------------------------------------- static client (production)
  const dist = path.join(ROOT, 'client/dist');
  if (fs.existsSync(path.join(dist, 'town.html')) || fs.existsSync(path.join(dist, 'index.html'))) {
    const entry = fs.existsSync(path.join(dist, 'town.html')) ? 'town.html' : 'index.html';
    await app.register(fastifyStatic, { root: dist, wildcard: false, index: entry });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api')) return reply.code(404).send({ error: 'not found' });
      return reply.sendFile(entry);
    });
  }

  return app;
}
