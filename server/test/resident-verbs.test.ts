import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { ActionSchema } from '../src/resident/actions';
import { VERBS } from '../src/resident/worldverbs';

const mk = (seed = 41) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const BANNED = /\b(AI|simulation|language model|the owner|tokens?)\b/;

describe('the wider world: venture verbs', () => {
  it('every verb parses as one cheap action and never throws or harms beyond recovery', async () => {
    const r = mk(); await r.runTicks(60);
    for (const v of VERBS) {
      expect(ActionSchema.safeParse({ type: 'venture', verb: v, text: 'a little crooked sign' }).success).toBe(true);
      r.engine.me.inventory.log = 6; r.engine.me.inventory.stick = 8; r.engine.me.inventory.fibre = 2; r.engine.me.inventory.stone = 2; r.engine.me.inventory.clay = 2; r.engine.me.inventory.berries = 3;
      r.engine.me.needs.energy = 80; r.verbs.s.today = 0;
      const res = r.verbs.do(v, 'a little crooked sign');
      expect(typeof res.msg).toBe('string'); expect(res.msg).not.toMatch(BANNED);
      expect(r.engine.me.needs.health).toBeGreaterThanOrEqual(20);
    }
    expect(ActionSchema.safeParse({ type: 'venture', verb: 'fly' }).success).toBe(false);
  });
  it('explore finds named regions that persist, with visitors from elsewhere sometimes, and are capped', async () => {
    const r = mk(); await r.runTicks(30);
    for (let i = 0; i < 30; i++) { r.engine.me.needs.energy = 90; r.verbs.s.today = 0; r.verbs.do('explore'); }
    const v = r.verbs.publicView();
    expect(v.regions.length).toBeGreaterThan(3); expect(r.verbs.s.regions.length).toBeLessThanOrEqual(14);
    expect(JSON.stringify(v)).not.toMatch(BANNED);
    expect(r.engine.me.needs.health).toBeGreaterThanOrEqual(25);
  });
  it('carve and paint leave persistent marks; painting needs paint; marks are capped; tame builds trust per creature', async () => {
    const r = mk(); await r.runTicks(30); r.engine.me.needs.energy = 90;
    expect(r.verbs.do('carve').ok).toBe(false);
    expect(r.verbs.do('paint', 'a red hand').ok).toBe(false);
    expect(r.verbs.do('carve', 'KAMI WAS HERE, BRIEFLY').ok).toBe(true);
    expect(r.verbs.publicView().marks[0].text).toMatch(/BRIEFLY/);
    r.engine.me.inventory.berries = 5;
    for (let i = 0; i < 5; i++) { r.engine.me.needs.energy = 90; r.verbs.do('tame', 'fox'); }
    const fox = r.verbs.s.creatures.find((c) => c.name === 'fox')!; expect(fox.trust).toBeGreaterThan(40); expect(fox.fed).toBeGreaterThan(2);
    for (let i = 0; i < 70; i++) { r.engine.me.needs.energy = 90; r.verbs.s.today = 0; r.verbs.do('carve', `mark ${i}`); }
    expect(r.verbs.s.marks.length).toBeLessThanOrEqual(60);
  });
  it('boat needs a raft first; capsules open on a later day; the daily limit holds', async () => {
    const r = mk(); await r.runTicks(30); r.engine.me.needs.energy = 90; r.engine.me.inventory = {};
    expect(r.verbs.do('boat').ok).toBe(false);
    r.engine.me.inventory.log = 4; expect(r.verbs.do('boat').ok).toBe(false); r.engine.me.inventory.cordage = 2; expect(r.verbs.do('boat').ok).toBe(true); expect(r.verbs.s.raft).toBe(true);
    r.verbs.do('capsule', 'be kind to the tired one');
    const c = r.verbs.s.capsules[0]; expect(c.opened).toBeFalsy();
    r.verbs.onNewDay(c.openDay + 1); expect(c.opened).toBe(true);
    expect(r.mem.journal({ kind: 'note', limit: 80 }).some((j: any) => /Time capsule/.test(j.title))).toBe(true);
    r.verbs.s.today = 0; let ok = 0; for (let i = 0; i < 30; i++) { r.engine.me.needs.energy = 90; if (r.verbs.do('dig').ok) ok++; }
    expect(ok).toBeLessThanOrEqual(12);
  });
  it('a long mock life with ventures stays in-world and healthy', async () => {
    const r = mk(7); await r.runTicks(144 * 3);
    for (let d = 0; d < 6; d++) { r.verbs.s.today = 0; for (const v of VERBS) { r.engine.me.needs.energy = 80; r.engine.me.inventory.log = 4; r.engine.me.inventory.stick = 6; r.verbs.do(v, 'a quiet little thing'); } await r.runTicks(40); }
    const texts = r.mem.journal({ limit: 400 }).map((j: any) => `${j.title} ${j.text}`).join('\n');
    expect(texts).not.toMatch(BANNED);
    expect(r.engine.me.needs.health).toBeGreaterThan(0);
  });
});
