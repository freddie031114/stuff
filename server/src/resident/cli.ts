import fs from 'node:fs';
import path from 'node:path';
import { loadResidentConfig } from './config.js';
import { Resident } from './resident.js';
import { checkInvariants, growthReport } from './report.js';
import { TICKS_PER_DAY } from './state.js';

/** Headless life: `npm run sim -- --days 30 --fast [--seed N] [--db file] [--difficulty normal] [--report file]` */
function arg(name: string, d?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] ?? 'true' : d;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

const days = Number(arg('days', '30'));
const seed = arg('seed', '20240601')!;
const db = arg('db', ':memory:')!;
const cfg = loadResidentConfig({
  ...process.env,
  RESIDENT_DB_PATH: db,
  RESIDENT_WORLD_SEED: seed,
  RESIDENT_DIFFICULTY: arg('difficulty', 'normal')!,
  RESIDENT_SELF_DIR: db === ':memory:' ? ':memory:' : path.join(path.dirname(db), 'self'),
} as NodeJS.ProcessEnv);
const r = new Resident(cfg);
const t0 = Date.now();
const target = r.engine.tick + days * TICKS_PER_DAY;
let lastDay = -1;
while (r.engine.tick < target) {
  await r.step();
  const d = r.engine.time.day;
  if (d !== lastDay && d % 5 === 0 && !flag('quiet')) {
    lastDay = d;
    console.log(`day ${d + 1}: ${r.me.name ?? 'Unnamed'} pieces=${r.engine.state.structures.length} recipes=${Object.keys(r.me.known).length} beliefs=${r.mem.beliefs().length} tastes=${r.mem.presentTastes().length} selfv=${r.selfStore.latest()?.version ?? 0}`);
  }
}
r.save();
const inv = checkInvariants(r);
const rep = growthReport(r);
console.log(`\n${rep.text}\n`);
console.log(`simulated ${days} game days in ${((Date.now() - t0) / 1000).toFixed(1)}s (${r.llm.stats.callsTotal} mind calls, ${r.llm.stats.mockCalls} mock)`);
for (const i of inv) if (!i.ok) console.error(`INVARIANT FAILED: ${i.name} ${i.detail ?? ''}`);
const out = arg('report');
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, rep.text + '\n');
}
const bad = inv.filter((i) => !i.ok).length;
console.log(bad ? `${bad} invariant(s) failed` : `all ${inv.length} invariants hold; collapses: ${r.engine.state.stats.collapses ?? 0}`);
r.mem.close();
process.exit(bad ? 1 : 0);
