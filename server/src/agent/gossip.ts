import type { World } from '../sim/world.js';
import type { Fact, FactKind } from '../sim/types2.js';
import { relate } from './social.js';
import { reward } from './preferences.js';

/** Follow parent links to the original fact. */
export function rootOf(w: World, id: number): number {
  let f = w.state.facts[id];
  let guard = 0;
  while (f?.parentId && guard++ < 50) f = w.state.facts[f.parentId];
  return f?.id ?? id;
}

export function knownRoots(w: World, charId: string): Set<number> {
  const out = new Set<number>();
  for (const k of Object.keys(w.state.knowledge[charId] ?? {})) out.add(rootOf(w, Number(k)));
  return out;
}

export function createFact(w: World, kind: FactKind, text: string, subject: string | null, origin: string, parentId: number | null = null, truth = 1): Fact {
  const f: Fact = { id: w.state.nextFactId++, parentId, kind, subject, text, origin, tick: w.state.tick, truth };
  w.state.facts[f.id] = f;
  return f;
}

export function learn(w: World, charId: string, fact: Fact, from: string | null, opts: { silent?: boolean; overheard?: boolean } = {}) {
  const k = (w.state.knowledge[charId] ??= {});
  if (k[fact.id]) return false;
  // already knows this story (any version)? keep the one they have
  const roots = knownRoots(w, charId);
  if (roots.has(rootOf(w, fact.id)) && from) return false;
  k[fact.id] = { tick: w.state.tick, from, factId: fact.id };
  if (!opts.silent) {
    const who = from ? (opts.overheard ? `I overheard ${w.name(from)} say` : `${w.name(from)} told me`) : 'I found out';
    const imp = fact.kind === 'secret' ? 8.5 : 5;
    w.remember(charId, `${who}: ${fact.text}`, { importance: imp, people: [from, fact.subject].filter(Boolean) as string[], type: 'event' });
  }
  return true;
}

/** Create the seed secret fact for every character (known only to its owner). */
export function initSecrets(w: World) {
  w.state.flags.secretFacts ??= {};
  for (const c of w.chars) {
    const flags = w.state.flags.secretFacts as Record<string, number>;
    if (flags[c.id]) continue;
    const f = createFact(w, 'secret', c.profile.secret.text, c.id, c.id);
    flags[c.id] = f.id;
    learn(w, c.id, f, null, { silent: true });
  }
}

export interface Shareable {
  id: number;
  text: string;
  aboutId: string | null;
  aboutName: string | null;
}

/** Facts a character could pass on to the given listeners. */
export function shareableFacts(w: World, charId: string, listeners: string[]): Shareable[] {
  const known = w.state.knowledge[charId] ?? {};
  const out: Shareable[] = [];
  const listenerRoots = listeners.map((l) => knownRoots(w, l));
  for (const key of Object.keys(known)) {
    const f = w.state.facts[Number(key)];
    if (!f) continue;
    if (f.kind === 'secret' && f.subject === charId) continue; // own secret: only via confession
    if (listeners.includes(f.subject ?? '')) continue; // don't gossip about someone to their face
    const root = rootOf(w, f.id);
    if (listenerRoots.every((r) => r.has(root))) continue; // everyone already knows
    out.push({ id: f.id, text: f.text, aboutId: f.subject, aboutName: f.subject ? w.name(f.subject) : null });
  }
  return out.sort((a, b) => b.id - a.id).slice(0, 4);
}

/** Apply the outcomes of a conversation's gossip + confessions to the knowledge graph. */
export function applyConversationKnowledge(w: World, participants: string[], shared: Array<{ from: string; factId: number; retold?: string }>, revealed: Array<{ owner: string; to: string[] }>, placeId: string | null) {
  for (const s of shared) {
    const base = w.state.facts[s.factId];
    if (!base || !participants.includes(s.from)) continue;
    let fact = base;
    if (s.retold && s.retold.trim() && s.retold.trim() !== base.text) {
      fact = createFact(w, base.kind, s.retold.trim(), base.subject, s.from, base.id, Math.max(0.2, base.truth * 0.85));
    }
    const listeners = participants.filter((p) => p !== s.from);
    for (const l of listeners) {
      const learned = learn(w, l, fact, s.from);
      if (learned) {
        const mutated = fact.id !== base.id;
        const subj = fact.subject ? ` about ${w.name(fact.subject)}` : '';
        w.log('gossip', `${w.name(s.from)} tells ${w.name(l)}${subj}: "${fact.text}"${mutated ? ' (retold with a twist)' : ''}`, {
          actors: [s.from, l, ...(fact.subject ? [fact.subject] : [])],
          place: placeId ?? undefined,
          importance: 5,
        });
        // learning dirt about someone colours the listener's opinion a little
        if (fact.subject && fact.subject !== l && fact.subject !== s.from) {
          relate(w, l, fact.subject, { affinity: fact.kind === 'secret' ? -1 : -0.5, familiarity: 1 });
          reward(w.state.chars[l].prefs, 'topics', 'gossip', 0.1);
        }
        relate(w, l, s.from, { trust: 0.5 });
        // the owner of a leaked secret may hear who blabbed
        const leakKey = `leak:${fact.subject}:${s.from}`;
        const leakFlags = (w.state.flags.leaks ??= {}) as Record<string, number>;
        if (fact.kind === 'secret' && fact.subject && fact.subject !== s.from && fact.subject !== l && !leakFlags[leakKey] && w.rng.chance(0.35)) {
          const owner = fact.subject;
          leakFlags[leakKey] = w.state.tick;
          relate(w, owner, s.from, { affinity: -14, trust: -22 }, `${w.name(s.from)} can't be trusted with a secret.`);
          w.log('relationship', `${w.name(owner)} has heard that ${w.name(s.from)} has been spreading their secret.`, { actors: [owner, s.from], importance: 7 });
          w.remember(owner, `I found out ${w.name(s.from)} has been telling people my secret.`, { importance: 8.5, people: [s.from], type: 'event' });
          w.state.chars[owner].planDirty = true;
          w.addTimeline('relationship', 'A secret leaks', `${w.name(owner)} discovered that ${w.name(s.from)} spread their secret.`, [owner, s.from]);
        }
        // eavesdroppers: anyone within earshot who isn't part of it
        const speaker = w.state.chars[s.from];
        for (const o of w.nearbyChars(speaker, 4)) {
          if (participants.includes(o.id) || o.status === 'sleeping' || o.id === fact.subject) continue;
          if (w.rng.chance(o.id === 'pip' ? 0.7 : 0.25)) {
            if (learn(w, o.id, fact, s.from, { overheard: true }))
              w.log('gossip', `${o.profile.name} overhears ${w.name(s.from)} telling ${w.name(l)}: "${fact.text}"`, { actors: [o.id, s.from, l], place: placeId ?? undefined, importance: 4 });
          }
        }
      }
    }
  }
  for (const r of revealed) {
    const factId = (w.state.flags.secretFacts as Record<string, number>)?.[r.owner];
    const fact = factId ? w.state.facts[factId] : null;
    if (!fact) continue;
    for (const l of r.to) {
      if (!participants.includes(l)) continue;
      if (learn(w, l, fact, r.owner)) {
        const text = `${w.name(r.owner)} confided a secret to ${w.name(l)}.`;
        w.log('secret', text, { actors: [r.owner, l], place: placeId ?? undefined, importance: 8 });
        w.addTimeline('secret', 'A secret is shared', `${w.name(r.owner)} trusted ${w.name(l)} with a secret.`, [r.owner, l]);
        relate(w, l, r.owner, { trust: 8, affinity: 4, familiarity: 3 });
        relate(w, r.owner, l, { trust: 4, affinity: 3 });
      }
    }
  }
}

/** Chance that someone discovers a secret by observing a "tell" (called from the engine). */
export function secretDiscovery(w: World) {
  const secrets = (w.state.flags.secretFacts ?? {}) as Record<string, number>;
  for (const owner of w.chars) {
    const factId = secrets[owner.id];
    const fact = factId ? w.state.facts[factId] : null;
    if (!fact || owner.status === 'sleeping') continue;
    for (const o of w.nearbyChars(owner, 3)) {
      if (o.status === 'sleeping') continue;
      if (w.state.knowledge[o.id]?.[fact.id]) continue;
      // careless owners (low trust in everyone nearby) slip more rarely; observant folk notice more
      const observant = o.profile.traits.some((t) => /observant|curious|sharp|nosy/.test(t)) ? 2.2 : 1;
      if (w.rng.chance(0.0003 * observant * (owner.profile.secret.shame >= 8 ? 0.7 : 1))) {
        if (learn(w, o.id, fact, null)) {
          w.log('secret', `${o.profile.name} stumbled on a clue about ${owner.profile.name}'s secret.`, { actors: [o.id, owner.id], place: o.locationId ?? undefined, importance: 8 });
          w.addTimeline('secret', 'A secret is discovered', `${o.profile.name} worked out something ${owner.profile.name} hoped to keep hidden.`, [o.id, owner.id]);
        }
      }
    }
  }
}

export interface TraceStep {
  tick: number;
  from: string | null;
  to: string;
  factId: number;
  text: string;
}

/** Every hop a story took through the town, oldest first (works across retellings). */
export function traceFact(w: World, anyFactId: number): { root: Fact | undefined; steps: TraceStep[] } {
  const root = w.state.facts[rootOf(w, anyFactId)];
  const steps: TraceStep[] = [];
  for (const [charId, known] of Object.entries(w.state.knowledge)) {
    for (const [fid, entry] of Object.entries(known)) {
      const f = w.state.facts[Number(fid)];
      if (f && rootOf(w, f.id) === root?.id) steps.push({ tick: entry.tick, from: entry.from, to: charId, factId: f.id, text: f.text });
    }
  }
  return { root, steps: steps.sort((a, b) => a.tick - b.tick) };
}

/** Who knows which story (by root). */
export function whoKnowsWhat(w: World): Array<{ root: Fact; knownBy: string[]; versions: number }> {
  const out = new Map<number, { root: Fact; knownBy: Set<string>; versions: Set<number> }>();
  for (const [charId, known] of Object.entries(w.state.knowledge)) {
    for (const fid of Object.keys(known)) {
      const r = rootOf(w, Number(fid));
      const root = w.state.facts[r];
      if (!root) continue;
      if (!out.has(r)) out.set(r, { root, knownBy: new Set(), versions: new Set() });
      out.get(r)!.knownBy.add(charId);
      out.get(r)!.versions.add(Number(fid));
    }
  }
  return [...out.values()].map((v) => ({ root: v.root, knownBy: [...v.knownBy], versions: v.versions.size }));
}
