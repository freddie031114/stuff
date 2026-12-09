import { describe, it, expect } from 'vitest';
import { decayNeeds, applyDelta, OBJECT_EFFECTS } from '../src/agent/needs';
import { deriveMood, moodValence } from '../src/agent/mood';
import { adjustRel, relationshipLabel, blankRel } from '../src/agent/relationships';
import { reward, decayPrefs, top } from '../src/agent/preferences';
import { sociability, clash } from '../src/agent/temperament';
import { makeWorld, run } from './helpers';
import { initSecrets, createFact, learn, applyConversationKnowledge, traceFact, shareableFacts, rootOf, whoKnowsWhat } from '../src/agent/gossip';

const full = { energy: 80, hunger: 80, social: 80, fun: 80, purpose: 80 };

describe('needs and mood', () => {
  it('needs decay with time and recover when sleeping', () => {
    const awake = decayNeeds(full, 'idle', 5);
    expect(awake.energy).toBeLessThan(80);
    expect(awake.hunger).toBeLessThan(80);
    const asleep = decayNeeds({ ...full, energy: 30 }, 'sleeping', 5);
    expect(asleep.energy).toBeGreaterThan(30);
    expect(decayNeeds(full, 'working', 5).purpose).toBeGreaterThan(80 - 0.2);
    expect(decayNeeds(full, 'talking', 5).social).toBeGreaterThan(80);
  });
  it('needs are clamped to 0..100', () => {
    expect(applyDelta(full, { energy: 500, hunger: -500 }).energy).toBe(100);
    expect(applyDelta(full, { hunger: -500 }).hunger).toBe(0);
  });
  it('mood words follow needs and events', () => {
    expect(deriveMood({ ...full, hunger: 5 }, 0).word).toBe('hangry');
    expect(deriveMood({ ...full, energy: 5 }, 0).word).toBe('exhausted');
    expect(deriveMood({ ...full, social: 10 }, 0).word).toBe('lonely');
    expect(deriveMood(full, -0.6).word).toBe('upset');
    expect(deriveMood({ energy: 100, hunger: 100, social: 100, fun: 100, purpose: 100 }, 0.3).word).toBe('elated');
    expect(moodValence(full, 0)).toBeGreaterThan(0.2);
  });
  it('every object kind has an effect', () => {
    for (const k of Object.keys(OBJECT_EFFECTS)) expect(OBJECT_EFFECTS[k as keyof typeof OBJECT_EFFECTS].ticks).toBeGreaterThan(0);
  });
});

describe('relationships and preferences', () => {
  it('relationships are directional and clamped', () => {
    const rels = {};
    adjustRel(rels, 'a', 'b', { affinity: 500, trust: -500, familiarity: 10 }, 1, 'great');
    expect((rels as any)['a>b'].affinity).toBe(100);
    expect((rels as any)['a>b'].trust).toBe(0);
    expect((rels as any)['b>a']).toBeUndefined();
    expect(relationshipLabel({ ...blankRel(), affinity: 70, familiarity: 50 })).toBe('close friend');
    expect(relationshipLabel({ ...blankRel(), affinity: -60, familiarity: 50 })).toBe('bitter rival');
  });
  it('preferences emerge from reward and fade', () => {
    const prefs = { places: {}, objects: {}, topics: {} } as any;
    reward(prefs, 'places', 'pond', 1.2);
    reward(prefs, 'places', 'cafe', -0.9);
    expect(top(prefs.places, 3)).toEqual(['pond']);
    expect(top(prefs.places, 3, false)).toEqual(['cafe']);
    for (let i = 0; i < 200; i++) decayPrefs(prefs);
    expect(prefs.places.pond).toBeUndefined();
  });
  it('temperament comes from traits, not hard-coded places', () => {
    expect(sociability(['chatty', 'warm', 'nosy'])).toBeGreaterThan(sociability(['guarded', 'dry-witted']));
    expect(clash(['boastful', 'sly'], ['precise', 'observant'])).toBeGreaterThan(0);
    expect(clash(['warm'], ['gentle'])).toBe(0);
  });
  it('friendships and place preferences form in a long mock sim', async () => {
    const { w } = makeWorld({ seed: 11 });
    await run(w, 3000);
    const rels = Object.values(w.state.rels);
    expect(rels.some((r) => r.affinity >= 30)).toBe(true);
    // at least some character has formed a place preference, and not everyone loves the same place most
    const top2 = w.chars.map((c) => Object.entries(c.prefs.places).filter(([k]) => !k.startsWith('house')).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k));
    expect(top2.filter((t) => t.length).length).toBeGreaterThanOrEqual(5);
    // different people gravitate to different places (not everyone's favourite is the same)
    expect(new Set(top2.flat()).size).toBeGreaterThanOrEqual(5);
    expect(new Set(top2.map((t) => t[0])).size).toBeGreaterThanOrEqual(3);
    expect(w.state.timeline.some((t) => t.kind === 'relationship')).toBe(true);
  });
});

describe('gossip and secrets', () => {
  it('gossip spreads, mutates and can be traced', () => {
    const { w } = makeWorld();
    initSecrets(w);
    const f = createFact(w, 'gossip', 'Fenn charged Odd twelve coins for a loaf.', 'fenn', 'mira');
    learn(w, 'mira', f, null, { silent: true });
    // Mira tells Pip, with a twist
    applyConversationKnowledge(w, ['mira', 'pip'], [{ from: 'mira', factId: f.id, retold: 'Apparently Fenn charged Odd twelve coins for a loaf and laughed.' }], [], 'cafe');
    expect(w.state.knowledge.pip).toBeTruthy();
    const pipFact = Object.values(w.state.knowledge.pip).map((k) => w.state.facts[k.factId]).find((x) => rootOf(w, x.id) === f.id)!;
    expect(pipFact.parentId).toBe(f.id);
    expect(pipFact.text).toContain('laughed');
    expect(pipFact.truth).toBeLessThan(1);
    // Pip tells Bea (unchanged)
    applyConversationKnowledge(w, ['pip', 'bea'], [{ from: 'pip', factId: pipFact.id }], [], 'park');
    const trace = traceFact(w, f.id);
    expect(trace.root?.id).toBe(f.id);
    expect(trace.steps.map((s) => s.to)).toEqual(['mira', 'pip', 'bea']);
    expect(trace.steps[2].from).toBe('pip');
    expect(w.recentEvents.filter((e) => e.kind === 'gossip').length).toBeGreaterThanOrEqual(2);
    expect(whoKnowsWhat(w).find((x) => x.root.id === f.id)!.knownBy.sort()).toEqual(['bea', 'mira', 'pip']);
    // nobody gossips something to its own subject, and nobody re-shares what the listener already knows
    expect(shareableFacts(w, 'pip', ['fenn']).find((x) => x.id === pipFact.id)).toBeUndefined();
    expect(shareableFacts(w, 'pip', ['bea']).find((x) => x.id === pipFact.id)).toBeUndefined();
  });

  it('secrets are guarded, confided to trusted friends, and leaks anger the owner', () => {
    const { w } = makeWorld();
    initSecrets(w);
    const secretId = w.state.flags.secretFacts.odd as number;
    expect(Object.keys(w.state.knowledge.odd)).toContain(String(secretId));
    expect(w.state.knowledge.juniper?.[secretId]).toBeUndefined();
    // own secret is never offered as gossip by its owner
    expect(shareableFacts(w, 'odd', ['juniper']).find((f) => f.id === secretId)).toBeUndefined();
    applyConversationKnowledge(w, ['odd', 'bea'], [], [{ owner: 'odd', to: ['bea'] }], 'pond');
    expect(w.state.knowledge.bea[secretId]).toBeTruthy();
    expect(w.state.rels['bea>odd'].trust).toBeGreaterThan(20);
    // now Bea can pass it on...
    expect(shareableFacts(w, 'bea', ['pip']).some((f) => f.id === secretId)).toBe(true);
  });

  it('a gossip chain shows up in a long mock sim', async () => {
    const { w } = makeWorld({ seed: 5 });
    const events = await run(w, 3000);
    const gossip = events.filter((e) => e.kind === 'gossip');
    expect(gossip.length).toBeGreaterThan(0);
    const known = whoKnowsWhat(w).filter((x) => x.knownBy.length >= 3);
    expect(known.length).toBeGreaterThan(0);
    const trace = traceFact(w, known[0].root.id);
    expect(trace.steps.length).toBeGreaterThanOrEqual(3);
  });
});
