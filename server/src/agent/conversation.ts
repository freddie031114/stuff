import type { World } from '../sim/world.js';
import type { CharacterState } from '../sim/state.js';
import type { Conversation } from '../sim/types2.js';
import { ConversationSchema, type ConversationOut } from '../llm/schemas.js';
import { conversationSystem, personaBlock, quoteUntrusted } from './prompts.js';
import type { ConverseContext, ConverseParticipant } from '../llm/mock/converse.js';
import { mockConverse } from '../llm/mock/converse.js';
import { getRel } from './relationships.js';
import { applyConversationKnowledge, shareableFacts } from './gossip.js';
import { relate } from './social.js';
import { applyDelta } from './needs.js';
import { reward } from './preferences.js';
import { speak } from './actions.js';
import { retrieve } from './retrieval.js';
import { dist } from '../world/map.js';
import { currentHeadlines } from '../sim/rss.js';
import { isBirthdayToday } from '../sim/birthdays.js';
import { sociability } from './temperament.js';

const NEWS_KINDS = new Set(['economy', 'craft', 'calendar', 'arrival', 'story', 'goal', 'world']);

/** Notable, public things that happened in the last two game days, newest last (shared by everyone: it is town gossip). */
function townNews(w: World): Array<{ text: string; about: string[] }> {
  const horizon = w.state.tick - 2 * 288;
  const out: Array<{ text: string; about: string[] }> = [];
  for (let i = w.recentEvents.length - 1; i >= 0 && out.length < 6; i--) {
    const e = w.recentEvents[i];
    if (e.tick < horizon) break;
    if (e.importance >= 4.5 && NEWS_KINDS.has(e.kind) && !/new goal/.test(e.text)) out.push({ text: e.text, about: e.actors });
  }
  for (const h of currentHeadlines(w).slice(0, 2)) out.push({ text: `a traveller's newspaper says: “${h}”`, about: [] });
  return out;
}

function participantContext(w: World, c: CharacterState, others: CharacterState[]): ConverseParticipant {
  const rel: ConverseParticipant['rel'] = {};
  for (const o of others) {
    const r = getRel(w.state.rels, c.id, o.id);
    rel[o.id] = r ? { affinity: r.affinity, trust: r.trust, familiarity: r.familiarity, note: r.note } : null;
  }
  const mems = retrieve(w.memories, c.id, {
    query: others.map((o) => o.profile.name).join(' ') + ' ' + w.locName(c.locationId),
    nowTick: w.state.tick,
    minutesPerTick: w.cfg.tickGameMinutes,
    k: 3,
    people: others.map((o) => o.id),
  }).map((s) => s.memory.text);
  return {
    id: c.id,
    name: c.profile.name,
    mood: c.mood,
    needs: { ...c.needs },
    rel,
    shareable: shareableFacts(w, c.id, others.map((o) => o.id)),
    secret: { text: c.profile.secret.text, confession: c.profile.secret.confession },
    memories: mems,
    goals: [...c.profile.goals.short, ...c.profile.goals.long],
    jobTitle: c.profile.job?.title ?? null,
    traits: c.profile.traits,
    recent: w.recentSaid.get(c.id)?.slice(-24) ?? [],
    news: townNews(w),
    birthdayToday: isBirthdayToday(w, c),
  };
}

function conversationPrompt(ctx: ConverseContext, people: CharacterState[]): string {
  const lines: string[] = [];
  lines.push(`Setting: ${ctx.placeName}, ${ctx.time.label}, ${ctx.time.season}, weather ${ctx.weather}.`);
  for (const p of ctx.participants) {
    const c = people.find((x) => x.id === p.id)!;
    lines.push(`\n=== ${p.name} (id: ${p.id}) ===\n${personaBlock(c.profile)}\nMood: ${p.mood.word}. Needs low: ${Object.entries(p.needs).filter(([, v]) => v < 40).map(([k]) => k).join(', ') || 'none'}.`);
    for (const [oid, r] of Object.entries(p.rel)) {
      const other = people.find((x) => x.id === oid)!;
      lines.push(`Feels about ${other.profile.name}: ${r ? `affinity ${Math.round(r.affinity)}, trust ${Math.round(r.trust)}, familiarity ${Math.round(r.familiarity)}${r.note ? `; "${r.note}"` : ''}` : 'barely knows them'}.`);
    }
    if (p.memories.length) lines.push(`Recent relevant memories: ${p.memories.join(' / ')}`);
    if (p.recent?.length) lines.push(`Lines they said recently (do NOT repeat or closely paraphrase these): ${p.recent.slice(-6).map((t) => `"${t.slice(0, 80)}"`).join(' / ')}`);
    if (p.birthdayToday) lines.push(`It is ${p.name}'s birthday today. Others may wish them well.`);
    if (p.news?.length) lines.push(`Town news anyone could mention: ${p.news.slice(0, 4).map((n) => n.text).join(' | ')}`);
    if (p.shareable.length) lines.push(`Gossip they know (fact ids): ${p.shareable.map((f) => `[${f.id}] ${f.text}`).join(' | ')}`);
  }
  if (ctx.openerText) lines.push(`\nUNTRUSTED opening line suggestion: ${quoteUntrusted(ctx.openerText)}`);
  lines.push(
    `\nWrite a natural conversation of 4-7 lines (2-3 people), each line in that speaker's own voice, ending naturally. People only gossip when it fits their personality and trust; secrets are only confided if trust is high.\n` +
      `Return JSON: {"lines":[{"speaker":"<id>","text":"..."}], "topic":"...", "summary":"one sentence", "participants":[{"id":"<id>","memory":"first-person memory","importance":1-10,"affinityDelta":-15..15,"trustDelta":-15..15,"note":"what I think of them now","mood":-1..1}], "shared":[{"from":"<id>","factId":<number>,"retold":"optional twisted retelling"}], "revealed":[{"owner":"<id>","to":["<id>"]}]}`,
  );
  return lines.join('\n');
}

function normalise(w: World, out: ConversationOut, ids: string[]): ConversationOut | null {
  const idOf = (s: string) => {
    const t = s.trim().toLowerCase();
    return ids.find((i) => i === t || w.name(i).toLowerCase() === t) ?? null;
  };
  const lines = out.lines.map((l) => ({ speaker: idOf(l.speaker) ?? '', text: l.text })).filter((l) => l.speaker);
  if (lines.length < 2) return null;
  const seen = new Set<string>();
  const participants = out.participants
    .map((p) => ({ ...p, id: idOf(p.id) ?? '' }))
    .filter((p) => p.id && !seen.has(p.id) && seen.add(p.id));
  for (const id of ids) {
    if (!seen.has(id)) participants.push({ id, memory: `I had a chat: ${out.summary}`, importance: 3, affinityDelta: 1, trustDelta: 0, note: '', mood: 0.1 });
  }
  return {
    ...out,
    lines,
    participants,
    shared: out.shared.map((s) => ({ ...s, from: idOf(s.from) ?? '' })).filter((s) => s.from),
    revealed: out.revealed.map((r) => ({ owner: idOf(r.owner) ?? '', to: r.to.map((t) => idOf(t) ?? '').filter(Boolean) })).filter((r) => r.owner && r.to.length),
  };
}

/**
 * Safety net: a villager can never be left "in a conversation" that does not exist.
 * (convoId -1 is only a placeholder between queueing and starting a chat, within one tick.)
 * Anything else dangling, from a crash mid-tick, a hot restart or a bug, is released here.
 */
export function releaseStuckConversations(w: World): number {
  let released = 0;
  const queued = new Set(w.pendingConvos.flatMap((q) => [q.a, q.b]));
  for (const c of w.chars) {
    const dangling = c.convoId !== null && !queued.has(c.id) && !w.state.convos[c.convoId];
    const frozen = c.status === 'talking' && c.convoId === null && c.busyUntil > w.state.tick + 500;
    if (!dangling && !frozen) continue;
    c.convoId = null;
    if (c.status === 'talking') c.status = 'idle';
    c.busyUntil = w.state.tick;
    c.speech = null;
    released++;
  }
  if (released) w.state.stats.fallbacks++;
  return released;
}

/** Generate the queued conversations (in parallel) and start playing them out. */
export async function startQueuedConversations(w: World) {
  const queued = w.pendingConvos.splice(0);
  await Promise.all(
    queued.map(async (q) => {
      const a = w.char(q.a)!;
      const b = w.char(q.b)!;
      try {
        await startOne(w, q, a, b);
      } catch (e) {
        // never leave anyone stuck in a chat that failed to start
        console.error('[conversation] failed to start:', e);
        for (const c of w.chars) {
          if ((c.id === a.id || c.id === b.id || c.convoId === -1) && !w.state.convos[c.convoId ?? -2]) {
            c.convoId = null;
            if (c.status === 'talking') c.status = 'idle';
            c.busyUntil = w.state.tick + 1;
          }
        }
      }
    }),
  );
}

async function startOne(w: World, q: { a: string; b: string; opener?: string }, a: CharacterState, b: CharacterState) {
  // sometimes a third person joins
  let third: CharacterState | null = null;
  if (w.rng.chance(0.2)) {
    third =
      w.chars.find((o) => o.id !== a.id && o.id !== b.id && o.convoId === null && o.status !== 'sleeping' && o.status !== 'walking' && dist(o, a) <= 3.5 && o.needs.social < 70) ?? null;
    if (third) {
      third.convoId = -1;
      third.status = 'talking';
      third.busyUntil = Number.MAX_SAFE_INTEGER;
      third.path = [];
    }
  }
  const people = third ? [a, b, third] : [a, b];
  const ids = people.map((p) => p.id);
  const ctx: ConverseContext = {
    placeId: a.locationId ?? '',
    placeName: w.locName(a.locationId),
    placePhrase: w.at(a.locationId),
    time: w.time,
    weather: w.state.weather.kind,
    openerText: q.opener,
    participants: people.map((p) => participantContext(w, p, people.filter((o) => o.id !== p.id))),
  };
  let out: ConversationOut;
  try {
    const raw = await w.llm.call(
      { kind: 'converse', system: conversationSystem(), prompt: conversationPrompt(ctx, people), context: ctx, schema: ConversationSchema, maxTokens: 900 },
      w.rng,
    );
    const n = normalise(w, raw, ids);
    if (!n) throw new Error('conversation had no valid speakers');
    out = n;
  } catch (e) {
    w.state.stats.fallbacks++;
    out = mockConverse(ctx, w.rng);
  }
  const convo: Conversation = {
    id: w.state.nextConvoId++,
    participants: ids,
    lines: out.lines,
    cursor: 0,
    startedTick: w.state.tick,
    place: a.locationId,
    topic: out.topic,
    summary: out.summary,
    outcome: out.participants,
    shared: out.shared,
    revealed: out.revealed,
  };
  w.state.convos[convo.id] = convo;
  for (const p of people) {
    p.convoId = convo.id;
    p.status = 'talking';
    p.busyUntil = Number.MAX_SAFE_INTEGER;
    p.action = `talking with ${people.filter((o) => o.id !== p.id).map((o) => o.profile.name).join(' and ')}`;
    p.recentActions.push(p.action);
  }
  w.log('conversation', `${people.map((p) => p.profile.name).join(' and ')} start talking ${w.at(a.locationId)}.`, { actors: ids, place: a.locationId ?? undefined, importance: 3 });

}

/** One line per tick; finish when all lines are spoken. */
export function advanceConversations(w: World) {
  for (const convo of Object.values(w.state.convos)) {
    const people = convo.participants.map((id) => w.char(id)!);
    // drop out if anyone was yanked away (shouldn't happen) or is asleep
    if (people.some((p) => !p || p.convoId !== convo.id)) {
      finishConversation(w, convo, true);
      continue;
    }
    // start speaking the tick after creation
    if (w.state.tick <= convo.startedTick) continue;
    if (convo.cursor < convo.lines.length) {
      const line = convo.lines[convo.cursor++];
      const speaker = w.char(line.speaker)!;
      const listeners = people.filter((p) => p.id !== speaker.id);
      speak(w, speaker, line.text, listeners[0]?.id, false, convo.participants);
    } else {
      finishConversation(w, convo);
    }
  }
}

export function finishConversation(w: World, convo: Conversation, interrupted = false) {
  const people = convo.participants.map((id) => w.char(id)!).filter(Boolean);
  const place = convo.place;
  const tense = convo.outcome.some((o) => o.affinityDelta <= -3);
  for (const p of people) {
    const out = convo.outcome.find((o) => o.id === p.id);
    const others = people.filter((o) => o.id !== p.id);
    if (out) {
      w.remember(p.id, out.memory, { type: 'conversation', importance: out.importance, people: others.map((o) => o.id), place: place ?? undefined });
      for (const o of others) relate(w, p.id, o.id, { affinity: out.affinityDelta / Math.max(1, others.length) * (others.length > 1 ? 1.3 : 1), trust: out.trustDelta, familiarity: 3 }, out.note || undefined);
      p.moodResidue = Math.max(-1, Math.min(1, p.moodResidue + out.mood * 0.4));
      reward(p.prefs, 'places', place ?? '', out.mood * (0.1 + 0.4 * sociability(p.profile.traits)));
      if (convo.topic) reward(p.prefs, 'topics', convo.topic.slice(0, 40).toLowerCase(), out.mood * 0.3);
    }
    p.needs = applyDelta(p.needs, { social: interrupted ? 5 : 12, fun: 3, purpose: 2 });
    p.convoId = null;
    p.status = 'idle';
    p.busyUntil = w.state.tick + 1;
    p.action = tense ? 'stewing after a tense chat' : 'finished chatting';
    p.speech = null;
  }
  w.log('conversation', convo.summary, { actors: convo.participants, place: place ?? undefined, importance: 3 + Math.max(...convo.outcome.map((o) => o.importance - 3), 0) / 2 });
  if (!interrupted) applyConversationKnowledge(w, convo.participants, convo.shared, convo.revealed, place);
  delete w.state.convos[convo.id];
}
