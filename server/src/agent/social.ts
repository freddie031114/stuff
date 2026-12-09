import type { World } from '../sim/world.js';
import { adjustRel, ensureRel, naturalAffinity, relationshipLabel, type RelDelta } from './relationships.js';

/** Adjust A's view of B and detect story milestones (first friendship, rivalry, close bond). */
export function relate(w: World, from: string, to: string, d: RelDelta, note?: string) {
  const before = ensureRel(w.state.rels, from, to).affinity;
  const a = w.char(from);
  const b = w.char(to);
  if (a && b && d.affinity && d.affinity > 0) {
    // warmth gets harder to add the further someone is above their natural level with this person
    const nat = naturalAffinity({ id: a.id, traits: a.profile.traits }, { id: b.id, traits: b.profile.traits });
    d = { ...d, affinity: d.affinity * Math.min(1, Math.max(0.05, 1 - Math.max(0, before - nat) / 45)) };
  }
  const r = adjustRel(w.state.rels, from, to, d, w.state.tick, note);
  const flags = (w.state.flags.milestones ??= {}) as Record<string, number>;
  const pair = [from, to].sort().join('+');
  const mutual = (key: string, cond: boolean, title: string, text: string, kind = 'relationship') => {
    const k = `${key}:${pair}`;
    if (cond && !flags[k]) {
      flags[k] = w.state.tick;
      w.log('relationship', text, { actors: [from, to], importance: 7 });
      w.addTimeline(kind, title, text, [from, to]);
    }
  };
  const other = w.state.rels[`${to}>${from}`];
  mutual('friends', r.affinity >= 35 && (other?.affinity ?? 0) >= 20 && before < 35, 'A new friendship', `${w.name(from)} and ${w.name(to)} have become friends.`);
  mutual('rivals', r.affinity <= -30 && before > -30, 'A rivalry begins', `${w.name(from)} and ${w.name(to)} have fallen out.`);
  mutual('close', r.affinity >= 65 && (other?.affinity ?? 0) >= 50, 'Best friends', `${w.name(from)} and ${w.name(to)} are now the closest of friends.`);
  return r;
}

export function relLabel(w: World, from: string, to: string): string {
  return relationshipLabel(w.state.rels[`${from}>${to}`] ?? null);
}

/** Once a day every opinion drifts a few percent back towards the pair's natural level (see naturalAffinity). */
export function driftRelationships(w: World) {
  for (const [key, r] of Object.entries(w.state.rels)) {
    const [from, to] = key.split('>');
    const a = w.char(from);
    const b = w.char(to);
    if (!a || !b) continue;
    const nat = naturalAffinity({ id: a.id, traits: a.profile.traits }, { id: b.id, traits: b.profile.traits });
    const wobble = (w.rng.next() - 0.5) * 2;
    r.affinity = Math.max(-100, Math.min(100, Math.round((r.affinity + (nat - r.affinity) * 0.04 + wobble) * 10) / 10));
  }
}
