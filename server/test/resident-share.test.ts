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
    expect(res.body).toContain('<title>Day 2 of');
    expect(res.body).toContain('og:description');
  });
  it('picks the public address from proxy headers, and never trusts odd hosts', () => {
    expect(baseUrl({ host: 'a.b.com', 'x-forwarded-proto': 'https' })).toBe('https://a.b.com');
    expect(baseUrl({ host: '127.0.0.1:8088' })).toBe('http://127.0.0.1:8088');
    expect(baseUrl({ host: 'evil"><script>' }, 'http://fallback')).toBe('http://fallback');
  });
});
