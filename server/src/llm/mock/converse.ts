import type { MoodInfo, Needs, GameTime } from '@town/shared';
import type { Rng } from '../../util/rng.js';
import type { ConversationOut } from '../schemas.js';
import { say } from './voices.js';
import { clamp } from '../../util/text.js';
import { clash } from '../../agent/temperament.js';

export interface ConverseParticipant {
  id: string;
  name: string;
  mood: MoodInfo;
  needs: Needs;
  /** how this speaker feels about each other participant */
  rel: Record<string, { affinity: number; trust: number; familiarity: number; note: string } | null>;
  shareable: Array<{ id: number; text: string; aboutId: string | null; aboutName: string | null }>;
  secret: { text: string; confession: string } | null;
  memories: string[];
  goals: string[];
  jobTitle: string | null;
  traits: string[];
}

export interface ConverseContext {
  placeId: string;
  placeName: string;
  placePhrase?: string;
  time: GameTime;
  weather: string;
  openerText?: string;
  topicHint?: string;
  participants: ConverseParticipant[];
}

const REACTIONS = [
  'No! Really?',
  'I had a feeling about that.',
  'Well. That explains a lot.',
  'Hmm. I\'ll keep my ears open.',
  'You\'re joking.',
  'Goodness. And who else knows?',
  'I don\'t know what to say to that.',
  'That\'s... quite something.',
];

const MUTATIONS: Array<[RegExp, string]> = [
  [/\ba bit\b/i, 'a lot'],
  [/\bsome\b/i, 'loads of'],
  [/\bsaid\b/i, 'swore'],
  [/\bwas\b/i, 'was apparently'],
  [/\bnever\b/i, 'never ever'],
  [/\bhas been\b/i, 'has secretly been'],
];

export function mutateFact(text: string, rng: Rng): string {
  const prefix = rng.pick(['Apparently ', 'I heard that ', 'Word is that ', 'Supposedly ']);
  let t = text.replace(/^(apparently|i heard that|word is that|word is|supposedly)\s+/i, '');
  for (const [re, rep] of MUTATIONS) {
    if (re.test(t) && rng.chance(0.5)) {
      t = t.replace(re, rep);
      break;
    }
  }
  if (rng.chance(0.4)) t += ' ...and that\'s just what I heard.';
  const first = t.split(' ')[0];
  const lowerable = /^(the|a|an|some|someone|every|everyone|it|there|his|her|their|this|that|he|she|they|no|nobody)$/i.test(first);
  return prefix + (lowerable ? t.charAt(0).toLowerCase() + t.slice(1) : t);
}

const TOPIC_LINES: Record<string, (rng: Rng, a: ConverseParticipant, b: ConverseParticipant, ctx: ConverseContext) => [string, string]> = {};

function topicChoices(a: ConverseParticipant, b: ConverseParticipant, ctx: ConverseContext, rng: Rng) {
  const topics: Array<[string, number]> = [
    ['smalltalk', 2],
    ['weather', ctx.weather === 'clear' || ctx.weather === 'sunny' ? 0.6 : 2],
    ['work', a.jobTitle || b.jobTitle ? 1.5 : 0.3],
    ['goal', a.goals.length ? 1.2 : 0],
    ['needs', a.needs.hunger < 40 || a.needs.energy < 35 ? 2.5 : 0.2],
    ['compliment', (a.rel[b.id]?.affinity ?? 0) > 15 ? 1.6 : 0.3],
    ['tease', (a.rel[b.id]?.affinity ?? 0) > 10 ? 1 : 0.2],
    ['worry', a.mood.valence < -0.1 ? 1.5 : 0.2],
    ['memory', a.memories.length ? 1.2 : 0],
  ];
  return rng.weighted(
    topics.map((t) => t[0]),
    topics.map((t) => t[1]),
  );
}

function topicExchange(topic: string, a: ConverseParticipant, b: ConverseParticipant, ctx: ConverseContext, rng: Rng): [string, string, string] {
  const vars = { name: b.name, place: ctx.placeName };
  const varsB = { name: a.name, place: ctx.placeName };
  switch (topic) {
    case 'weather':
      return [say(a.id, 'weather', rng, vars), say(b.id, 'smalltalk', rng, varsB), `the ${ctx.weather} weather`];
    case 'work':
      return [say(a.id, 'work', rng, vars), say(b.id, 'work', rng, varsB), 'work'];
    case 'goal': {
      const g = rng.pick(a.goals);
      return [`I've been meaning to... ${g.charAt(0).toLowerCase() + g.slice(1)}.`, say(b.id, rng.chance(0.5) ? 'compliment' : 'smalltalk', rng, varsB), 'plans and goals'];
    }
    case 'needs': {
      const s = a.needs.hunger < 40 ? 'hungry' : 'tired';
      return [say(a.id, s, rng, vars), say(b.id, 'worry', rng, varsB), s === 'hungry' ? 'being hungry' : 'being tired'];
    }
    case 'compliment':
      return [say(a.id, 'compliment', rng, vars), say(b.id, 'happy', rng, varsB), 'a kind word'];
    case 'tease':
      return [say(a.id, 'tease', rng, vars), say(b.id, 'tease', rng, varsB), 'a bit of teasing'];
    case 'worry':
      return [say(a.id, 'worry', rng, vars), say(b.id, 'compliment', rng, varsB), 'a worry'];
    case 'memory': {
      const m = rng.pick(a.memories).replace(/^I /, '');
      return [`I keep thinking about it: I ${m.charAt(0).toLowerCase() + m.slice(1)}`.slice(0, 220), say(b.id, 'smalltalk', rng, varsB), 'something that happened'];
    }
    default:
      return [say(a.id, 'smalltalk', rng, vars), say(b.id, 'smalltalk', rng, varsB), 'small talk'];
  }
}

export function mockConverse(ctx: ConverseContext, rng: Rng): ConversationOut {
  const P = ctx.participants;
  const byId = Object.fromEntries(P.map((p) => [p.id, p]));
  const lines: Array<{ speaker: string; text: string }> = [];
  const shared: ConversationOut['shared'] = [];
  const revealed: ConversationOut['revealed'] = [];
  const topics: string[] = [];
  let gossiped = 0;
  let confessed = 0;

  const [a, b] = [P[0], P[1]];
  const affAB = a.rel[b.id]?.affinity ?? 0;
  const affBA = b.rel[a.id]?.affinity ?? 0;

  // greeting
  const greetS = affAB >= 30 ? 'greetClose' : affAB <= -15 ? 'greetCold' : 'greet';
  lines.push({ speaker: a.id, text: ctx.openerText?.trim() || say(a.id, greetS, rng, { name: b.name }) });
  const replyS = affBA >= 30 ? 'greetClose' : affBA <= -15 ? 'greetCold' : 'greet';
  lines.push({ speaker: b.id, text: say(b.id, replyS, rng, { name: a.name }) });
  if (P[2]) lines.push({ speaker: P[2].id, text: say(P[2].id, 'greet', rng, { name: a.name }) });

  // body: 1-2 exchanges. gossip takes priority when someone has something juicy and trusts the listener.
  const exchanges = rng.int(1, 2);
  for (let i = 0; i < exchanges && lines.length < 7; i++) {
    const speaker = P[i % P.length];
    const listeners = P.filter((p) => p.id !== speaker.id);
    const listener = rng.pick(listeners);
    // secret confession
    if (speaker.secret && !confessed) {
      const trust = speaker.rel[listener.id]?.trust ?? 0;
      const fam = speaker.rel[listener.id]?.familiarity ?? 0;
      const aff = speaker.rel[listener.id]?.affinity ?? 0;
      if (trust >= 50 && fam >= 25 && aff >= 20 && rng.chance(0.22)) {
        lines.push({ speaker: speaker.id, text: `Can I tell you something, ${listener.name}? Promise it stays between us. ${speaker.secret.confession}` });
        lines.push({ speaker: listener.id, text: rng.pick(['I won\'t breathe a word. Thank you for trusting me.', 'Oh. Oh, that\'s... I\'m glad you told me.', 'Your secret is safe with me. Mostly.']) });
        revealed.push({ owner: speaker.id, to: [listener.id] });
        topics.push('a confided secret');
        confessed++;
        continue;
      }
    }
    // gossip
    const juicy = speaker.shareable.filter((f) => f.aboutId !== listener.id);
    if (juicy.length && gossiped < 2) {
      const trust = listener.rel[speaker.id]?.trust ?? 20;
      if (rng.chance(0.55 + (speaker.id === 'pip' || speaker.id === 'mira' ? 0.25 : 0) + trust / 500)) {
        const f = rng.pick(juicy);
        const retold = rng.chance(0.45) ? mutateFact(f.text, rng) : undefined;
        const body = retold ?? f.text;
        lines.push({ speaker: speaker.id, text: `${say(speaker.id, 'gossipLead', rng)} ${body}` });
        lines.push({ speaker: listener.id, text: rng.pick(REACTIONS) });
        shared.push({ from: speaker.id, factId: f.id, ...(retold ? { retold } : {}) });
        topics.push(f.aboutName ? `gossip about ${f.aboutName}` : 'gossip');
        gossiped++;
        continue;
      }
    }
    const topic = topicChoices(speaker, listener, ctx, rng);
    const [l1, l2, label] = topicExchange(topic, speaker, listener, ctx, rng);
    lines.push({ speaker: speaker.id, text: l1 });
    lines.push({ speaker: listener.id, text: l2 });
    topics.push(label);
  }

  // farewell
  const closer = P[rng.int(0, P.length - 1)];
  const other = P.find((p) => p.id !== closer.id)!;
  lines.push({ speaker: closer.id, text: say(closer.id, 'farewell', rng, { name: other.name }) });

  // outcomes
  const friction = clash(a.traits, b.traits);
  const moodDrag = Math.max(0, -(a.mood.valence + b.mood.valence) / 2);
  const grudge = affAB < -20 || affBA < -20 ? 0.5 : 0;
  const closeness = Math.max(affAB, affBA) > 45 ? -0.08 : 0;
  const tense = rng.chance(clamp(0.05 + friction * 0.22 + moodDrag * 0.35 + grudge + closeness, 0, 0.85));
  if (tense) lines.splice(Math.min(lines.length - 1, 3), 0, { speaker: b.id, text: rng.pick(['I don\'t think that\'s fair, and I\'m not going to pretend otherwise.', 'Is that really how you see it? Honestly.', 'Perhaps you should mind your own business.', 'That was uncalled for.']) }, { speaker: a.id, text: rng.pick(['Well! There\'s no need to take that tone.', 'I was only being honest.', 'Fine. Have it your way.']) });
  const participants: ConversationOut['participants'] = P.map((p) => {
    const others = P.filter((o) => o.id !== p.id);
    const avgAff = others.reduce((s, o) => s + (p.rel[o.id]?.affinity ?? 0), 0) / others.length;
    let delta = tense ? -rng.int(3, 7) : rng.int(1, 4) + (p.mood.valence > 0.2 ? 1 : 0) + (confessed ? 4 : 0) + (gossiped ? 1 : 0);
    if (avgAff > 40) delta = Math.max(0, delta - 1); // diminishing returns on close friends
    const note = tense
      ? `${others.map((o) => o.name).join(' and ')} rubbed me up the wrong way.`
      : avgAff + delta >= 30
        ? `${others.map((o) => o.name).join(' and ')} is good company.`
        : avgAff + delta >= 10
          ? `${others.map((o) => o.name).join(' and ')} seems decent enough.`
          : `Still working out ${others.map((o) => o.name).join(' and ')}.`;
    const topicText = topics.join(', ') || 'small talk';
    const names = others.map((o) => o.name).join(' and ');
    const memory = tense
      ? `I had a tense talk with ${names} ${ctx.placePhrase ?? 'at the ' + ctx.placeName}, about ${topicText}.`
      : `I chatted with ${names} ${ctx.placePhrase ?? 'at the ' + ctx.placeName} about ${topicText}.${confessed && p.secret ? ' I confided my secret.' : ''}`;
    return {
      id: p.id,
      memory,
      importance: clamp(3 + (gossiped ? 2 : 0) + (confessed ? 4 : 0) + (tense ? 2 : 0), 1, 10),
      affinityDelta: delta,
      trustDelta: tense ? -2 : confessed ? 4 : gossiped ? 1 : 1,
      note,
      mood: tense ? -0.35 : 0.2 + (confessed ? 0.1 : 0),
    };
  });

  const names = P.map((p) => p.name).join(' and ');
  return {
    lines: lines.slice(0, 8),
    topic: topics[0] ?? 'small talk',
    summary: `${names} talked about ${topics.join(', ') || 'small talk'} ${ctx.placePhrase ?? 'at the ' + ctx.placeName}.${tense ? ' It got tense.' : ''}`,
    participants,
    shared,
    revealed,
  };
}

void TOPIC_LINES;
