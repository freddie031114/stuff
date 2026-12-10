import { ResidentEngine, type Difficulty } from './engine.js';
import { decide } from './policy.js';
import { TICKS_PER_DAY } from './state.js';
import { PIECES } from './data.js';

export interface SimReport { days: number; alive: boolean; collapses: number; pieces: number; shelter: boolean; farm: boolean; workshop: boolean; fire: boolean; harvests: number; recipes: number; turns: number; engine: ResidentEngine; log: string[] }

/** Headless run of the scripted sensible agent against the engine (no model, no DB). */
export function runSim(seed: number, days: number, difficulty: Difficulty = 'normal', hooks: { onDay?: (e: ResidentEngine, d: number) => void } = {}): SimReport {
  const e = new ResidentEngine({ seed, difficulty });
  let turns = 0;
  const log: string[] = [];
  const total = days * TICKS_PER_DAY;
  while (e.tick < total) {
    if (!e.me.plan || e.needsDecision(1)) {
      const d = decide(e, {});
      turns++;
      const r = e.act(d.action);
      if (!r.ok && log.length < 400) log.push(`${e.time.label} ${d.action.type} ${JSON.stringify(d.action)} -> ${r.msg}`);
    }
    e.step();
    e.drainOutcomes(); e.drainEvents();
    if (e.tick % TICKS_PER_DAY === 0) hooks.onDay?.(e, e.time.day);
  }
  const fns = new Set(e.state.structures.filter((p) => p.hp > 0).map((p) => PIECES[p.kind].fn));
  return { days, alive: true, collapses: e.state.stats.collapses ?? 0, pieces: e.state.structures.length, shelter: !!e.state.flags.firstShelter, farm: (e.state.stats.harvests ?? 0) > 0, workshop: fns.has('workbench'), fire: fns.has('fire'), harvests: e.state.stats.harvests ?? 0, recipes: e.state.stats.recipes ?? 0, turns, engine: e, log };
}
