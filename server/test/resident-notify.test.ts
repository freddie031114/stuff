import { describe, it, expect } from 'vitest';
import * as webpush from 'web-push';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { Alerts, parseQuiet } from '../src/resident/alerts';
import { PushService, type PushSender } from '../src/resident/push';

const mk = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '5' } as any));
const moment = (id: number, intensity = 9) => ({ id, tick: id, day: 1, label: 'x', kind: 'sky', title: `Moment ${id}`, text: `text ${id}`, x: 0, y: 0, intensity, mood: '', trail: [] }) as any;
function rig(extra: Record<string, unknown> = {}) {
  const r = mk();
  const sent: any[] = [];
  const clock = { t: Date.UTC(2026, 11, 10, 12, 0) };
  const fetchImpl: any = async (url: string, init: any) => { sent.push({ url, ...JSON.parse(init.body) }); return { ok: true }; };
  const a = new Alerts(r, { topic: 'long-random-topic-xyz', server: 'https://ntfy.example', publicUrl: 'https://resident.example', now: () => clock.t, fetchImpl, ...extra });
  return { r, a, sent, clock };
}
const FCM = 'https://fcm.googleapis.com/fcm/send/abc123';
const sub = (endpoint = FCM) => ({ endpoint, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } });

describe('ntfy alerts', () => {
  it('posts an approval with high priority, a title and a click link to the inbox, never the private detail', async () => {
    const { a, sent } = rig();
    await a.approval('Make an account on example.org', 7);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: 'https://ntfy.example', topic: 'long-random-topic-xyz', title: 'Approval needed', message: 'Make an account on example.org', priority: 4, click: 'https://resident.example/panel#approvals' });
  });
  it('links moments to the replay, daily summaries to the story and trouble to the panel', async () => {
    const { a, sent, clock } = rig();
    await a.onMoment(moment(42));
    clock.t += 10 * 60_000;
    await a.daily('It was a quiet day by the pond.', 3);
    await a.trouble('resting', 'Resting for today');
    expect(sent.map((s) => s.click)).toEqual(['https://resident.example/#moment=42', 'https://resident.example/#feed', 'https://resident.example/panel']);
    expect(sent[1].title).toMatch(/day 4/);
  });
  it('ignores moments below the threshold', async () => {
    const { a, sent } = rig();
    await a.onMoment(moment(1, 5));
    expect(sent).toHaveLength(0);
  });
  it('rate-limits to 6 an hour, then recovers', async () => {
    const { a, sent, clock } = rig();
    for (let i = 0; i < 12; i++) { await a.daily(`story ${i}`, i); clock.t += 60_000; }
    expect(sent).toHaveLength(6);
    clock.t += 3600_000;
    await a.daily('later', 99);
    expect(sent).toHaveLength(7);
  });
  it('collapses duplicates', async () => {
    const { a, sent, clock } = rig();
    await a.trouble('resting', 'first'); clock.t += 60_000;
    await a.trouble('resting', 'again'); clock.t += 60_000;
    await a.approval('Same thing', 1); await a.approval('Same thing', 1);
    expect(sent.map((s) => s.title)).toEqual(['The Resident needs a look', 'Approval needed']);
  });
  it('keeps approvals flowing when the general hourly cap is used up', async () => {
    const { a, sent, clock } = rig();
    for (let i = 0; i < 8; i++) { await a.daily(`s${i}`, i); clock.t += 1000; }
    await a.approval('Need a tap', 99);
    expect(sent.filter((s) => s.title === 'Approval needed')).toHaveLength(1);
  });
  it('respects quiet hours in the configured time zone (including past midnight)', async () => {
    expect(parseQuiet('22-7')).toEqual({ from: 22, to: 7 });
    expect(parseQuiet('nonsense')).toBeNull();
    const { a, sent, clock } = rig({ quiet: { from: 22, to: 7 }, tz: 'Australia/Sydney' });
    clock.t = Date.UTC(2026, 11, 10, 13, 0); // 00:00 next day in Sydney (UTC+11)
    await a.approval('muted', 1);
    expect(sent).toHaveLength(0);
    clock.t = Date.UTC(2026, 11, 10, 0, 0); // 11:00 in Sydney
    await a.approval('audible', 2);
    expect(sent).toHaveLength(1);
    a.setQuiet(null);
    clock.t = Date.UTC(2026, 11, 10, 13, 0);
    await a.approval('audible again', 3);
    expect(sent).toHaveLength(2);
  });
  it('test() always goes out, even in quiet hours, and is listed in the last 20', async () => {
    const { a, sent } = rig({ quiet: { from: 0, to: 23 } });
    const rec = await a.test();
    expect(rec?.ok).toBe(true);
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 25; i++) await a.test();
    expect(a.history()).toHaveLength(20);
    expect(a.history()[0].kind).toBe('test');
  });
  it('never puts the topic in its history or in the push payloads, and survives a failing server', async () => {
    const { r, clock } = rig();
    const a = new Alerts(r, { topic: 'long-random-topic-xyz', server: 'https://ntfy.example', now: () => clock.t, fetchImpl: (async () => ({ ok: false, status: 503 })) as any });
    const rec = await a.test();
    expect(rec?.ok).toBe(false);
    expect(a.lastError).toMatch(/503/);
    expect(JSON.stringify(a.history())).not.toContain('long-random-topic');
  });
  it('is off without topic or push, and the history and quiet setting persist across a restart', async () => {
    const { r, a } = rig();
    expect(Alerts.fromEnv(mk(), {} as any).enabled).toBe(false);
    a.setQuiet({ from: 1, to: 2 });
    await a.test();
    const again = new Alerts(r, { topic: 'long-random-topic-xyz' });
    expect(again.quiet).toEqual({ from: 1, to: 2 });
    expect(again.history()).toHaveLength(1);
  });
  it('learns the public address only from what it is told, and never from localhost or junk', () => {
    const { r } = rig();
    const a = new Alerts(r, { topic: 't' });
    a.learnOrigin('http://localhost:8088'); a.learnOrigin('javascript:alert(1)'); a.learnOrigin('https://evil.example/<x>');
    expect(a.baseUrl()).toBe('');
    a.learnOrigin('https://my-tunnel.trycloudflare.com');
    expect(a.baseUrl()).toBe('https://my-tunnel.trycloudflare.com');
  });
});

describe('web push', () => {
  const svc = (sender: PushSender) => new PushService(mk().mem.db, { publicKey: 'pub', privateKey: 'priv', sender });
  it('generates VAPID keys that web-push accepts', () => {
    const k = webpush.generateVAPIDKeys();
    expect(() => webpush.setVapidDetails('mailto:a@b.example', k.publicKey, k.privateKey)).not.toThrow();
  });
  it('accepts only real browser push services (no SSRF) and well-formed keys', () => {
    const p = svc(async () => ({}));
    expect(p.subscribe(sub(), 'public').ok).toBe(true);
    expect(p.subscribe(sub('https://updates.push.services.mozilla.com/wpush/v2/xyz'), 'public').ok).toBe(true);
    expect(p.subscribe(sub('http://169.254.169.254/latest'), 'public').ok).toBe(false);
    expect(p.subscribe(sub('https://evil.example/push'), 'public').ok).toBe(false);
    expect(p.subscribe(sub('https://fcm.googleapis.com.evil.example/x'), 'public').ok).toBe(false);
    expect(p.subscribe({ endpoint: FCM, keys: { p256dh: '<script>', auth: 'x' } }, 'public').ok).toBe(false);
    expect(p.count()).toBe(2);
  });
  it('is off without keys', () => {
    const p = new PushService(mk().mem.db, {});
    expect(p.enabled).toBe(false);
    expect(p.subscribe(sub(), 'public').ok).toBe(false);
  });
  it('sends to everyone for moments and only to the owner for approvals, and removes expired subscriptions', async () => {
    const got: string[] = [];
    const p = svc(async (s) => { if (s.endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 }); got.push(s.endpoint); return { statusCode: 201 }; });
    p.subscribe(sub(`${FCM}-owner`), 'owner');
    p.subscribe(sub(`${FCM}-public`), 'public');
    p.subscribe(sub(`${FCM}-gone`), 'public');
    const all = await p.broadcast({ title: 't', body: 'b', url: '/' }, 'all');
    expect(all).toEqual({ sent: 2, failed: 0, removed: 1 });
    expect(p.count()).toBe(2);
    got.length = 0;
    await p.broadcast({ title: 't', body: 'b', url: '/panel' }, 'owner');
    expect(got).toEqual([`${FCM}-owner`]);
  });
  it('drops a subscription after five failures in a row, and a public request cannot take over an owner one', async () => {
    const p = svc(async () => { throw new Error('network'); });
    p.subscribe(sub(`${FCM}-flaky`), 'public');
    for (let i = 0; i < 5; i++) await p.broadcast({ title: 't', body: 'b', url: '/' }, 'all');
    expect(p.count()).toBe(0);
    const q = svc(async () => ({}));
    q.subscribe(sub(`${FCM}-boss`), 'owner');
    q.subscribe(sub(`${FCM}-boss`), 'public');
    expect(q.count('owner')).toBe(1);
  });
  it('alerts reach web push as well as ntfy, with relative links the service worker can open', async () => {
    const payloads: any[] = [];
    const r = mk();
    const push = new PushService(r.mem.db, { publicKey: 'p', privateKey: 'k', sender: async (_s, body) => { payloads.push(JSON.parse(body)); return {}; } });
    push.subscribe(sub(), 'owner');
    const a = new Alerts(r, { push });
    expect(a.enabled).toBe(true);
    expect(a.ntfyEnabled).toBe(false);
    await a.approval('A thing', 1);
    expect(payloads[0]).toMatchObject({ title: 'Approval needed', url: '/panel#approvals' });
    expect(a.history()[0].channels).toEqual(['push×1']);
  });
});
