import fs from 'node:fs';
import { loadConfig } from '../config.js';
import { TownDb } from '../db/db.js';
import { createLLM } from '../llm/index.js';
import { World } from '../sim/world.js';
import { runTick } from '../sim/engine.js';

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}

const ticks = Number(arg('ticks', '300'));
const fast = arg('fast') !== undefined;
const verbose = arg('verbose') !== undefined || arg('log') !== undefined;
const dbArg = arg('db');
const fresh = arg('fresh') !== undefined;
const cfg = loadConfig({ ...process.env, DB_PATH: dbArg ?? ':memory:', LLM_PROVIDER: 'mock', ...(arg('seed') ? { TOWN_SEED: arg('seed')! } : {}) });
if (fresh && dbArg && fs.existsSync(dbArg)) for (const ext of ['', '-wal', '-shm']) fs.rmSync(dbArg + ext, { force: true });

const db = cfg.dbPath === ':memory:' ? null : new TownDb(cfg.dbPath);
const llm = createLLM(cfg, { forceMock: true });
const w = World.create(cfg, db, llm);
const startTick = w.state.tick;
const persistEvery = fast ? 50 : 1;
const t0 = Date.now();
const needSum: Record<string, Record<string, number>> = {};
const kinds = new Set((arg('kinds') ?? '').split(',').filter(Boolean));

console.log(`Tiny Town headless sim: ${ticks} ticks from tick ${startTick} (${w.time.label})${db ? ` db=${cfg.dbPath}` : ' (in-memory)'}`);

for (let i = 0; i < ticks; i++) {
  const r = await runTick(w, { persist: (w.state.tick + 1) % persistEvery === 0 });
  for (const c of w.chars) { const n = (needSum[c.id] ??= { energy: 0, hunger: 0, social: 0, fun: 0, purpose: 0 }); for (const k of Object.keys(n)) n[k] += (c.needs as any)[k]; }
  if (verbose) for (const e of r.events) if (!kinds.size || kinds.has(e.kind)) console.log(`[${e.time}] ${e.kind.padEnd(12)} ${e.text}`);
  if (!fast && !verbose && w.state.tick % 48 === 0) console.log(`tick ${w.state.tick} ${w.time.label}: ${w.chars.map((c) => `${c.id}@${c.locationId ?? '·'}`).join(' ')}`);
}
w.persist();

const s = w.state.stats;
const elapsed = (Date.now() - t0) / 1000;
console.log('\n--- summary ---');
console.log(`ticks run: ${s.ticksRun}, game time: ${w.time.label} (day ${w.time.day}), wall: ${elapsed.toFixed(1)}s`);
console.log(`decisions: ${s.decisions}, LLM-call rate: ${(s.llmDecisionCalls / Math.max(1, s.ticksRun * w.chars.length) * 100).toFixed(1)}% of character-ticks (${s.busySkips} busy skips)`);
console.log(`validation errors: ${s.validationErrors}, fallbacks: ${s.fallbacks}, memories: ${w.memories.count()}`);
console.log('llm calls by kind:', JSON.stringify(llm.stats.byKind));
for (const c of w.chars) console.log(`${c.profile.name.padEnd(8)} ${c.mood.emoji} ${c.mood.word.padEnd(10)} coins ${String(c.coins).padStart(3)} @ ${w.locName(c.locationId).padEnd(14)} ${c.action}`);
console.log('avg needs (energy/hunger/social/fun/purpose):');
for (const c of w.chars) { const n = needSum[c.id]; const t = Math.max(1, s.ticksRun); console.log(`  ${c.profile.name.padEnd(8)} ${Object.keys(n).map((k) => (n[k] / t).toFixed(0).padStart(3)).join(' ')}`); }
if (arg('social') !== undefined) {
  console.log('\nrelationships (affinity/trust/familiarity):');
  for (const c of w.chars) {
    const row = w.chars.filter((o) => o.id !== c.id).map((o) => { const r = w.state.rels[`${c.id}>${o.id}`]; return r ? `${o.profile.name}:${Math.round(r.affinity)}/${Math.round(r.trust)}/${Math.round(r.familiarity)}` : `${o.profile.name}:-`; });
    console.log(`  ${c.profile.name.padEnd(8)} ${row.join('  ')}`);
  }
  console.log('top liked places:');
  for (const c of w.chars) console.log(`  ${c.profile.name.padEnd(8)} ${Object.entries(c.prefs.places).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}:${v.toFixed(1)}`).join('  ')}   | disliked: ${Object.entries(c.prefs.places).sort((a, b) => a[1] - b[1]).slice(0, 2).filter(([, v]) => v < 0).map(([k, v]) => `${k}:${v.toFixed(1)}`).join(' ')}`);
  console.log('timeline:'); for (const t of w.state.timeline) console.log(`  [${t.time}] ${t.title}: ${t.text}`);
}
db?.close();
