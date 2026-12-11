import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildSync } from 'esbuild';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { runScript, runInWorker, workerFile, type Facts } from '../src/resident/sandbox';

const F: Facts = { tick: 5, day: 2, energy: 80, hour: 10, weather: 'clear', inv: { stone: 2 }, seed: 7 };
let dir = '', file = '';
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbw-')); file = path.join(dir, 'sandbox-worker.mjs');
  buildSync({ entryPoints: [path.resolve(__dirname, '../src/resident/sandbox-worker.ts')], outfile: file, bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'silent', legalComments: 'none',
    external: [], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
  process.env.RESIDENT_SANDBOX_WORKER = file;
});
afterAll(() => { delete process.env.RESIDENT_SANDBOX_WORKER; fs.rmSync(dir, { recursive: true, force: true }); });

describe('sandbox in a killable worker thread', () => {
  it('is used when the worker file exists and gives the same answers', async () => {
    expect(workerFile()).toBe(file);
    const r = await runScript("function run(world){ world.say('hi ' + world.day); world.give('stone', 2); }", F);
    expect(r.ok).toBe(true); expect(r.effects.map((e) => e.t)).toEqual(['say', 'give']);
    const loop = await runScript('function run(){ while(true){} }', F); expect(loop.ok).toBe(false);
  });
  it('a script that holds the engine in native code for seconds is killed and never blocks the app', async () => {
    // this source would be refused by the screen; here we skip the screen to prove the wall behind it
    const bomb = 'function run(){ var a=[]; a.length=4000000000; a.fill(1); var b=a.concat(a); }';
    let worst = 0, last = Date.now(); const iv = setInterval(() => { const n = Date.now(); worst = Math.max(worst, n - last); last = n; }, 20);
    const t0 = Date.now(); const r = await runInWorker(file, bomb, F); clearInterval(iv);
    expect(r.ok).toBe(false); expect(Date.now() - t0).toBeLessThan(2500);
    expect(worst).toBeLessThan(400); // the main thread kept running the whole time
  }, 10000);
  it('an endless native loop is stopped by the watchdog', async () => {
    const t0 = Date.now(); const r = await runInWorker(file, 'function run(){ var s="x"; while(true){ s = s + s; } }', F);
    expect(r.ok).toBe(false); expect(Date.now() - t0).toBeLessThan(2500);
  }, 10000);
  it('falls back to in-process when the worker file is missing', async () => {
    process.env.RESIDENT_SANDBOX_WORKER = path.join(dir, 'nope.mjs'); expect(workerFile()).toBeNull();
    const r = await runScript("function run(world){ world.say('still works'); }", F); expect(r.ok).toBe(true);
    process.env.RESIDENT_SANDBOX_WORKER = file;
  });
});
