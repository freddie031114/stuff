// Long-run soak test: npm run soak -- --ticks 5000   (mock LLM, file DB so growth is measured too)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../config.js';
import { TownDb } from '../db/db.js';
import { createLLM } from '../llm/index.js';
import { World } from '../sim/world.js';
import { runTick } from '../sim/engine.js';

const i = process.argv.indexOf('--ticks');
const ticks = i > -1 ? Number(process.argv[i + 1]) : 5000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-soak-'));
const file = path.join(dir, 'soak.db');
const cfg = loadConfig({ ...process.env, DB_PATH: file, LLM_PROVIDER: 'mock' });
const db = new TownDb(file);
const w = World.create(cfg, db, createLLM(cfg, { forceMock: true }));
const size = () => ['', '-wal'].reduce((n, s) => n + (fs.existsSync(file + s) ? fs.statSync(file + s).size : 0), 0);
const mb = (n: number) => (n / 1048576).toFixed(1);
const t0 = Date.now();
const samples: Array<{ tick: number; rss: number; heap: number; db: number }> = [];
let errors = 0;
for (let n = 1; n <= ticks; n++) {
  try {
    await runTick(w, { persist: n % 20 === 0 });
  } catch (e) {
    errors++;
    console.error('tick failed:', e);
  }
  if (n % 500 === 0 || n === ticks) {
    if (global.gc) global.gc();
    const m = process.memoryUsage();
    samples.push({ tick: n, rss: m.rss, heap: m.heapUsed, db: size() });
    const days = (w.state.tick / 288).toFixed(1);
    console.log(`tick ${String(n).padStart(5)} (day ${days}): rss ${mb(m.rss)} MB  heap ${mb(m.heapUsed)} MB  db ${mb(size())} MB  chars ${w.chars.length}  memories ${w.memories.count()}  events(ring) ${w.recentEvents.length}`);
  }
}
w.persist();
const first = samples[1] ?? samples[0];
const last = samples[samples.length - 1];
console.log(`\n${ticks} ticks in ${((Date.now() - t0) / 1000).toFixed(1)}s, ${errors} tick errors`);
console.log(`heap growth after warm-up: ${mb(last.heap - first.heap)} MB over ${last.tick - first.tick} ticks`);
console.log(`db: ${mb(last.db)} MB total, ~${((last.db / (ticks / 288)) / 1024).toFixed(0)} KB per game day`);
db.close();
fs.rmSync(dir, { recursive: true, force: true });
process.exit(errors ? 1 : 0);
