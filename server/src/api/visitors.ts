import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { SimRuntime } from '../sim/runtime.js';
import { RateLimiter, sanitizeVisitorText, type LimitRule } from '../safety/sanitize.js';
import { OFFERINGS, OFFERING_KINDS, dropOffering, notices, offeringPlaces, pinNotice, whisperTo } from '../sim/visitor.js';
import { WORLD_EVENTS, triggerWorldEvent } from '../world/worldEvents.js';

export const WHISPER_MAX = 140;
export const NOTE_MAX = 60;
export const NOTICE_MAX = 90;

export const LIMITS = {
  whisperIp: { max: 3, windowMs: 5 * 60_000 } as LimitRule,
  whisperIpHour: { max: 12, windowMs: 60 * 60_000 } as LimitRule,
  whisperGlobal: { max: 40, windowMs: 10 * 60_000 } as LimitRule,
  offeringIp: { max: 3, windowMs: 10 * 60_000 } as LimitRule,
  offeringGlobal: { max: 12, windowMs: 10 * 60_000 } as LimitRule,
  noticeIp: { max: 2, windowMs: 10 * 60_000 } as LimitRule,
  noticeGlobal: { max: 8, windowMs: 10 * 60_000 } as LimitRule,
  voteIp: { max: 6, windowMs: 10 * 60_000 } as LimitRule,
  /** at most one visitor-driven event per this many ms */
  eventCooldownMs: 3 * 60_000,
  sameEventCooldownMs: 15 * 60_000,
  voteWindowMs: 10 * 60_000,
};

const WhisperBody = z.object({ to: z.string().min(1).max(40), text: z.string().max(WHISPER_MAX * 6) });
const NoticeBody = z.object({ text: z.string().min(1).max(NOTICE_MAX * 6) });
const OfferingBody = z.object({ kind: z.enum(OFFERING_KINDS as [string, ...string[]]), place: z.string().min(1).max(40), note: z.string().max(NOTE_MAX * 6).optional() });
const VoteBody = z.object({ event: z.string().min(1).max(40) });

export interface VisitorBoard {
  limiter: RateLimiter;
  votes: Map<string, Map<string, number>>;
  lastEventAt: number;
  lastByEvent: Map<string, number>;
}

/** Visitor interaction endpoints: whispers, offerings, event votes. Every path is length-limited, filtered and rate limited. */
export function registerVisitorRoutes(app: FastifyInstance, rt: SimRuntime, now: () => number = Date.now): VisitorBoard {
  const board: VisitorBoard = { limiter: new RateLimiter(now), votes: new Map(), lastEventAt: 0, lastByEvent: new Map() };
  const ipOf = (req: FastifyRequest) => req.ip || 'unknown';
  const w = () => rt.world;

  const needed = () => Math.max(1, Math.min(3, rt.visitorCount()));
  const liveVotes = (ev: string) => {
    const m = board.votes.get(ev);
    if (!m) return 0;
    let n = 0;
    for (const [ip, t] of m) if (now() - t < LIMITS.voteWindowMs) n++;
    else m.delete(ip);
    return n;
  };
  const cooldownLeft = (ev: string) => {
    const a = LIMITS.eventCooldownMs - (now() - board.lastEventAt);
    const b = LIMITS.sameEventCooldownMs - (now() - (board.lastByEvent.get(ev) ?? -1e12));
    return Math.max(0, a, b);
  };

  app.get('/api/visitor/info', async () => ({
    whisperMax: WHISPER_MAX,
    noticeMax: NOTICE_MAX,
    noteMax: NOTE_MAX,
    offerings: OFFERING_KINDS.map((k) => ({ kind: k, label: OFFERINGS[k].label, icon: OFFERINGS[k].icon })),
    places: offeringPlaces(w()),
    events: WORLD_EVENTS.filter((e) => e.visitor).map((e) => ({ id: e.id, label: e.label, description: e.description, votes: liveVotes(e.id), needed: needed(), cooldownSec: Math.ceil(cooldownLeft(e.id) / 1000) })),
  }));

  app.post('/api/whisper', async (req, reply) => {
    const body = WhisperBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: 'Please choose a villager and write a short message.' });
    const ip = ipOf(req);
    for (const [key, rule] of [[`w:${ip}`, LIMITS.whisperIp], [`wh:${ip}`, LIMITS.whisperIpHour], ['w:*', LIMITS.whisperGlobal]] as Array<[string, LimitRule]>) {
      const c = board.limiter.check(key, rule);
      if (!c.ok) return reply.code(429).header('Retry-After', String(Math.ceil(c.retryAfterMs / 1000))).send({ ok: false, error: 'The wind needs a moment to rest. Try again soon.', retryAfterSec: Math.ceil(c.retryAfterMs / 1000) });
    }
    if (!w().char(body.data.to)) return reply.code(404).send({ ok: false, error: 'No such villager.' });
    const s = sanitizeVisitorText(body.data.text, { maxLen: WHISPER_MAX });
    if (!s.ok) return reply.code(422).send({ ok: false, error: s.reason });
    board.limiter.record(`w:${ip}`, LIMITS.whisperIp);
    board.limiter.record(`wh:${ip}`, LIMITS.whisperIpHour);
    board.limiter.record('w:*', LIMITS.whisperGlobal);
    const r = whisperTo(w(), body.data.to, s.text);
    return { ok: r.ok, text: s.text, stripped: !!s.stripped };
  });

  app.post('/api/offering', async (req, reply) => {
    const body = OfferingBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: 'Choose an offering and a place.' });
    const ip = ipOf(req);
    for (const [key, rule] of [[`o:${ip}`, LIMITS.offeringIp], ['o:*', LIMITS.offeringGlobal]] as Array<[string, LimitRule]>) {
      const c = board.limiter.check(key, rule);
      if (!c.ok) return reply.code(429).header('Retry-After', String(Math.ceil(c.retryAfterMs / 1000))).send({ ok: false, error: 'You have been generous! Please wait a little before leaving another gift.', retryAfterSec: Math.ceil(c.retryAfterMs / 1000) });
    }
    let note: string | undefined;
    if (body.data.note && body.data.note.trim()) {
      const s = sanitizeVisitorText(body.data.note, { maxLen: NOTE_MAX });
      if (!s.ok) return reply.code(422).send({ ok: false, error: s.reason });
      note = s.text;
    }
    const r = dropOffering(w(), body.data.kind as any, body.data.place, note);
    if (!r.ok) return reply.code(409).send({ ok: false, error: r.reason });
    board.limiter.record(`o:${ip}`, LIMITS.offeringIp);
    board.limiter.record('o:*', LIMITS.offeringGlobal);
    return { ok: true, item: { id: r.item!.id, name: r.item!.name, place: r.item!.locId } };
  });

  app.get('/api/notices', async () => notices(w()).map((n) => ({ id: n.id, text: n.text, day: n.day, readBy: n.readBy.length })).reverse());

  app.post('/api/notice', async (req, reply) => {
    const body = NoticeBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: 'Write a short note to pin up.' });
    const ip = ipOf(req);
    for (const [key, rule] of [[`n:${ip}`, LIMITS.noticeIp], ['n:*', LIMITS.noticeGlobal]] as Array<[string, LimitRule]>) {
      const c = board.limiter.check(key, rule);
      if (!c.ok) return reply.code(429).header('Retry-After', String(Math.ceil(c.retryAfterMs / 1000))).send({ ok: false, error: 'The board is full of your notes for now. Try again in a little while.', retryAfterSec: Math.ceil(c.retryAfterMs / 1000) });
    }
    const s = sanitizeVisitorText(body.data.text, { maxLen: NOTICE_MAX });
    if (!s.ok) return reply.code(422).send({ ok: false, error: s.reason });
    const r = pinNotice(w(), s.text);
    if (!r.ok) return reply.code(409).send({ ok: false, error: r.reason });
    board.limiter.record(`n:${ip}`, LIMITS.noticeIp);
    board.limiter.record('n:*', LIMITS.noticeGlobal);
    return { ok: true, id: r.notice!.id, text: s.text };
  });

  app.post('/api/vote', async (req, reply) => {
    const body = VoteBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ ok: false, error: 'Unknown event.' });
    const def = WORLD_EVENTS.find((e) => e.id === body.data.event && e.visitor);
    if (!def) return reply.code(404).send({ ok: false, error: 'Unknown event.' });
    const ip = ipOf(req);
    const lim = board.limiter.check(`v:${ip}`, LIMITS.voteIp);
    if (!lim.ok) return reply.code(429).header('Retry-After', String(Math.ceil(lim.retryAfterMs / 1000))).send({ ok: false, error: 'Easy there. Try again in a bit.', retryAfterSec: Math.ceil(lim.retryAfterMs / 1000) });
    const cd = cooldownLeft(def.id);
    if (cd > 0) return reply.code(429).header('Retry-After', String(Math.ceil(cd / 1000))).send({ ok: false, error: 'The town needs a little quiet before that can happen again.', retryAfterSec: Math.ceil(cd / 1000) });
    board.limiter.record(`v:${ip}`, LIMITS.voteIp);
    const m = board.votes.get(def.id) ?? new Map<string, number>();
    m.set(ip, now());
    board.votes.set(def.id, m);
    const votes = liveVotes(def.id);
    if (votes >= needed()) {
      triggerWorldEvent(w(), def.id);
      board.votes.delete(def.id);
      board.lastEventAt = now();
      board.lastByEvent.set(def.id, now());
      return { ok: true, triggered: true, votes, needed: needed(), event: def.id };
    }
    return { ok: true, triggered: false, votes, needed: needed(), event: def.id };
  });

  return board;
}
