import { loadConfig } from '../src/config';
import { TownDb } from '../src/db/db';
import { createLLM } from '../src/llm/index';
import { World } from '../src/sim/world';
import { runTick } from '../src/sim/engine';

export function makeWorld(opts: { db?: string; seed?: number; env?: Record<string, string> } = {}) {
  const cfg = loadConfig({ DB_PATH: opts.db ?? ':memory:', LLM_PROVIDER: 'mock', TOWN_SEED: String(opts.seed ?? 1337), ...(opts.env ?? {}) } as any);
  const db = opts.db && opts.db !== ':memory:' ? new TownDb(opts.db) : null;
  const llm = createLLM(cfg, { forceMock: true });
  const w = World.create(cfg, db, llm);
  return { cfg, db, llm, w };
}

export async function run(w: World, ticks: number) {
  const events: any[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = await runTick(w);
    events.push(...r.events);
  }
  return events;
}
