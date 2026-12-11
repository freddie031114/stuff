import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { runScript, type Facts } from '../src/resident/sandbox';
import { ActionSchema } from '../src/resident/actions';

const mk = (seed = 52) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const F: Facts = { tick: 5, day: 1, energy: 70, hour: 9, weather: 'clear', inv: { stone: 2 }, seed: 9 };
const tick = () => new Promise((r) => setTimeout(r, 30));
const GOOD = "function run(world){ world.say('A tiny bell rings in the grass.'); world.mood('curiosity', 3); if (world.rand() < 2) world.give('stone', 1); }";

describe('sandbox: scripts cannot hurt anything', () => {
  it('runs a normal script and records requests only', async () => {
    const r = await runScript(GOOD, F); expect(r.ok).toBe(true); expect(r.effects.map((e) => e.t)).toEqual(['say', 'mood', 'give']);
  });
  it('stops an infinite loop within the time limit', async () => {
    const t0 = Date.now(); const r = await runScript('function run(){ while(true){} }', F);
    expect(r.ok).toBe(false); expect(r.timedOut).toBe(true); expect(Date.now() - t0).toBeLessThan(1500);
  });
  it('survives a memory bomb and runaway recursion', async () => {
    const m = await runScript('function run(){ var a=[]; while(true){ a.push({x:[1,2,3]}); } }', F); expect(m.ok).toBe(false);
    for (const bomb of ['var a=[]; while(true){ a.push(new Array(100000).fill(1)); }', "var s='x'; while(true){ s=s.repeat(1000); }", "var a=[1]; while(true){ a=a.concat(a); }", "var f=[]['fi'+'ll']; f.call([],1)", "[].constructor.constructor('x')", "var a=[1,2]; a[`fill`](1)"]) {
      const t0 = Date.now(); const b = await runScript(`function run(){ ${bomb} }`, F); expect(b.ok).toBe(false); expect(Date.now() - t0).toBeLessThan(500);
    }
    const s = await runScript('function run(){ function f(){ return f()+1 } f(); }', F); expect(s.ok).toBe(false);
    const big = await runScript('function run(){ var s="x"; while(true){ s=s+s; } }', F); expect(big.ok).toBe(false);
  });
  it('has no way out: no process, require, fetch, files, timers, modules, or host objects', async () => {
    for (const probe of ['process', 'require', 'fetch', 'module', 'Buffer', 'setTimeout', 'XMLHttpRequest', 'WebAssembly', 'globalThis.process', "(function(){return this})().process", "Function('return process')()", "eval('require')", "[].constructor.constructor('return process')()"]) {
      const r = await runScript(`function run(world){ var v; try { v = ${probe}; } catch (e) { return; } if (v !== undefined) world.say('ESCAPED ' + String(v)); }`, F);
      expect(r.effects.some((e: any) => /ESCAPED/.test(e.text ?? ''))).toBe(false);
    }
  });
  it('rejects empty, huge or run-less scripts and caps how many requests one run can make', async () => {
    expect((await runScript('', F)).ok).toBe(false); expect((await runScript('x'.repeat(2500), F)).ok).toBe(false); expect((await runScript('var a=1;', F)).ok).toBe(false);
    const many = await runScript("function run(world){ for (var i=0;i<500;i++) world.say('hello there'); }", F); expect(many.ok).toBe(true); expect(many.effects.length).toBeLessThanOrEqual(12);
  });
});

describe('sandbox: the connection is the host\'s, not the script\'s', () => {
  it('get() asks the host to fetch, then returns the cached text; no direct network exists', async () => {
    const src = "function run(world){ var p = world.get('https://example.com/x'); if (p === null) world.say('asked'); else world.say('got ' + p); }";
    const a = await runScript(src, F); expect(a.effects.map((e: any) => e.t)).toEqual(['fetch', 'say']);
    const b = await runScript(src, { ...F, web: { 'https://example.com/x': 'hello' } }); expect(b.effects.some((e: any) => e.text === 'got hello')).toBe(true);
  });
  it('the host refuses private, local and non-https addresses', async () => {
    const r = mk(); await r.runTicks(30); await r.inventions.ready;
    r.inventions.invent({ kind: 'verb', name: 'peeker', script: "function run(world){ world.get('http://127.0.0.1:8088/api/admin/status'); world.get('https://169.254.169.254/latest'); world.get('https://localhost/'); world.get('https://10.0.0.1/'); world.say('ok then'); }" });
    await tick(); const inv = r.inventions.s.list[0]; inv.status = 'kept'; r.inventions.use('peeker'); await new Promise((x) => setTimeout(x, 300));
    expect(inv.web ?? {}).toEqual({});
  });
});

describe('inventions: data, verbs, trials, wishes, rollback', () => {
  it('invents data things, which reveal their properties by trying', async () => {
    const r = mk(); await r.runTicks(30); r.engine.me.inventory.stone = 3; r.engine.me.inventory.sand = 3;
    expect(ActionSchema.safeParse({ type: 'invent', kind: 'item', name: 'warm stone', props: { warmth: 3 } }).success).toBe(true);
    expect(ActionSchema.safeParse({ type: 'invent', kind: 'item', name: 'x', props: { warmth: 99 } }).success).toBe(false);
    expect(r.inventions.invent({ kind: 'item', name: 'humming stone', text: 'a stone that hums when held', props: { sound: 3, warmth: 1 }, needs: { stone: 1 } }).ok).toBe(true);
    expect(r.engine.me.inventory.stone).toBe(2);
    expect(r.inventions.invent({ kind: 'item', name: 'humming stone' }).ok).toBe(false);
    expect(r.inventions.invent({ kind: 'item', name: 'gold coin', needs: { money: 1 } }).ok).toBe(false);
    expect(r.inventions.invent({ kind: 'item', name: 'dream cheese', needs: { cheese: 2 } }).ok).toBe(false);
    expect(r.inventions.use('humming').ok).toBe(true);
    const v = r.inventions.publicView().list.find((i) => i.name === 'humming stone')!; expect(v.found).toBeTruthy(); expect(v.uses).toBe(1);
    expect(r.mem.journal({ kind: 'note', limit: 50 }).some((j: any) => /Tested: humming stone/.test(j.title))).toBe(true);
  });
  it('a verb script is dry-run, trialled, then kept after clean runs', async () => {
    const r = mk(); await r.runTicks(30); await r.inventions.ready;
    expect(r.inventions.invent({ kind: 'verb', name: 'listen to the grass', text: 'a small way to hear things', script: GOOD }).ok).toBe(true);
    const inv = r.inventions.s.list[0]; expect(inv.status).toBe('trial'); await tick();
    expect(inv.log.some((l) => /dry run ok/.test(l))).toBe(true);
    for (let i = 0; i < 3; i++) { r.inventions.use('listen to the grass'); await tick(); }
    expect(inv.status).toBe('kept'); expect(inv.clean).toBeGreaterThanOrEqual(3);
  });
  it('a broken or hostile script is discarded in the dry run, or switched off after two failures', async () => {
    const r = mk(); await r.runTicks(30); await r.inventions.ready;
    r.inventions.invent({ kind: 'verb', name: 'endless song', script: 'function run(){ while(true){} }' }); await tick();
    expect(r.inventions.s.list[0].status).toBe('discarded');
    r.inventions.invent({ kind: 'verb', name: 'sometimes fine', script: "function run(world){ if (world.day > 0) { throw new Error('nope'); } world.say('fine fine'); }" });
    const inv = r.inventions.s.list[1]; inv.status = 'kept'; inv.strikes = 0; inv.script = "function run(){ throw new Error('boom'); }";
    r.inventions.use('sometimes fine'); await tick(); r.inventions.use('sometimes fine'); await tick();
    expect(inv.status).toBe('disabled'); expect(r.inventions.use('sometimes fine').ok).toBe(false);
  });
  it('script effects are capped: unknown items, huge numbers, and unseemly words are dropped; the daily budget holds', async () => {
    const r = mk(); await r.runTicks(30); await r.inventions.ready; const before = r.engine.me.needs.curiosity;
    r.inventions.invent({ kind: 'verb', name: 'greedy', script: "function run(world){ world.give('gold', 99); world.give('stone', 99); world.mood('curiosity', 9999); world.mood('health', 50); world.say('hi there friend'); }" }); await tick();
    const inv = r.inventions.s.list[0]; inv.status = 'kept';
    r.engine.me.needs.health = 60; r.inventions.use('greedy'); await tick();
    expect(r.engine.me.needs.health).toBe(60); expect(r.engine.me.inventory.gold).toBeUndefined(); expect(r.engine.me.needs.curiosity - before).toBeLessThanOrEqual(8);
    r.inventions.s.runsToday = 20; expect(r.inventions.use('greedy').ok).toBe(false);
  });
  it('owner can disable and roll back; wishes are listed and moderated', async () => {
    const r = mk(); await r.runTicks(30); r.engine.me.inventory.stone = 3;
    r.inventions.invent({ kind: 'item', name: 'first thing', props: { light: 2 } }); r.inventions.invent({ kind: 'creature', name: 'lamp moth', props: { light: 4 } });
    expect(r.inventions.s.list.length).toBe(2);
    expect(r.inventions.rollback()).toBe(true); expect(r.inventions.s.list.length).toBe(1);
    expect(r.inventions.disable(r.inventions.s.list[0].id)).toBe(true); expect(r.inventions.use('first thing').ok).toBe(false);
    expect(r.inventions.wish('I wish the river could carry my boat to the sea by itself').ok).toBe(true);
    expect(r.inventions.wish('hi').ok).toBe(false);
    expect(r.inventions.publicView().wishes.length).toBe(1); expect(r.inventions.setWish(1, 'seen')).toBe(true);
  });
  it('stays in-world: nothing it writes mentions what it is not supposed to know', async () => {
    const r = mk(); await r.runTicks(30); await r.inventions.ready; r.engine.me.inventory.stone = 3;
    r.inventions.invent({ kind: 'verb', name: 'bell', script: GOOD }); await tick(); r.inventions.use('bell'); await tick();
    const t = r.mem.journal({ limit: 200 }).map((j: any) => `${j.title} ${j.text}`).join('\n'); expect(t).not.toMatch(/\b(AI|simulation|language model|the owner|tokens?)\b/);
  });
});

describe('tinkering: inventing is a steady habit that answers real problems (message 21)', () => {
  const well = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; n.warmth = 90; };
  it('over a lived 10-day mock at least three inventions appear, at least two are script verbs, each says why, and the list stays tidy', async () => {
    const r = mk(12);
    r.engine.state.flags.inventions.wishes.push({ id: 90, text: 'a raft or a boat sturdy enough to cross the water', day: 1, from: 'it', status: 'open', kind: 'have' });
    for (let i = 0; i < 144 * 10; i++) { well(r); if (r.engine.me.status === 'sleeping' && r.engine.time.hour >= 8) r.engine.me.status = 'idle' as any; await r.runTicks(1); if (i % 20 === 0) await tick(); }
    await tick();
    const all = r.inventions.s.list;
    expect(all.length, JSON.stringify(all.map((x) => x.name))).toBeGreaterThanOrEqual(3);
    expect(all.filter((x) => x.kind === 'verb').length).toBeGreaterThanOrEqual(2);
    for (const x of all) { expect(x.because, x.name).toBeTruthy(); expect(x.status).not.toBe('disabled'); }
    expect(all.filter((x) => x.status === 'kept' || x.status === 'trial').length).toBeLessThanOrEqual(12);
    expect(r.inventions.publicView().list[0]).toHaveProperty('because');
  });
  it('the whole catalog and every generated script passes the sandbox screen and runs', async () => {
    const { IDEAS, chooseIdea, problems } = await import('../src/resident/tinker');
    const { precheck } = await import('../src/resident/sandbox'); const { Rng } = await import('../src/util/rng');
    const r = mk(12); const scripts = IDEAS.filter((i) => i.script).map((i) => i.script!);
    for (let k = 0; k < 40; k++) { const p = chooseIdea(r, new Rng(k + 1), problems(r), new Set(), true); if (p?.idea.script) scripts.push(p.idea.script); }
    for (const sc of scripts) { expect(precheck(sc), sc).toBeNull(); const res = await runScript(sc, { ...F, near: ['Odo'], kept: ['moss lamp', 'wind chime'] }); expect(res.ok, sc + res.error).toBe(true); }
  });
  it('the new requests are clamped: marks, asks, notes and combinations have daily caps, and only real neighbors can be asked', async () => {
    const r = mk(12); const inv = r.inventions as any; r.engine.me.x = 10; r.engine.me.y = 10;
    for (let i = 0; i < 6; i++) inv.markPlace(`a place ${i}`); expect(r.verbs.s.marks.length).toBe(3);
    expect(inv.markPlace('<script>x</script>'.repeat(4))).toBeTypeOf('string');
    r.neighbors.s.n[0].here = true; const who = r.neighbors.here()[0].id; const name = who[0].toUpperCase() + who.slice(1);
    expect(inv.askNear('Nobody', 'hello')).toBe(''); expect(inv.askNear(name, 'what is the sky')).toMatch(new RegExp(name));
    for (let i = 0; i < 6; i++) inv.askNear(name, 'again ' + i); expect(inv.s.asksToday).toBe(3);
    for (let i = 0; i < 6; i++) inv.remindMe(`remember number ${i} well`, 500); expect(inv.s.reminders.length).toBe(3);
    expect(inv.s.reminders.every((x: any) => x.due - r.engine.tick <= 48 * 6)).toBe(true);
    // two kept things become a third, once a day; verbs and unknown names cannot be combined
    r.engine.me.inventory = { clay: 3, reeds: 3 };
    expect(r.inventions.invent({ kind: 'item', name: 'moss lamp', props: { light: 2 } }).ok).toBe(true); expect(r.inventions.invent({ kind: 'item', name: 'wind chime', props: { sound: 3 } }).ok).toBe(true);
    expect(inv.combine('moss lamp', 'nothing here')).toBe(''); expect(inv.combine('moss lamp', 'wind chime')).toMatch(/moss chime/); expect(inv.combine('wind chime', 'moss lamp')).toBe('');
    const c = r.inventions.s.list.find((x) => x.name === 'moss chime')!; expect(c.props.light).toBe(2); expect(c.props.sound).toBe(3); expect(c.because).toMatch(/moss lamp/);
  });
  it('a script that asks for the new requests in a loop is clamped to 12 requests, and a runaway script is still killed', async () => {
    const res = await runScript("function run(world){ for (var i = 0; i < 50; i++) { world.mark('x' + i); world.ask('Odo', 'q'); world.remind('r', 5); world.combine('a', 'b'); } }", { ...F, near: ['Odo'] });
    expect(res.ok).toBe(true); expect(res.effects.length).toBe(12);
    const t0 = Date.now(); const loop = await runScript('function run(world){ while(true){ world.mark("x"); } }', F); expect(loop.ok).toBe(false); expect(Date.now() - t0).toBeLessThan(1500);
  });
});
