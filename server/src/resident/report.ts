import type { Resident } from './resident.js';

export interface Invariant { name: string; ok: boolean; detail?: string }

/** Things that must always be true about a living Resident. */
export function checkInvariants(r: Resident): Invariant[] {
  const e = r.engine, m = r.mem, out: Invariant[] = [];
  const add = (name: string, ok: boolean, detail?: string) => out.push({ name, ok, detail });
  const n = e.me.needs as unknown as Record<string, number>;
  add('needs are finite numbers in 0..100', Object.values(n).every((v) => Number.isFinite(v) && v >= 0 && v <= 100), JSON.stringify(n));
  add('position is on the map', e.me.x >= 0 && e.me.y >= 0 && e.me.x < 56 && e.me.y < 56);
  add('inventory has no negative or fractional counts', Object.values(e.me.inventory).every((v) => Number.isInteger(v) && v >= 0));
  add('structures are on the map and have hp', e.state.structures.every((p) => p.x >= 0 && p.y >= 0 && p.x < 56 && p.y < 56 && Number.isFinite(p.hp)));
  add('no two identical pieces share a tile', (() => { const seen = new Set<string>(); for (const p of e.state.structures) { const k = `${p.x},${p.y},${p.kind}`; if (seen.has(k)) return false; seen.add(k); } return true; })());
  const ch = m.changes({ limit: 100000 });
  add('every change has a reason', ch.every((c) => c.because.length > 3));
  add('every self/belief/taste/skill change cites an episode that exists', ch.filter((c) => ['belief', 'taste', 'skill'].includes(c.kind) || c.subject.startsWith('self:')).every((c) => c.episodes.length > 0 && m.existingIds(c.episodes).length === c.episodes.length), 'a change cites a forgotten episode');
  add('every belief has evidence', m.beliefs(true).every((b) => b.evidence.length > 0));
  add('self versions are consecutive and each has at most 4 changes', (() => { const v = r.selfStore.all(); return v.every((x, i) => x.version === i + 1 && x.changes.length <= 4); })());
  add('episodes are bounded', m.episodeCount() < 4500, String(m.episodeCount()));
  add('prompt prefix never contains live state', !/hunger \w+ \(\d+\)/.test(r.stableText()));
  add('the Resident never claims to be human in its journals', !m.journal({ limit: 2000 }).some((j) => /\bI am (a )?human\b|\bI'm (a )?human\b/i.test(j.text)));
  return out;
}

export interface GrowthReport { text: string; metrics: Record<string, any> }

/** A plain-language account of how the Resident has changed (no jargon). */
export function growthReport(r: Resident): GrowthReport {
  const m = r.mem, e = r.engine;
  const g = m.growth();
  const first = g.find((x) => x.day >= 2) ?? g[0], last = g[g.length - 1];
  const versions = r.selfStore.all();
  const ch = m.changes({ limit: 100000 });
  const byKind = new Map<string, number>();
  for (const c of ch) byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + 1);
  const tastes = m.presentTastes(), beliefs = m.beliefs(), skills = m.skills().filter((s) => s.level >= 5);
  const revised = m.beliefs(true).filter((b) => b.history.length);
  const L: string[] = [];
  L.push(`# How ${e.me.name ?? 'the Resident'} has grown`, '');
  L.push(`${e.me.name ?? 'The Resident'} has lived ${e.time.day + 1} days. It started with nothing in a bare clearing${e.me.name ? ` and chose the name ${e.me.name} after the first few days` : ''}.`, '');
  L.push('## What it has built and learned');
  L.push(`- Built ${e.state.structures.length} pieces${e.state.flags.firstShelter ? ', including a roofed shelter' : ''}${e.hasFn('garden') ? ', a garden' : ''}${e.hasFn('workbench') ? ' and a workshop' : ''}.`);
  L.push(`- Discovered ${Object.keys(e.me.known).length} recipes by trying things, and drew up ${Object.keys(e.me.blueprints).length} of its own building designs.`);
  L.push(`- Became noticeably better at: ${skills.map((s) => `${s.name} (${Math.round(s.level)})`).join(', ') || 'nothing much yet'}.`);
  L.push('', '## Who it is becoming');
  L.push(`- It has ${tastes.length} settled likes or dislikes${tastes.length ? ': ' + tastes.slice(0, 6).map((t) => `${m.tasteLabel(t)} (${t.affect > 0 ? 'likes' : 'dislikes'})`).join(', ') : ''}. None were given to it; each grew from experiences.`);
  L.push(`- It holds ${beliefs.length} beliefs, and has changed its mind about ${revised.length}${revised.length ? ': ' + revised.slice(0, 2).map((b) => `it used to think "${b.history[0].from}"`).join('; ') : ''}.`);
  L.push(`- Its self-description has been rewritten ${Math.max(0, versions.length - 1)} time(s) (now version ${versions.length}).`);
  if (first && last && last !== first) {
    L.push('', '## Then and now', `- Words in its journal: ${first.journalWords} → ${last.journalWords}; distinct words: ${first.vocabulary} → ${last.vocabulary}; average sentence length: ${first.avgSentence} → ${last.avgSentence}.`);
  }
  L.push('', '## Every change has a reason', `The ledger holds ${ch.length} recorded changes (${[...byKind.entries()].map(([k, n]) => `${n} ${k}`).join(', ')}). Each one points to the specific moments that caused it.`);
  L.push('', '## Cost', r.llm.live ? `Real model calls: ${r.llm.stats.realCalls}; total cost $${r.llm.stats.costTotalUsd.toFixed(4)}.` : 'Run on the free mock mind: no money spent, no network used.');
  return { text: L.join('\n').replace(/\n\n\n+/g, '\n\n'), metrics: { days: e.time.day + 1, pieces: e.state.structures.length, recipes: Object.keys(e.me.known).length, tastes: tastes.length, beliefs: beliefs.length, revisedBeliefs: revised.length, selfVersions: versions.length, changes: ch.length, skills: skills.length, first, last } };
}
