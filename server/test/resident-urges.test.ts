import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { isFollowable } from '../src/resident/follow';
import { cleanHeadline } from '../src/resident/follow';
import { Rng } from '../src/util/rng';
import { SCRIPTS } from '../src/resident/urges';
import { runScript } from '../src/resident/sandbox';

const mk = (seed = 7) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed) } as any));
const feed = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; n.comfort = 90; n.creativity = 60; };

describe('urges: the wider world and inventing happen without a model turn', () => {
  it('a mock life of a few weeks tries ventures and invents things', async () => {
    const r = mk();
    for (let d = 0; d < 14; d++) { feed(r); await r.runTicks(144); }
    const uses = Object.values(r.verbs.s.uses).reduce((a, b) => a + b, 0);
    expect(uses).toBeGreaterThanOrEqual(6);
    expect(Object.keys(r.verbs.s.uses).length).toBeGreaterThanOrEqual(3); // variety, not one habit
    const made = r.inventions.s.list.filter((i) => i.status !== 'discarded');
    expect(made.length).toBeGreaterThanOrEqual(2);
    expect(r.inventions.s.list.every((i) => i.status !== 'trial' || i.kind === 'verb')).toBe(true);
  }, 60000);

  it('respects its caps: at most three urges and one invention a day, and nothing while asleep or in need', async () => {
    const r = mk(9);
    feed(r); r.engine.me.needs.energy = 10;
    const before = Object.values(r.verbs.s.uses).reduce((a, b) => a + b, 0);
    for (let i = 0; i < 60; i++) r.urges.tick();
    expect(Object.values(r.verbs.s.uses).reduce((a, b) => a + b, 0)).toBe(before);
    feed(r);
    await r.runTicks(130); // inside one game day
    const st = (r.engine.state.flags as any).urges;
    expect(st.today).toBeLessThanOrEqual(3);
    expect(st.invented).toBeLessThanOrEqual(1);
  });

  it('every naive invention script passes the sandbox screen and the dry run', async () => {
    const r = mk(11);
    for (let i = 0; i < 30; i++) { r.inventions.s.today = 0; r.urges.inventSomething(new Rng(i * 31 + 1)); }
    expect(r.inventions.s.list.length).toBeGreaterThanOrEqual(8);
    await new Promise((res) => setTimeout(res, 300));
    const verbs = r.inventions.s.list.filter((i) => i.kind === 'verb');
    for (const v of verbs) expect(v.status === 'trial' || v.status === 'kept').toBe(true);
  }, 20000);
});

describe('urges: its own small scripts are safe', () => {
  it('each one runs in the sandbox and only speaks or nudges a mood', async () => {
    for (const sc of SCRIPTS) {
      const res = await runScript(sc.script, { tick: 5, day: 8, energy: 70, hour: 9, weather: 'rain', inv: {}, seed: 3 });
      expect(res.ok, sc.name + ': ' + res.error).toBe(true); expect(res.effects.length).toBeGreaterThan(0);
    }
  });
});

describe('follow: vague or everyday words are not news topics', () => {
  it('rejects abstract words and non-wonders', () => {
    for (const w of ['change', 'hospital', 'people', 'dreams', 'questions']) expect(isFollowable(w)).toBe(false);
    expect(isFollowable('glaciers')).toBe(true);
    expect(cleanHeadline('Horoscopes December 11, 2026: accept what you can’t change - The Mirror', 'change')).toBeNull();
  });
});
