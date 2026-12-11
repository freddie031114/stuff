import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { CAST } from '../src/resident/neighbors';
import { storyFeed } from '../src/resident/story';

const mk = (seed = 41, live = false, reply?: any) => {
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
  const calls: any[] = [];
  if (live) { Object.defineProperty(r.llm, 'live', { get: () => true }); (r.llm as any).call = async (req: any) => { calls.push(req); return { value: reply ?? { lines: [{ who: 'Odo', text: 'The well has opinions today.' }, { who: 'Mira', text: 'So do I, Odo.' }], shift: -4, memory: 'Argued about the well.' }, mocked: false, model: 'fake' }; }; }
  return { r, calls };
};
const at = (day: number, hour: number) => Math.round(((day * 24 + hour - 6) * 60) / 10);
const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?)\b/;
const settle = () => new Promise((r) => setTimeout(r, 5));
async function run(r: Resident, from: number, ticks: number) { for (let i = 0; i < ticks; i++) { r.engine.state.tick = from + i; r.neighbors.tick(); await settle(); } }

describe('neighbors', () => {
  it('start alone, then come and go on a fixed rhythm, arriving at the edge and walking in', async () => {
    const { r } = mk(); const day = 12;
    await run(r, at(1, 8), 10); expect(r.neighbors.here()).toHaveLength(0); // the first days are Kami alone
    await run(r, at(day, 8), 3);
    const here = r.neighbors.here().map((n) => n.id);
    expect(here).toContain('odo'); expect(here).toContain('mira'); expect(here).not.toContain('pim'); // Pim is away on day 12
    const odo = r.neighbors.here().find((n) => n.id === 'odo')!;
    const first = { x: odo.x, y: odo.y };
    await run(r, at(day, 8) + 3, 6);
    expect(Math.hypot(odo.x - first.x, odo.y - first.y)).toBeGreaterThan(1); // walking in from the edge
    const ms = r.moments.list({ minIntensity: 1, limit: 30 }).filter((m) => m.kind === 'neighbor');
    expect(ms.some((m) => /arrive/.test(m.title))).toBe(true);
    // days later one leaves and another returns
    await run(r, at(day + 6, 9), 3);
    expect(r.neighbors.here().some((n) => n.id === 'pim')).toBe(true);
  });
  it('talks (scripted when no model is available), changes feelings, and never uses outside-world words', async () => {
    const { r } = mk(7); r.engine.me.x = 28; r.engine.me.y = 28;
    for (let d = 8; d < 14; d++) { await run(r, at(d, 12), 24); }
    const v = r.neighbors.publicView();
    expect(v.talks.length).toBeGreaterThan(0); expect(r.neighbors.s.log.every((c) => c.via === 'script')).toBe(true);
    for (const c of r.neighbors.s.log) for (const l of c.lines) expect(l.text).not.toMatch(BANNED);
    expect(JSON.stringify(v)).not.toMatch(BANNED);
    expect(r.neighbors.promptLines().join(' ')).not.toMatch(BANNED);
    expect(r.neighbors.s.n.some((n) => n.mem.length > 0)).toBe(true);
  });
  it('model-written talk is used inside the daily allowance and falls back to script after it; lines with outside-world words are dropped', async () => {
    process.env.RESIDENT_NEIGHBOR_CALLS = '2';
    try {
      const { r, calls } = mk(7, true);
      for (let d = 8; d < 16; d++) await run(r, at(d, 12), 24);
      expect(calls.length).toBe(2); expect(calls[0].chain).toBe('routine');
      expect(r.neighbors.s.log.filter((c) => c.via === 'model').length).toBeLessThanOrEqual(2);
      expect(calls[0].dynamic).not.toMatch(/visitor|discord/i);
      // a reply that talks about the machine world is refused in favour of the script
      process.env.RESIDENT_NEIGHBOR_CALLS = '50';
      const bad = mk(7, true, { lines: [{ who: 'Odo', text: 'I am just an AI in a simulation, Mira.' }, { who: 'Mira', text: 'Yes.' }] });
      for (let d = 8; d < 12; d++) await run(bad.r, at(d, 12), 24);
      expect(bad.calls.length).toBeGreaterThan(0); expect(bad.r.neighbors.s.log.every((c) => c.via === 'script')).toBe(true);
    } finally { delete process.env.RESIDENT_NEIGHBOR_CALLS; }
  });
  it('a resting or non-live model never gets a neighbor call', async () => {
    const { r, calls } = mk(7, true); Object.defineProperty(r.llm, 'resting', { get: () => true });
    for (let d = 8; d < 12; d++) await run(r, at(d, 12), 24);
    expect(calls).toHaveLength(0);
  });
  it('shows up in the story feed and in Kami\'s awareness; cast is Odo, Mira and Pim with a rivalry, a crush and a debt to start', async () => {
    const { r } = mk(9);
    for (let d = 8; d < 12; d++) await run(r, at(d, 12), 24);
    expect(CAST.map((c) => c.name)).toEqual(['Odo', 'Mira', 'Pim']);
    const s = r.neighbors.s; expect(s.n.find((n) => n.id === 'odo')!.rel.mira.tag).toBe('rivalry'); expect(s.n.find((n) => n.id === 'mira')!.rel.odo.tag).toBe('crush');
    expect(r.neighbors.promptLines().join(' ')).toMatch(/NEIGHBORS here/);
    expect(storyFeed(r, { days: 20 }).map((f) => f.text).join(' ')).toMatch(/Odo|Mira|Pim/);
  });
  it('the one with the crush is the one who speaks in a crush scene (Mira about Odo)', async () => {
    const { r } = mk(13); r.engine.me.x = 28; r.engine.me.y = 28;
    for (let d = 12; d < 45; d++) await run(r, at(d, 12), 24);
    const crush = r.neighbors.s.log.filter((c) => c.tag === 'crush' && c.b !== 'kami');
    expect(crush.length).toBeGreaterThan(0); for (const c of crush) expect(c.a).toBe('mira');
  });
  it('is deterministic for the same seed and ticks (positions)', async () => {
    const a = mk(11).r, b = mk(11).r;
    for (const r of [a, b]) await run(r, at(8, 8), 40);
    expect(JSON.stringify(a.neighbors.publicView().here.map((n) => [n.id, n.x, n.y]))).toBe(JSON.stringify(b.neighbors.publicView().here.map((n) => [n.id, n.x, n.y])));
  });
});
