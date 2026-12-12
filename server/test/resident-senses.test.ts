import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { runScript, SENSES, LIMITS, type Facts } from '../src/resident/sandbox';
import { IDEAS } from '../src/resident/tinker';

const mk = (seed = 52) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const senses = { weather: 'rain', season: 'spring', daylength: '14 hours of light', moon: 'full moon', timeofday: 'evening', headline: 'A comet over the sea', regions: 7, beacons: 2, neighbor: 'Odo' };
const F: Facts = { tick: 5, day: 1, energy: 70, hour: 9, weather: 'clear', inv: {}, seed: 9, senses };
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));

describe('sense(): a read-only, capped look at a fixed list of facts (message 23)', () => {
  it('a script reading each sense gets its value', async () => {
    for (const k of SENSES) {
      const r = await runScript(`function run(world){ world.say('v=' + world.sense('${k}')); }`, F);
      expect(r.ok, k).toBe(true); expect(r.effects[0]).toEqual({ t: 'say', text: `v=${(senses as any)[k]}` }); expect(r.senses).toEqual([k]);
    }
  });
  it('an unknown sense stops the script, and so do too many questions; files, secrets and visitors are not on the list', async () => {
    for (const bad of ['env', 'visitor', 'owner', 'secrets', 'files', 'time ', '']) {
      const r = await runScript(`function run(world){ world.say('x' + world.sense('${bad}')); }`, F);
      expect(r.ok, bad).toBe(false); expect(r.effects).toEqual([]); expect(r.error).toMatch(/unknown sense/);
    }
    const many = await runScript(`function run(world){ for (var i = 0; i < 20; i++) { world.say(world.sense('moon')); } }`, F);
    expect(many.ok).toBe(false); expect(many.error).toMatch(/too many questions/); expect(many.senses!.length).toBe(LIMITS.senses);
    expect([...SENSES].join(' ')).not.toMatch(/visitor|owner|secret|key|file|env|token/);
  });
  it('a runaway script that also asks questions is still killed', async () => {
    const t0 = Date.now(); const r = await runScript("function run(world){ world.sense('moon'); while(true){} }", F);
    expect(r.ok).toBe(false); expect(r.timedOut).toBe(true); expect(Date.now() - t0).toBeLessThan(1500);
  });
  it('the host prepares only the fixed list, as short plain values', () => {
    const r = mk(31); const v = r.inventions.sensesNow();
    expect(Object.keys(v).sort()).toEqual([...SENSES].sort());
    for (const [k, x] of Object.entries(v)) { expect(['string', 'number']).toContain(typeof x); expect(String(x).length, k).toBeLessThanOrEqual(120); }
    expect(String(v.moon)).toMatch(/moon|crescent|quarter|gibbous/);
  });
  it('the two sky verbs exist, pass the sandbox screen and answer from the senses', async () => {
    for (const name of ['tell me what the sky is doing', 'what is the moon up to']) {
      const idea = IDEAS.find((i) => i.name === name)!; expect(idea, name).toBeTruthy(); expect(idea.sense).toBe(true);
      const r = await runScript(idea.script!, F); expect(r.ok, name).toBe(true); expect(r.senses!.length).toBeGreaterThan(0);
      expect(r.effects.find((e) => e.t === 'say')).toBeTruthy();
    }
    const m = await runScript(IDEAS.find((i) => i.name === 'what is the moon up to')!.script!, F);
    expect(JSON.stringify(m.effects)).toMatch(/full moon/);
  });
});

describe('sense verbs in a life: used, counted, capped, decided (message 23)', () => {
  it('a sense verb is used as a thought, counts its questions, and the daily cap holds', async () => {
    const r = mk(32); r.engine.me.needs.energy = 90;
    const idea = IDEAS.find((i) => i.name === 'what is the moon up to')!;
    expect(r.inventions.invent({ kind: 'verb', name: idea.name, text: idea.text, script: idea.script }, { because: idea.why }).ok).toBe(true); await tick();
    const inv = r.inventions.s.list.find((i) => i.name === idea.name)!; expect(inv.status).toBe('trial');
    expect(r.inventions.use(idea.name).ok).toBe(true); await tick(150);
    expect(inv.senses!.total).toBeGreaterThan(0);
    expect(r.inventions.s.lastUse?.thought).toMatch(/moon/);
    expect(r.inventions.thoughtLines()[0]).toMatch(/moon/);
    inv.senses = { day: r.engine.time.day, n: 12, total: 12 };
    const again = r.inventions.use(idea.name); expect(again.ok).toBe(false); expect(again.msg).toMatch(/enough questions/);
    expect(inv.status).toBe('trial'); expect(inv.strikes).toBe(0); // a spent cap is not a failure
  });
  it('trial verbs are decided after seven days: "mark it on my map" and "join two things" leave trial', async () => {
    const r = mk(33); r.engine.me.needs.energy = 90;
    const names = ['mark it on my map', 'join two things', 'name the stars'];
    for (const n of names) { const idea = IDEAS.find((i) => i.name === n)!; expect(r.inventions.invent({ kind: 'verb', name: n, text: idea.text, script: idea.script }, { because: idea.why }).ok, n).toBe(true); }
    await tick();
    const d0 = r.engine.time.day, list = r.inventions.s.list;
    for (const i of list) expect(i.status).toBe('trial');
    expect(r.inventions.use('mark it on my map').ok).toBe(true); await tick(150); // one has been used, the others not
    r.inventions.onNewDay(d0 + 6); for (const i of list) expect(i.status, i.name).toBe('trial'); // not yet a week
    r.inventions.onNewDay(d0 + 8);
    for (const i of list) { expect(i.status, i.name).not.toBe('trial'); expect(i.verdict, i.name).toMatch(/^(kept|dropped): /); }
    expect(list.find((i) => i.name === 'mark it on my map')!.status).toBe('kept');
    expect(list.find((i) => i.name === 'join two things')!.status).toBe('discarded'); // never got going: let go, and says why
    expect(list.find((i) => i.name === 'join two things')!.verdict).toMatch(/never found a good moment/);
  });
});
