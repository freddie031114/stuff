import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { loadResidentConfig } from '../src/resident/config';
import { baseUrl } from '../src/resident/share';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance, r: Resident;
beforeAll(async () => {
  r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '11' } as any));
  await r.runTicks(144 * 6);
  app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
});
afterAll(async () => { await app.close(); });

describe('shareable cards', () => {
  it('a moment card has link-preview tags, says the resident is an AI and links into the live world', async () => {
    const m = r.moments.list({ minIntensity: 1, limit: 1 })[0]; expect(m).toBeTruthy();
    const res = await app.inject({ url: `/moment/${m.id}`, headers: { host: 'example.trycloudflare.com', 'x-forwarded-proto': 'https' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('property="og:title"');
    expect(res.body).toContain(`https://example.trycloudflare.com/moment/${m.id}`);
    expect(res.body).toContain('og:image');
    expect(res.body).toMatch(/is an AI/);
    expect(res.body).toContain(`/?moment=${m.id}`);
  });
  it('escapes text, and unknown moments or days are 404', async () => {
    const m = r.moments.add({ kind: 'creation', title: 'A <b>bold</b> "carving"', text: 'x <script>alert(1)</script>', intensity: 6 });
    const body = (await app.inject({ url: `/moment/${m.id}` })).body;
    expect(body).not.toContain('<script>alert');
    expect(body).toContain('&lt;script&gt;');
    expect((await app.inject({ url: '/moment/999999' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/day/9999' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/day/abc' })).statusCode).toBe(404);
  });
  it('a day card carries that day\'s story', async () => {
    const res = await app.inject({ url: '/day/2' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatch(/<title>Day 2( of|: )/);
    expect(res.body).toContain('og:description');
  });
  it('picks the public address from proxy headers, and never trusts odd hosts', () => {
    expect(baseUrl({ host: 'a.b.com', 'x-forwarded-proto': 'https' })).toBe('https://a.b.com');
    expect(baseUrl({ host: '127.0.0.1:8088' })).toBe('http://127.0.0.1:8088');
    expect(baseUrl({ host: 'evil"><script>' }, 'http://fallback')).toBe('http://fallback');
  });
});

describe('share-preview pictures', () => {
  it('cards point at a 1200x630 picture; it is drawn on the computer, cached, and falls back to the icon when the computer is off', async () => {
    const m = r.moments.list({ minIntensity: 1, limit: 1 })[0];
    const page = await app.inject({ url: `/moment/${m.id}`, headers: { host: 'example.org', 'x-forwarded-proto': 'https' } });
    expect(page.body).toContain(`https://example.org/og/moment/${m.id}.png`); expect(page.body).toContain('summary_large_image');
    // no computer connected: the plain icon
    const none = await app.inject({ url: `/og/moment/${m.id}.png` }); expect(none.statusCode).toBe(302); expect(none.headers.location).toBe('/icon-512.png');
    // a computer that can draw
    const drawn: string[] = [];
    (r as any).workstation = { renderCard: async (h: string) => { drawn.push(h); return Buffer.from([0x89, 0x50, 0x4e, 0x47]); } };
    const a = await app.inject({ url: `/og/moment/${m.id}.png` }); expect(a.statusCode).toBe(200); expect(a.headers['content-type']).toBe('image/png');
    await app.inject({ url: `/og/moment/${m.id}.png` }); expect(drawn).toHaveLength(1); // cached
    expect(drawn[0]).toContain('watch live'); expect(drawn[0]).not.toMatch(/<script/i);
    const d = await app.inject({ url: '/og/day/2.png' }); expect([200, 404]).toContain(d.statusCode);
    expect((await app.inject({ url: '/og/moment/999999.png' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/og/moment/abc.png' })).statusCode).toBe(404);
    (r as any).workstation = undefined;
  });
  it('the card html escapes the text it draws', async () => {
    const m = r.moments.add({ kind: 'creation', title: 'A <i>x</i>', text: '<script>alert(1)</script>', intensity: 6 });
    let html = ''; (r as any).workstation = { renderCard: async (h: string) => { html = h; return Buffer.from([1]); } };
    await app.inject({ url: `/og/moment/${m.id}.png` });
    expect(html).not.toContain('<script'); expect(html).toContain('&lt;script&gt;'); (r as any).workstation = undefined;
  });
});
