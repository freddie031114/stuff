import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';
import { isWallPage, isMeta } from '../src/resident/places';

const WALLS = [
  { url: 'https://www.cloudflare.com/', title: 'Just a moment...', text: 'www.cloudflare.com Verifying you are human. This may take a few seconds. Enable JavaScript and cookies to continue' },
  { url: 'https://example.org/a', title: 'Attention Required! | Cloudflare', text: 'Sorry, you have been blocked. You are unable to access example.org. Why have I been blocked?' },
  { url: 'https://example.org/b', title: '429 Too Many Requests', text: 'Too Many Requests' },
  { url: 'https://example.org/c', title: 'Access denied', text: 'You do not have permission to access this page.' },
  { url: 'https://example.org/d', title: 'Example', text: 'Checking your browser before accessing example.org. Please enable cookies. DDoS protection by Cloudflare' },
];
const REAL = 'The maggot makes the Malbec. Wine yeasts travel on the bodies of insects through the autumn vineyards, and researchers have traced them. '.repeat(10);

describe('walls are not places', () => {
  it('recognises challenge, block and error pages but not real articles', () => {
    for (const w of WALLS) expect(isWallPage(w.title, w.text), w.title).toBe(true);
    expect(isWallPage('The maggot makes the Malbec | Nature', REAL)).toBe(false);
    expect(isWallPage('403 (number) - Wikipedia', REAL)).toBe(false);
    expect(isWallPage('Weather', 'Rain and wind. '.repeat(200))).toBe(false);
    expect(isMeta('https://www.cloudflare.com/products/', 'Cloudflare: Build for the agent era')).toBe(true);
    expect(isMeta('https://dash.cloudflare.com/login', '')).toBe(true);
  });

  it('feeding walls through the reader leaves no site, no recent page, no card, and backs the site off', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
    let i = 0; const pages: any[] = [...WALLS, { url: 'https://nature.com/x', title: 'The maggot makes the Malbec | Nature', text: REAL }];
    const gw: WsGateway = {
      act: async () => { const p = pages[i++]; return { ok: true, view: { url: p.url, title: p.title, text: p.text, links: [], page: 1, pages: 1, forms: 0 } }; },
      site: async () => null, state: async () => ({ mode: 'fetch', stopped: false, url: '', title: '', actionsToday: 0, busy: false, lastActionAt: 0, log: [], files: [], preflight: [] } as any), screen: async () => null,
    } as any;
    const gate = new ApprovalGate(r.mem); const tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
    const ws = new Workstation(r, gate, tools, gw); r.workstation = ws;
    for (let k = 0; k < WALLS.length; k++) { const out = await ws.perform({ do: "open", url: pages[k].url } as any); void out; }
    expect(r.sitelife.hostList()).toEqual([]);
    expect(ws.recentPages).toEqual([]);
    expect(r.sitelife.backedOff('example.org')).toBe(true);
    expect(r.sitelife.favourites().length).toBe(0);
    const pub: any = (ws as any).publicState ? await (ws as any).publicState() : null;
    if (pub) expect(JSON.stringify(pub.recent ?? [])).not.toMatch(/Just a moment|Attention Required/);
    // a real page after the walls is still counted
    await ws.perform({ do: 'open', url: 'https://nature.com/x' } as any);
    expect(r.sitelife.hostList()).toEqual(['nature.com']);
    expect(ws.recentPages.map((x) => x.title)).toEqual(['The maggot makes the Malbec | Nature']);
  });

  it('forgets an old wall entry on boot (the live Cloudflare record), idempotently', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
    const st: any = r.engine.state.flags.sitelife;
    st.sites['cloudflare.com'] = { host: 'cloudflare.com', visits: 13, firstDay: 90, lastDay: 100, days: [99, 100], feeling: 1, titles: ['Just a moment...'], loginWall: 0 };
    st.sites['other.example'] = { host: 'other.example', visits: 5, firstDay: 90, lastDay: 100, days: [100], feeling: 0.5, titles: ['Just a moment...'], loginWall: 0 };
    st.sites['nature.com'] = { host: 'nature.com', visits: 5, firstDay: 90, lastDay: 100, days: [100], feeling: 0.5, titles: ['Owls'], loginWall: 0 };
    const { SiteLife } = await import('../src/resident/sitelife');
    new SiteLife(r); new SiteLife(r);
    expect(Object.keys(st.sites)).toEqual(['nature.com']);
  });
});
