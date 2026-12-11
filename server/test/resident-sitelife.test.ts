import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';

const LONG = 'Owls hunt at night and many species rotate their heads far further than we can. '.repeat(30);
function setup(pages: Record<string, { title: string; text: string; links: string[] }> = {}) {
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
  const opened: string[] = []; const stopped = { v: false };
  const mk = (url: string) => { const p = pages[url] ?? { title: `Page ${url.slice(-12)}`, text: LONG, links: [`${url.replace(/\/$/, '')}/more${url.length}`, 'https://www.nature.com/articles/x' + url.length] }; return { url, title: p.title, text: p.text, page: 1, pages: 1, forms: 0, links: p.links.map((href, i) => ({ n: i + 1, text: `Read more ${i} about ${href.slice(-8)}`, href })) }; };
  const gw: WsGateway = {
    act: async (a: any) => {
      const url = a.url ?? 'https://en.wikipedia.org/wiki/Owl';
      opened.push(a.do + ':' + url);
      return { ok: true, view: mk(url) };
    },
    site: async () => null, state: async () => ({ mode: 'fetch', stopped: stopped.v, url: '', title: '', actionsToday: 0, busy: false, lastActionAt: 0, log: [], files: [], preflight: [] } as any), screen: async () => null, setStopped: async (on: boolean) => { stopped.v = on; return true; },
  };
  const gate = new ApprovalGate(r.mem); const tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
  r.workstation = new Workstation(r, gate, tools, gw);
  return { r, opened };
}
const fed = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; };
async function until(r: Resident, hour: number) { for (let i = 0; i < 400 && r.engine.time.hour !== hour; i++) { fed(r); await r.runTicks(1); } }

describe('site life: outings, favourite places, per-site trust', () => {
  it('goes out in the morning, follows links across sites, comes back with a telling and a remembered opinion', async () => {
    const pages: any = {
      'https://en.wikipedia.org/wiki/Owl': { title: 'Owl - Wikipedia', text: LONG, links: ['https://www.bbc.com/news/owls', 'https://www.nationalgeographic.com/owls', 'https://en.wikipedia.org/wiki/Night'] },
      'https://www.bbc.com/news/owls': { title: 'Owls of the night', text: LONG, links: ['https://www.britannica.com/animal/owl'] },
    };
    const { r, opened } = setup(pages);
    await until(r, 9);
    for (let i = 0; i < 60; i++) { fed(r); await r.runTicks(1); if (!r.sitelife.s.outing && r.sitelife.s.done.length) break; }
    const s = r.sitelife.s;
    expect(s.done.length).toBe(1);
    expect(opened.length).toBeGreaterThan(2);
    expect(new Set(s.done[0].stops.map((x) => x.host)).size).toBeGreaterThan(1);
    expect(s.done[0].summary).toMatch(/window/);
    expect(JSON.stringify(s.done[0])).not.toMatch(/\b(AI|simulation|server|owner|model)\b/);
    expect(r.mem.journal({ kind: 'note', limit: 100 }).some((j: any) => /^Out at the window/.test(j.title))).toBe(true);
    expect(r.sitelife.outingView().lastTrip).toBeTruthy();
  });
  it('never opens a private address or a shop, and never goes out when frozen or killed', async () => {
    const pages: any = { 'https://en.wikipedia.org/wiki/Owl': { title: 'Owl', text: LONG, links: ['http://127.0.0.1:8088/panel', 'http://192.168.1.1/', 'https://www.amazon.com/owl-plush', 'https://www.britannica.com/animal/owl'] } };
    const { r, opened } = setup(pages);
    await until(r, 9);
    for (let i = 0; i < 40; i++) { fed(r); await r.runTicks(1); }
    expect(opened.some((o) => /127\.0\.0\.1|192\.168|amazon/.test(o))).toBe(false);
    const t2 = setup(); t2.r.killed = true; await until(t2.r, 9); for (let i = 0; i < 20; i++) { fed(t2.r); await t2.r.runTicks(1); }
    expect(t2.r.sitelife.s.done.length).toBe(0); expect(t2.opened.length).toBe(0);
    const t3 = setup(); await t3.r.workstation!.freeze(true); await until(t3.r, 9); for (let i = 0; i < 20; i++) { fed(t3.r); await t3.r.runTicks(1); }
    expect(t3.r.sitelife.s.done.length).toBe(0); expect(t3.r.sitelife.s.outing).toBeNull();
  });
  it('forms opinions: likes a rich place it returns to, avoids one that nags, and the favourites view says so in its own words', () => {
    const { r } = setup();
    const good = { url: 'https://www.britannica.com/animal/owl', title: 'Owl', text: LONG }, bad = { url: 'https://noisy.example.net/read', title: 'Read', text: 'We use cookies. Subscribe to continue. Sign in to read. Advertisement. Newsletter.' };
    for (let i = 0; i < 5; i++) { r.sitelife.observe(good); r.sitelife.observe(bad); }
    const f = r.sitelife.favourites();
    expect(f.find((x) => x.host === 'britannica.com')!.tag).toBe('like');
    expect(f.find((x) => x.host === 'noisy.example.net')!.tag).toBe('avoid');
    expect(r.sitelife.avoided()).toContain('noisy.example.net');
    expect(f.map((x) => x.line).join(' ')).not.toMatch(/\b(AI|simulation|server|owner)\b/);
    r.sitelife.observe({ url: 'http://127.0.0.1:8088/x', title: 'x', text: LONG }); expect(Object.keys(r.sitelife.s.sites)).not.toContain('127.0.0.1');
  });
  it('trust levels: read-only by default, the owner can raise one site, posting is rate-limited, messaging needs the top level', () => {
    const { r } = setup();
    const L = r.sitelife;
    expect(L.trustOf('forum.example.org')).toBe('read');
    expect(L.may('forum.example.org', 'post', true).ok).toBe(false);
    expect(L.may('forum.example.org', 'post', false).why).toMatch(/no account/);
    expect(L.setTrust('forum.example.org', 'post')).toBe(true);
    expect(L.may('forum.example.org', 'post', true).ok).toBe(true);
    expect(L.may('forum.example.org', 'message', true).ok).toBe(false);
    for (let i = 0; i < 3; i++) L.countPost('forum.example.org');
    expect(L.may('forum.example.org', 'post', true).why).toMatch(/enough/);
    expect(L.setTrust('forum.example.org', 'message')).toBe(true); expect(L.trustOf('forum.example.org')).toBe('message');
    expect(L.setTrust('bad host!', 'post')).toBe(false); expect(L.setTrust('forum.example.org', 'root')).toBe(false);
    L.setTrust('forum.example.org', 'read'); expect(L.trustOf('forum.example.org')).toBe('read');
    expect(L.s.acts.length).toBeGreaterThan(0);
  });
});
