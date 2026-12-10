import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { loadResidentConfig } from './config.js';
import { Resident } from './resident.js';
import { checkInvariants, growthReport } from './report.js';
import { TICKS_PER_DAY } from './state.js';

/**
 * `npm run eval:growth`: lives the first game days with the REAL model (if a key is set) under a hard US$ cap, then
 * writes a plain-language report of what changed and whether every change is traceable. With no key it runs the free mock mind
 * and says so (the mock proves the plumbing, not the model's personality).
 *   --days 3   --cap 1.00 (US$)   --seed N   --out docs/eval-growth.md
 */
const arg = (n: string, d: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] ?? d : d;
};
const days = Number(arg('days', '3'));
const cap = Number(arg('cap', '1.00'));
const seed = arg('seed', '20240601');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-growth-'));
const cfg = loadResidentConfig({
  ...process.env,
  RESIDENT_DB_PATH: path.join(dir, 'eval.db'),
  RESIDENT_SELF_DIR: path.join(dir, 'self'),
  RESIDENT_WORLD_SEED: seed,
  RESIDENT_DIFFICULTY: 'gentle',
  RESIDENT_DAILY_BUDGET_USD: String(cap),
  RESIDENT_HEARTBEAT_SECONDS: '180',
  RESIDENT_LIFE_SPEED: '240',
} as NodeJS.ProcessEnv);
const r = new Resident(cfg);
const live = r.llm.live;
console.log(
  live
    ? `LIVE evaluation with ${cfg.provider}. Hard cap: US$${cap.toFixed(2)}. ${days} game days.`
    : `No API key found (or provider is mock): running the FREE mock mind. Nothing is spent. ${days} game days.`,
);
const target = r.engine.tick + days * TICKS_PER_DAY;
let capped = false;
while (r.engine.tick < target) {
  await r.step();
  if (live && r.llm.stats.costTotalUsd >= cap) {
    capped = true;
    break;
  }
}
r.save();
const rep = growthReport(r);
const inv = checkInvariants(r);
const s = r.llm.stats;
const L: string[] = [];
L.push('# Growth evaluation', '');
L.push(`- Mind: **${live ? cfg.provider + ' (real model)' : 'mock (free)'}**. Game days lived: **${(r.engine.tick / TICKS_PER_DAY).toFixed(1)}** of ${days}${capped ? ' (stopped early: the spend cap was reached)' : ''}.`);
L.push(`- Calls: ${s.callsTotal} (${s.realCalls} real). Cost: **US$${s.costTotalUsd.toFixed(4)}** of a US$${cap.toFixed(2)} cap. Tokens in/out: ${s.tokensIn}/${s.tokensOut}; ${s.tokensIn ? Math.round((100 * s.cachedIn) / s.tokensIn) : 0}% of input read from the cache.`);
L.push(`- Named itself: **${r.me.name ? 'yes: ' + r.me.name : 'not yet'}**. First journal entry: ${r.mem.journal({ kind: 'first_waking', limit: 1 }).length ? 'written' : 'not yet'}.`);
L.push(`- Bad model replies recovered from: ${s.validationErrors} invalid, ${s.apiErrors} API errors.`);
L.push('', '## Checks', ...inv.map((i) => `- ${i.ok ? 'PASS' : '**FAIL**'}: ${i.name}`));
L.push('', rep.text.replace(/^# /, '## '));
L.push(
  '',
  '## How to read this',
  'Growth is real if (1) it names itself and writes about it in its own words, (2) its likes, beliefs and skills appear *because of* recorded moments (see the **How I’ve changed** tab: each change opens the moments that caused it), and (3) the checks above all pass. A 3-day run is short: expect a name, a first shelter, a few skills and the first tastes, not a personality. Run it longer with `--days 10` if the cost is acceptable.',
);
const text = L.join('\n');
console.log('\n' + text);
const out = arg('out', '');
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text + '\n');
  console.log(`\nSaved to ${out}`);
}
r.mem.close();
process.exit(inv.some((i) => !i.ok) ? 1 : 0);
