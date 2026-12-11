import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { loadResidentConfig } from '../src/resident/config';

const assets = path.resolve(__dirname, '../../client/dist/assets');
const built = fs.existsSync(assets) && fs.existsSync(path.resolve(assets, '../index.html'));

describe.skipIf(!built)('static client caching', () => {
  it('lets phones keep hashed assets for a year but always revalidates the page and service worker', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '3' } as any));
    const app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
    const file = fs.readdirSync(assets).find((f) => f.endsWith('.js'))!;
    const a = await app.inject({ url: `/assets/${file}` });
    expect(a.statusCode).toBe(200);
    expect(a.headers['cache-control']).toMatch(/max-age=31536000.*immutable/);
    const home = await app.inject({ url: '/' });
    expect(home.headers['cache-control']).toBe('no-cache');
    const sw = await app.inject({ url: '/sw.js' });
    if (sw.statusCode === 200) expect(sw.headers['cache-control']).toBe('no-cache');
    await app.close();
  });
});
