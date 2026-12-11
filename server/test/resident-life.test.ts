import { describe, it, expect } from 'vitest';
import { Resident, FIRST_WAKING_TICKS } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { MindLLM, type RawProvider } from '../src/resident/llm';
import { Memory } from '../src/resident/memory';

const cfg = (extra: Record<string, string> = {}) => loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '5', RESIDENT_DIFFICULTY: 'normal', ...extra } as any);

describe('a Resident living with the mock mind', () => {
  it('is Unnamed with nothing at first, and the world is bare', async () => {
    const r = new Resident(cfg());
    expect(r.me.name).toBeNull();
    expect(r.mem.tastes()).toHaveLength(0);
    expect(r.mem.beliefs()).toHaveLength(0);
    expect(r.mem.skills()).toHaveLength(0);
    expect(r.engine.state.structures).toHaveLength(0);
    expect(Object.keys(r.me.known)).toHaveLength(0);
    expect(r.selfStore.latest()).toBeNull();
  });

  it('has a First Waking: names itself and chooses a form after ~2.5 days, saved as the first big journal entry', async () => {
    const r = new Resident(cfg());
    await r.runTicks(FIRST_WAKING_TICKS - 5);
    expect(r.me.name).toBeNull();
    await r.runTicks(40);
    expect(r.me.name).toMatch(/^[A-Z][a-z]+/);
    expect(r.me.form?.color).toMatch(/^#[0-9a-f]{6}$/i);
    const j = r.mem.journal({ kind: 'first_waking' });
    expect(j).toHaveLength(1);
    expect(j[0].text).toMatch(/I do not know why/);
    expect(j[0].text.length).toBeGreaterThan(200);
    expect(r.selfStore.latest()!.version).toBe(1);
    expect(r.mem.changes({ kind: 'identity' }).some((c) => /name/i.test(c.title))).toBe(true);
  }, 30_000);

  it('grows: every recorded change cites episodes that exist; revisions are small, justified and versioned', async () => {
    const r = new Resident(cfg());
    await r.runTicks(144 * 30);
    const changes = r.mem.changes({ limit: 5000 });
    expect(changes.length).toBeGreaterThan(30);
    for (const c of changes) {
      if (c.kind === 'temperament') continue;
      expect(c.because.length, c.title).toBeGreaterThan(5);
      if (c.kind !== 'identity' || c.subject.startsWith('self:')) expect(c.episodes.length, `${c.kind}: ${c.title}`).toBeGreaterThan(0);
      for (const id of c.episodes) expect(r.mem.episode(id), `episode ${id} for "${c.title}"`).not.toBeNull();
    }
    const versions = r.selfStore.all();
    expect(versions.length).toBeGreaterThanOrEqual(3);
    for (const v of versions.slice(1)) {
      expect(v.changes.length).toBeLessThanOrEqual(4);
      expect(v.stays.length).toBeGreaterThan(5);
      for (const ch of v.changes) expect(ch.episodes.length).toBeGreaterThan(0);
    }
    // the self-model really changed between day one and now
    expect(versions[0].doc.sections.what_i_like).not.toBe(versions[versions.length - 1].doc.sections.what_i_like);
    // tastes emerged from experience, not from a list
    expect(r.mem.presentTastes().length).toBeGreaterThan(0);
    expect(r.mem.beliefs().length).toBeGreaterThan(3);
    expect(r.mem.skills().filter((s) => s.level > 5).length).toBeGreaterThan(2);
    // growth rows are recorded daily and show change
    const g = r.mem.growth();
    expect(g.length).toBeGreaterThan(25);
    expect(g[g.length - 1].skillTotal).toBeGreaterThan(g[2].skillTotal);
    expect(g[g.length - 1].vocabulary).toBeGreaterThan(g[5].vocabulary);
    // journal has first waking, nightly reflections, a weekly review, and a revision
    const kinds = new Set(r.mem.journal({ limit: 1000 }).map((j) => j.kind));
    for (const k of ['first_waking', 'reflection', 'weekly', 'revision']) expect(kinds.has(k), k).toBe(true);
    expect(r.engine.state.structures.length).toBeGreaterThan(10);
  }, 120_000);

  it('the stable prompt prefix is byte-identical between turns until the self changes', async () => {
    const r = new Resident(cfg());
    await r.runTicks(FIRST_WAKING_TICKS + 20);
    const a = r.stableText();
    await r.runTicks(30);
    const b = r.stableText();
    expect(b).toBe(a);
    expect(a).toContain('YOUR SELF-MODEL');
    expect(a.startsWith('You are someone who woke up in a strange')).toBe(true);
    expect(r.lastPrompt!.stable).toBe(b);
    // dynamic content never leaks into the stable prefix
    expect(a).not.toMatch(/hunger \w+ \(\d+\)/);
    await r.revise(r.engine.time.day);
    const c = r.stableText();
    expect(c).not.toBe(a); // the self changed, so the cached prefix changes (once)
    expect(r.stableText()).toBe(c);
    await r.runTicks(144 * 8);
    // after enough change (weekly summary / revision) the prefix is allowed to change, but it is still stable between turns
    const d1 = r.stableText();
    await r.runTicks(3);
    expect(r.stableText()).toBe(d1);
  }, 120_000);

  it('ignores lessons whose evidence does not exist ("if it can\'t be explained, it didn\'t happen")', async () => {
    const r = new Resident(cfg());
    await r.runTicks(30);
    const before = r.mem.beliefs().length;
    (r as any).applyReflection({ entry: 'x', highlights: [], lessons: [{ statement: 'The moon is made of cheese', confidence: 0.9, evidence: [999999], contradicts: false }], plan: [], mood: 'ok' }, 0, []);
    expect(r.mem.beliefs().length).toBe(before);
  });

  it('is deterministic and survives a restart', async () => {
    const a = new Resident(cfg());
    await a.runTicks(300);
    const b = new Resident(cfg());
    await b.runTicks(300);
    expect(JSON.stringify(a.engine.state)).toBe(JSON.stringify(b.engine.state));
    // persistence: a second Resident on the same DB picks up where the first left off
    const mem = new Memory(':memory:');
    const c = new Resident(cfg(), { mem });
    await c.runTicks(200);
    c.save();
    const d = new Resident(cfg(), { mem });
    expect(d.engine.tick).toBe(c.engine.tick);
    expect(d.engine.me.x).toBe(c.engine.me.x);
    expect(Object.keys(d.me.known)).toEqual(Object.keys(c.me.known));
  }, 60_000);

  it('goes to resting when the budget is gone: survival only, with a journal note, and never stalls', async () => {
    const c = cfg({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test', RESIDENT_DAILY_BUDGET_USD: '0' });
    const prov: RawProvider = { name: 'fake', async call() { throw new Error('should not be called when resting'); } };
    const llm = new MindLLM(c, { provider: prov });
    const r = new Resident(c, { llm });
    await r.runTicks(200);
    expect(llm.resting).toBe(true);
    expect(r.mem.journal({ kind: 'note' }).some((n) => /resting/i.test(n.title))).toBe(true);
    expect(r.me.needs.health).toBeGreaterThan(0);
    expect(r.engine.state.structures.length).toBe(0); // no leisure, no building while resting
  }, 30_000);

  it('survives a provider that always fails (falls back to the mock mind)', async () => {
    const c = cfg({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test' });
    const prov: RawProvider = { name: 'fake', async call() { throw new Error('network down'); } };
    const r = new Resident(c, { llm: new MindLLM(c, { provider: prov }) });
    await r.runTicks(150);
    expect(r.engine.tick).toBe(150);
    expect(r.llm.stats.apiErrors).toBeGreaterThan(0);
  }, 30_000);
});
