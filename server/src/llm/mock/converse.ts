import type { MoodInfo, Needs, GameTime } from '@town/shared';
import type { Rng } from '../../util/rng.js';
import type { ConversationOut } from '../schemas.js';
import { say, lineKey, pickFresh, type SayOpts } from './voices.js';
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
  /** normalised keys of lines this person said recently (to avoid repeating themselves) */
  recent?: string[];
  /** town happenings from the last couple of days this person could have heard about, as short plain sentences */
  news?: Array<{ text: string; about: string[] }>;
  /** is it this person's birthday today? */
  birthdayToday?: boolean;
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

const BIRTHDAY_WISHES = ['Happy birthday, {name}!', 'Many happy returns, {name}!', '{name}! Happy birthday! Did anyone bake you something?', 'Is it true it is your birthday, {name}? Happy birthday!', 'Happy birthday, {name}. Another year, and still here with us.'];
const BIRTHDAY_THANKS = ['Oh, you remembered! Thank you, {name}.', 'Thank you, {name}. That means more than you know.', 'Ha, news travels fast. Thanks, {name}!', 'You are kind, {name}. Quite the day so far.'];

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
  if (rng.chance(0.4) && t.length < 130) t += ' ...and that\'s just what I heard.';
  const first = t.split(' ')[0];
  const lowerable = /^(the|a|an|some|someone|every|everyone|it|there|his|her|their|this|that|he|she|they|no|nobody)$/i.test(first);
  return prefix + (lowerable ? t.charAt(0).toLowerCase() + t.slice(1) : t);
}

const TOPIC_LINES: Record<string, (rng: Rng, a: ConverseParticipant, b: ConverseParticipant, ctx: ConverseContext) => [string, string]> = {};

const NEWS_LEADS = ['Did you hear? ', 'Have you heard? ', 'Big news: ', 'You will never guess. ', 'Did you see? ', 'Funny thing, ', 'So, apparently: '];
const NEWS_REPLIES = ['Well, well.', 'I hadn\'t heard that!', 'That is something.', 'Good for them. Probably.', 'This town never sits still.', 'Huh. I\'ll have to see for myself.', 'And I thought today would be quiet.'];

/** News the speaker could pass on to this listener (not about the listener, and not already told in this chat). */
function newsFor(a: ConverseParticipant, b: ConverseParticipant) {
  return (a.news ?? []).filter((n) => !n.about.includes(b.id) && !n.about.includes(a.id));
}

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
    ['news', newsFor(a, b).length ? 2.2 : 0],
  ];
  return rng.weighted(
    topics.map((t) => t[0]),
    topics.map((t) => t[1]),
  );
}

type Sayer = (p: ConverseParticipant, s: Parameters<typeof say>[1], vars?: Record<string, string>) => string;

function topicExchange(topic: string, a: ConverseParticipant, b: ConverseParticipant, ctx: ConverseContext, rng: Rng, sayFor: Sayer): [string, string, string] {
  const vars = { name: b.name, place: ctx.placeName };
  const varsB = { name: a.name, place: ctx.placeName };
  switch (topic) {
    case 'weather':
      return [sayFor(a, 'weather', vars), sayFor(b, 'smalltalk', varsB), `the ${ctx.weather} weather`];
    case 'work':
      return [sayFor(a, 'work', vars), sayFor(b, 'work', varsB), 'work'];
    case 'goal': {
      const g = rng.pick(a.goals);
      return [`I've been meaning to... ${g.charAt(0).toLowerCase() + g.slice(1)}.`, sayFor(b, rng.chance(0.5) ? 'compliment' : 'smalltalk', varsB), 'plans and goals'];
    }
    case 'needs': {
      const s = a.needs.hunger < 40 ? 'hungry' : 'tired';
      return [sayFor(a, s, vars), sayFor(b, 'worry', varsB), s === 'hungry' ? 'being hungry' : 'being tired'];
    }
    case 'compliment':
      return [sayFor(a, 'compliment', vars), sayFor(b, 'happy', varsB), 'a kind word'];
    case 'tease':
      return [sayFor(a, 'tease', vars), sayFor(b, 'tease', varsB), 'a bit of teasing'];
    case 'worry':
      return [sayFor(a, 'worry', vars), sayFor(b, 'compliment', varsB), 'a worry'];
    case 'news': {
      const n = rng.pick(newsFor(a, b));
      return [`${pickFresh(NEWS_LEADS, undefined, rng)}${n.text.charAt(0).toLowerCase() === n.text.charAt(0) ? n.text : n.text}`.slice(0, 230), pickFresh(NEWS_REPLIES, undefined, rng), 'the news'];
    }
    case 'memory': {
      const m = rng.pick(a.memories).replace(/^I /, '');
      return [`I keep thinking about it: I ${m.charAt(0).toLowerCase() + m.slice(1)}`.slice(0, 220), sayFor(b, 'smalltalk', varsB), 'something that happened'];
    }
    default:
      return [sayFor(a, 'smalltalk', vars), sayFor(b, 'smalltalk', varsB), 'small talk'];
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
  // per-speaker memory of recent lines, topped up as this conversation goes on
  const avoid = new Map(P.map((p) => [p.id, new Set(p.recent ?? [])]));
  const sayFor: Sayer = (p, sit, vars = {}) => {
    const o: SayOpts = { avoid: avoid.get(p.id), hour: ctx.time.hour, weather: ctx.weather, season: ctx.time.season, place: ctx.placeName };
    const t = say(p.id, sit, rng, vars, o);
    avoid.get(p.id)!.add(lineKey(t, vars.name));
    return t;
  };
  const fresh = (p: ConverseParticipant, list: string[]) => {
    const t = pickFresh(list, avoid.get(p.id), rng);
    avoid.get(p.id)!.add(lineKey(t));
    return t;
  };
  const affAB = a.rel[b.id]?.affinity ?? 0;
  const affBA = b.rel[a.id]?.affinity ?? 0;

  // greeting
  const greetS = affAB >= 30 ? 'greetClose' : affAB <= -15 ? 'greetCold' : 'greet';
  const wish = !!b.birthdayToday && affAB > -15 && !ctx.openerText && rng.chance(0.9);
  lines.push({ speaker: a.id, text: wish ? fresh(a, BIRTHDAY_WISHES).split('{name}').join(b.name) : ctx.openerText?.trim() || sayFor(a, greetS, { name: b.name }) });
  const replyS = affBA >= 30 ? 'greetClose' : affBA <= -15 ? 'greetCold' : 'greet';
  lines.push({ speaker: b.id, text: wish ? fresh(b, BIRTHDAY_THANKS).split('{name}').join(a.name) : sayFor(b, replyS, { name: a.name }) });
  if (P[2]) lines.push({ speaker: P[2].id, text: sayFor(P[2], 'greet', { name: a.name }) });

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
        lines.push({ speaker: listener.id, text: fresh(listener, ['I won\'t breathe a word. Thank you for trusting me.', 'Oh. Oh, that\'s... I\'m glad you told me.', 'Your secret is safe with me. Mostly.']) });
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
        lines.push({ speaker: speaker.id, text: `${sayFor(speaker, 'gossipLead')} ${body}` });
        lines.push({ speaker: listener.id, text: fresh(listener, REACTIONS) });
        shared.push({ from: speaker.id, factId: f.id, ...(retold ? { retold } : {}) });
        topics.push(f.aboutName ? `gossip about ${f.aboutName}` : 'gossip');
        gossiped++;
        continue;
      }
    }
    const topic = topicChoices(speaker, listener, ctx, rng);
    const [l1, l2, label] = topicExchange(topic, speaker, listener, ctx, rng, sayFor);
    lines.push({ speaker: speaker.id, text: l1 });
    lines.push({ speaker: listener.id, text: l2 });
    topics.push(label);
  }

  // farewell
  const closer = P[rng.int(0, P.length - 1)];
  const other = P.find((p) => p.id !== closer.id)!;
  lines.push({ speaker: closer.id, text: sayFor(closer, 'farewell', { name: other.name }) });

  // outcomes
  const friction = clash(a.traits, b.traits);
  const moodDrag = Math.max(0, -(a.mood.valence + b.mood.valence) / 2);
  const grudge = affAB < -20 || affBA < -20 ? 0.5 : 0;
  const closeness = Math.max(affAB, affBA) > 45 ? -0.08 : 0;
  const tense = rng.chance(clamp(0.05 + friction * 0.22 + moodDrag * 0.35 + grudge + closeness, 0, 0.85));
  if (tense)
    lines.splice(
      Math.min(lines.length - 1, 3),
      0,
      { speaker: b.id, text: fresh(b, ['I don\'t think that\'s fair, and I\'m not going to pretend otherwise.', 'Is that really how you see it? Honestly.', 'Perhaps you should mind your own business.', 'That was uncalled for.', 'You always do this.', 'I expected better of you, ' + a.name + '.', 'Say that again, I dare you.', 'Funny. I thought we were past this.']) },
      { speaker: a.id, text: fresh(a, ['Well! There\'s no need to take that tone.', 'I was only being honest.', 'Fine. Have it your way.', 'I didn\'t mean it like that. Not entirely.', 'Let\'s just leave it, shall we?', 'You\'re twisting my words.', 'Hmph. Think what you like.']) },
    );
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
