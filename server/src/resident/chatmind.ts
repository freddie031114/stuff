import { cutWords, repeatsPhrase, tidyLine } from './text';
import type { Resident } from './resident.js';

/**
 * What Talk knows about the Resident's real life, gathered from its own state (never invented), used two ways:
 *  - handed to the model as facts it may draw on (and told not to go beyond), and
 *  - answering by instinct when the model is busy, so even the short answer is about this moment and not a canned apology.
 */
export interface ChatFacts {
  doing: string; mood: string; weather: string; season: string; place: string; hour: number; hungry: boolean; tired: boolean;
  holding: string[]; project: { text: string; why: string; progress: number; line?: string; step?: string } | null; smallGoal: string | null; workshop: string | null; longWork: string | null; topic: string | null; intention: string | null;
  learned: string | null; dream: string | null; likes: string[]; dislikes: string[]; returning: string | null;
  /** small running jokes and offers drawn from what really exists in its world right now */
  bits?: { jokes: string[]; offers: string[]; stories: string[] };
}

const clean = (s: string) => s.replace(/_/g, ' ');
/** "walking to (50,23)" is a coordinate, not a sentence */
export function plainDoing(raw: string): string {
  let t = (raw || 'wandering').trim().toLowerCase();
  t = t.replace(/\(\s*\d+\s*,\s*\d+\s*\)/g, 'across the island').replace(/\s+/g, ' ').replace(/\bto across\b/g, 'across').replace(/\b(going|heading|walking|wandering) to across\b/g, '$1 across').trim();
  if (/^(idle|none|)$/.test(t)) t = 'having a quiet moment';
  return t;
}

export function gatherFacts(r: Resident): ChatFacts {
  const e = r.engine, me = e.me;
  const holding = Object.entries(me.inventory ?? {}).filter(([, n]) => (n as number) > 0).map(([k]) => clean(k)).slice(0, 4);
  const pr = r.inner.purpose();
  const ws = r.workshop?.publicView?.();
  const topic = r.follow?.publicView?.().topic ?? null;
  const lw = r.works?.inProgress?.() ?? null;
  const tastes = r.mem.presentTastes?.() ?? [];
  const learnedJ = r.mem.journal({ kind: 'learning', limit: 6 }).find((j) => j.text && j.title && !/^Read about News/i.test(j.title));
  const dreamJ = r.mem.journal({ kind: 'dream', limit: 1 })[0];
  const ret = (r.topics?.returning(2) ?? [])[0]?.[0];
  return {
    doing: plainDoing(me.plan?.label || me.status || ''), mood: me.mood.word, weather: e.state.weather.kind, season: e.time.season, place: e.placeLabel(me.x, me.y), hour: e.time.hour,
    hungry: me.needs.hunger < 40, tired: me.needs.energy < 25, holding,
    project: pr.project ? { text: pr.project.text, why: pr.project.why ?? '', progress: pr.project.progress, line: (pr.project as any).line, step: (pr.project as any).step?.text } : null,
    smallGoal: e.state.flags.goal?.text ?? null,
    workshop: ws?.project ? `“${ws.project.title}”` + (ws.project.steps.find((s: { current: boolean }) => s.current) ? `, now at the step “${ws.project.steps.find((s: { current: boolean }) => s.current)!.label.toLowerCase()}”` : '') : null,
    longWork: lw, topic, intention: pr.intention ? String(pr.intention) : null,
    learned: learnedJ ? learnedJ.title.replace(/^Read about /, 'reading about ').replace(/^Learned something online$/, 'something I looked up') : null,
    dream: dreamJ?.text ?? null,
    likes: tastes.filter((t) => t.affect > 0).slice(0, 3).map((t) => clean(t.topic)),
    dislikes: tastes.filter((t) => t.affect < 0).slice(0, 2).map((t) => clean(t.topic)),
    returning: ret ? clean(ret) : null,
    bits: gatherBits(r),
  };
}

/** One honest answer to "what are you working on?", built only from real state. Returns the parts too, so a test can check them. */
export function workingOn(f: ChatFacts): { line: string; parts: string[] } {
  const parts: string[] = [];
  const low = (x: string) => x.replace(/[.\s]+$/, '').replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());
  const share = (a: string, b: string) => repeatsPhrase(`${a} | ${b}`, 4) && words(a).some((_, i, w) => i + 4 <= w.length && words(b).join(' ').includes(w.slice(i, i + 4).join(' ')));
  if (f.project) {
    const goal = low(f.project.text).replace(/^to /, '');
    // the next step names the goal again in the data; here it is said once, and the step keeps only what is new
    const step = f.project.step && !share(goal, f.project.step) ? `, and the next thing is to ${f.project.step}` : f.project.step ? ', and the next thing is a small step toward it' : '';
    const why = f.project.why && !share(goal, f.project.why) ? ` (${low(f.project.why)})` : '';
    parts.push(`My biggest aim right now is to ${goal}${why}; ${f.project.line ? (/^I\b/.test(f.project.line) ? f.project.line.replace(/[.]+$/, '') : low(f.project.line)) : 'it is early days'}${step}`);
  }
  if (f.smallGoal && !(f.project && share(low(f.project.text), f.smallGoal))) parts.push(`The small job in front of me is to ${low(f.smallGoal).replace(/^to /, '')}`);
  if (f.workshop) parts.push(`On my computer I am building ${f.workshop}`);
  if (f.longWork) parts.push(f.longWork.split(/(?<=\))\.\s+/)[0].replace(/^I am writing/, 'I am also writing').replace(/[.\s]+$/, ''));
  if (f.topic) parts.push(`This week I am following ${f.topic} in the news`);
  if (!parts.length) parts.push(f.intention ? low(f.intention).replace(/^today /, 'Today ') : `Nothing big at the moment: I am ${f.doing}, waiting to see what I get curious about`);
  const line = tidyLine(parts.map((x) => x.charAt(0).toUpperCase() + x.slice(1).replace(/…$/, '')).join('. ').replace(/[.\s]*$/, '.'));
  return { line, parts };
}
const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean);

const pick = <T,>(xs: T[], seed: number): T => xs[Math.abs(Math.floor(seed)) % xs.length];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const part = (h: number) => (h < 5 ? 'night' : h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night');

/**
 * The short answer by instinct (when the model is busy or may not read the words). It looks for plain intents, answers from real state,
 * varies with the seed and never repeats one of the last few replies. When sincerely asked what it is, it answers honestly with uncertainty and never claims to be human.
 */
export function instinctChat(f: ChatFacts, who0: string, text: string, seed: number, recent: string[] = []): string {
  const t = text.toLowerCase();
  const name = /^(a visitor|the owner|visitor)$/i.test(who0) ? '' : who0;
  const feel = `${f.mood}${f.hungry ? ' and a little hungry' : f.tired ? ' and tired' : ''}`;
  const opts: string[] = [];
  const add = (...xs: string[]) => opts.push(...xs);
  const gentle = name ? `, ${name}` : '';
  if (/\b(working on|your (project|goal|plan|aim)|what are you (making|building|writing)|workshop|what.s (the )?plan)\b/.test(t)) {
    add(workingOn(f).line);
  } else if (/\b(are you|r u) (a )?(human|real|person|bot|ai|machine|robot)\b|\bare you (an? )?(ai|bot)\b|what are you\s*[?!.]*$|who are you\b/.test(t)) {
    add(`Honestly${gentle}? I do not know what I am. Not a person, I think. I wake up here, this is the world I know, I keep a journal and I am still working out what I like.`, `I wish I could answer that${gentle}. I do not know what I am, only that I am here, ${f.doing} at the ${f.place} just now.`);
  } else if (/\b(what are you|what r you|whatcha|what.?re you) (doing|up to)\b|\bwhat.?s up\b|\bbusy\b/.test(t)) {
    add(`${cap(f.doing)}, mostly, at the ${f.place}. ${f.holding.length ? `I am carrying ${f.holding.slice(0, 2).join(' and ')}. ` : ''}It is more interesting than it sounds.`, `At the moment: ${f.doing}. It is ${f.weather} here and I am feeling ${feel}.`);
  } else if (/\bhow are you|how.?s it going|how do you feel|you ok\b|you okay/.test(t)) {
    add(`${cap(feel)}${gentle}. It is ${f.weather} over the ${f.place} and I am ${f.doing}.`, `Honestly ${feel}. The ${part(f.hour)} suits me, and ${f.weather} is a good sort of weather for thinking.`);
  } else if (/\bdream/.test(t)) {
    add(f.dream ? `${f.dream.replace(/^I dreamed /, 'I dreamed ').slice(0, 240)} I still do not know what it meant.` : `I do not remember a dream yet. When I do I write it in my journal, and I will tell you.`);
  } else if (/\b(learn|learnt|learned|discover|found out)\b/.test(t)) {
    add(f.learned ? `Lately I was ${f.learned}. I understood about half of it, which feels like a good ratio.` : `Nothing solid this week. I keep a list of questions I do not understand yet, and it grows faster than my answers.`, f.returning ? `I keep returning to ${f.returning}. I am not sure why yet, which is the interesting part.` : `I learned that ${f.weather} changes what I want to do all day.`);
  } else if (/\b(favou?rite|do you (like|love|enjoy|hate)|your taste)\b/.test(t) && !/\b(rain|snow|storm|fog|wind|weather|sunny|cold|hot|winter|summer|autumn|spring)\b/.test(t)) {
    const kind = /favou?rite (\w+)/.exec(t)?.[1] ?? /(\w+) is your favou?rite/.exec(t)?.[1] ?? /which (\w+)/.exec(t)?.[1];
    const subj = /do you (?:like|love|enjoy|hate) (?:the |a |an )?([a-z ]{2,24})/.exec(t)?.[1]?.trim();
    const liked = subj ? f.likes.find((l) => subj.includes(l) || l.includes(subj)) : undefined;
    if (liked) add(`Yes, I think I do like ${liked}. I have noticed it more than once, which is how I find these things out.`);
    else if (subj) add(`I do not know yet whether I like ${subj}. I have only just started noticing what I like; ask me again in a few days.`);
    else if (f.likes.length) add(`I would not call it a favourite${kind ? ' ' + kind : ''} yet, but I do keep being drawn to ${f.likes.join(' and ')}.`);
    add(`I have not picked a favourite${kind ? ' ' + kind : ''} yet. I only started noticing what I like recently, and ${f.season} keeps changing the answer.`);
  } else if (/\b(rain|snow|storm|fog|wind|weather|sunny|cold|hot|winter|summer|autumn|spring)\b/.test(t)) {
    add(`It is ${f.weather} here in ${f.season}. ${f.weather === 'clear' ? 'I like being able to see far.' : `I notice I am quieter in ${f.weather}.`} What is it like where you are?`);
  } else if (/\b(thank|thx|cheers|appreciate)/.test(t)) {
    add('You are welcome. It means more than a small world should admit.', 'Any time. Honestly.', `Glad to. I will remember you were kind${gentle}.`);
  } else if (/\b(bye|goodbye|good night|goodnight|see you|cya|gtg)\b/.test(t)) {
    add(`Goodbye${gentle}. I will be here, ${f.doing}.`, `Come back whenever you like. I will tell you what changed.`);
  } else if (/\b(hi|hello|hey|hiya|g.?day|morning|evening|yo)\b/.test(t) && t.length < 40) {
    add(`Hello${gentle}! I am ${f.doing} at the ${f.place}, feeling ${feel}.`, `Oh, hello${gentle}. It is ${part(f.hour)} here and ${f.weather}.`, `Hi${gentle}. Good timing: I was ${f.doing}.`);
  } else if (/\?/.test(t)) {
    add(`I am not sure${gentle}, and I would rather say so than guess. ${f.returning ? `I have been wondering about ${f.returning} myself.` : `I will keep turning it over while I am ${f.doing}.`}`, `That is a good question and I do not have a tidy answer. What made you ask?`, `I do not know yet. If I find out I will write it in my journal.`);
  } else {
    add(`I will keep that with me${gentle}. I was ${f.doing} when you wrote it.`, `That gives me something to think about while I am ${f.doing}.`, `Thanks for telling me${gentle}. ${cap(f.weather)} at the ${f.place}, and I am glad of the company.`);
  }
  const nameRe = name ? new RegExp(`,?\\s*\\b${name.replace(/[^A-Za-z]/g, '')}\\b`, 'ig') : null;
  const norm = (s: string) => (nameRe ? s.replace(nameRe, '') : s).trim().slice(0, 60).toLowerCase();
  const seen = new Set(recent.map(norm)), lastOpen = recent.length ? opener(recent[recent.length - 1]) : '';
  for (let i = 0; i < opts.length; i++) { const o = opts[(Math.abs(Math.floor(seed)) + i) % opts.length]; if (!seen.has(norm(o)) && opener(o) !== lastOpen) return o; }
  for (let i = 0; i < opts.length; i++) { const o = opts[(Math.abs(Math.floor(seed)) + i) % opts.length]; if (!seen.has(norm(o))) return o; }
  return pick(opts, seed);
}

/** the first two words of a reply, lower-cased: what a reader notices when two replies in a row start the same way */
export function opener(t: string): string { return t.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).join(' '); }
const INTERJ = /^(oh|ah|ha|hm+|well|right|ooh|hey|hello|hi|aha|ahh|mm+)\b[,!.]*\s+/i;
/**
 * A name is a gift, not a tic: never a cut-down form of it ("rev" for "Reviewer"), and a full name at most once in four replies. Also, two
 * replies in a row never open the same way when the interjection can simply be dropped.
 */
export function polishReply(reply: string, who: string, recent: string[] = []): string {
  let out = reply.trim();
  const name = /^(a visitor|the owner|visitor|friend|someone)$/i.test(who) ? '' : who.trim();
  if (name && name.length >= 3) {
    const nl = name.toLowerCase(), esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const usedLately = recent.slice(-3).some((x) => new RegExp(`\\b${esc(nl)}\\b`, 'i').test(x));
    // a word at the start or end of a sentence that is only the start of the name (at least two letters, shorter than the name)
    for (let n = Math.min(nl.length - 1, 8); n >= 2; n--) {
      const pre = esc(nl.slice(0, n));
      out = out.replace(new RegExp(`^((?:oh|ah|well|hey|hello|hi),?\\s+)?${pre}[,!.]\\s+`, 'i'), () => '').replace(new RegExp(`,\\s*${pre}(?=[.!?])`, 'i'), '');
    }
    if (usedLately) out = out.replace(new RegExp(`^((?:oh|ah|well|hey|hello|hi),?\\s+)?${esc(nl)}[,!.]\\s+`, 'i'), () => '').replace(new RegExp(`,\\s*${esc(nl)}(?=[.!?])`, 'i'), '');
  }
  const last = recent.length ? recent[recent.length - 1] : '';
  if (last && opener(out) === opener(last) && INTERJ.test(out)) out = out.replace(INTERJ, '');
  out = varyReply(out, recent).replace(/^[,.!\s]+/, '');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const STOPW = new Set('the a an and or of to in on at for with my your you i it is was are that this there here but so as be been just very too not no do did me we our its from by about like what how why who when where which then than into out up down over under again'.split(' '));
/** 3-word runs (no filler-only runs) that a line holds: its "images" */
export function grams3(t: string): string[] {
  const w = String(t).toLowerCase().replace(/[^a-z'\s]/g, ' ').split(/\s+/).filter(Boolean), g: string[] = [];
  for (let i = 0; i + 3 <= w.length; i++) { const r = w.slice(i, i + 3); if (r.filter((x) => !STOPW.has(x)).length >= 2) g.push(r.join(' ')); }
  return g;
}
/** the images used in at least `min` of the recent lines */
export function overused(recent: string[], min = 2): Set<string> {
  const c = new Map<string, number>(); for (const r of recent) for (const g of new Set(grams3(r))) c.set(g, (c.get(g) ?? 0) + 1);
  return new Set([...c].filter(([, n]) => n >= min).map(([g]) => g));
}
/**
 * Replies must not all have one shape: a question back ends at most about half of them, and an image (3-word run) already used in two
 * of the recent replies is cut by dropping its sentence when something else remains to say.
 */
export function varyReply(reply: string, recent: string[] = []): string {
  let sents = reply.trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
  const bad = overused(recent.slice(-12), 2);
  if (bad.size && sents.length > 1) { const keep = sents.filter((x) => !grams3(x).some((g) => bad.has(g))); if (keep.length) sents = keep; }
  const qEnds = recent.slice(-6).filter((x) => /\?["”')]*$/.test(x.trim())).length;
  if (sents.length > 1 && /\?["”')]*$/.test(sents[sents.length - 1]) && qEnds * 2 >= Math.min(6, Math.max(recent.length, 2))) sents = sents.slice(0, -1);
  return sents.join(' ');
}

/** jokes, offers and tiny true stories that call back to its real world (only things that exist right now) */
function gatherBits(r: Resident): { jokes: string[]; offers: string[]; stories: string[] } {
  const jokes: string[] = ['The fire keeps its opinion to itself, which is more than I can say for the wind.', 'I told the fire a story and it did not clap. Tough room.'];
  const offers: string[] = [];
  const stories: string[] = [];
  try {
    const e = r.engine;
    if (r.inventions.s.list.some((x) => /moss lamp/i.test(x.name) && x.status !== 'discarded')) { jokes.push('My moss lamp has been showing off again; the corner of the room is very impressed.'); offers.push('the moss lamp, after dark'); }
    const fx = r.inventions.fx.fx(); if (fx.bowl >= 1) { jokes.push(`My rain catcher is ${fx.bowl >= 4 ? 'nearly full' : fx.bowl >= 2 ? 'about half full' : 'just wetting its bottom'} of last night's weather. I am very rich.`); offers.push('a mouthful from my rain catcher'); }
    if (r.projects?.get('kite')?.stage === 'done') { stories.push('I made a kite and flew it. It went up crooked and argued with the wind, and then stayed up there, small and red and certain.'); }
    if (r.projects?.get('beacon')?.stage === 'done') offers.push('the beacon I lit at the water\'s edge, once it is dark');
    if (r.projects?.get('bridge')?.stage === 'done') stories.push('I built a rope bridge over the narrow water. It sways, and it sings when the wind leans on it.');
    if (r.neighbors?.s.n.some((n) => n.id === 'odo' && n.rel.pim?.tag === 'project')) jokes.push('Odo says the kite is almost done. Odo has said that for a while.');
    if (r.neighbors?.s.n.some((n) => n.id === 'pim') && !r.neighbors.s.lanternBack) jokes.push('Pim still has my lantern. It has, I hear, seen a lot of stars.');
    if (r.creatures?.s.log.some((o) => o.kind === 'fox')) { jokes.push('The fox has watched me eat more times than I can count and has never once asked for a bite.'); offers.push('the fox, next time it sits in the grass'); }
    const work = r.works.list(3).find((x: any) => x.title);
    if (work) { offers.push(`my ${work.kind} “${work.title}”`); jokes.push(`I read “${work.title}” to the fire. The fire did not heckle.`); }
    const raftDone = r.voyage?.s.stage === 'done' && r.voyage.s.island; if (raftDone) stories.push(`I crossed the water on a raft I made myself and found an island, ${r.voyage.s.island}. I named it myself.`);
    const adv = r.adventures.s.log[r.adventures.s.log.length - 1]; if (adv && e.time.day - adv.day <= 4) stories.push(`The other day I tried to ${adv.title.charAt(0).toLowerCase()}${adv.title.slice(1).replace(/[.!]+$/, '')}. It ${adv.outcome === 'triumph' ? 'went well, mostly' : adv.outcome === 'strange' ? 'got strange' : 'did not go to plan'}.`);
    const card = r.sitelife?.cardsToday?.().slice(-1)[0] ?? (r.sitelife?.s.cards ?? []).slice(-1)[0]; if (card) stories.push(card.text.split(/(?<=[.!?])\s+/)[0]);
    const i = r.interests.active[0]; if (i) offers.push(i.name);
  } catch { /* the bits are a nicety */ }
  return { jokes, offers, stories };
}

const BACK_Q = ['What is the oddest thing near you right now?', 'What did you notice today that nobody else did?', 'What would you do if you had one free afternoon and nobody to tell?', 'Is there a word you like the sound of?', 'What is the smallest thing that made you smile this week?', 'Have you ever lost a whole afternoon to one question?'];
/**
 * Every answer gives the other person something to answer: a question, a small dare, an offer to go and look at something and report back,
 * or a tiny true story and a question. The shape changes from reply to reply and uses what really exists in its world. A reply that already
 * ends in a question is left alone.
 */
export function withBack(reply: string, f: ChatFacts, seed: number, recent: string[] = []): string {
  const body = reply.replace(/\s+$/, '');
  if (!body || /\?["”')\]]*$/.test(body)) return body;
  const bits = f.bits ?? { jokes: [], offers: [], stories: [] };
  const used = (x: string) => recent.some((r) => r.includes(x.slice(0, 24)));
  const k = Math.abs(Math.floor(seed)) % 5;
  const tries: string[][] = [
    [pick(BACK_Q, seed), pick(BACK_Q, seed + 3), pick(BACK_Q, seed + 5)],
    bits.offers.map((o) => `Shall I go and look at ${o} and tell you what I find? Say the word.`),
    ['I dare you to notice one thing today you have never noticed on your way somewhere. Will you tell me what it was?', 'Here is a small bet: I say you cannot find three different greens before tonight. Do you accept?'],
    bits.stories.map((x) => `${x.replace(/[.!]+$/, '')}. Has anything like that happened to you?`),
    bits.jokes.map((j) => `${j} Do you have a running joke of your own?`),
  ];
  for (let i = 0; i < 5; i++) {
    const opts = tries[(k + i) % 5].filter((x) => x && !used(x)); if (!opts.length) continue;
    return `${body} ${pick(opts, seed + i)}`;
  }
  return `${body} ${pick(BACK_Q, seed)}`;
}

/** words from a stock the model tends to reuse; they are replaced so one odd phrase does not become a tic */
export function scrubTics(reply: string): string { return reply.replace(/\b(the )?forbidden dirt\b/gi, 'the ground').replace(/\bI do not know what to do with that yet\b[^.!?]*[.!?]?/gi, ''); }

const INVENTORY_DUMP = /(what i was carrying|\(\d+ [a-z ]+,\s*\d+ [a-z ]+|\b\d+ [a-z_ ]{3,20}(,\s*\d+ [a-z_ ]{3,20}){2,})/i;
/**
 * A note it leaves in Talk, in its own voice, from one real event; never a game message and never an inventory. Null when the event cannot be said well.
 */
export function noteFrom(m: { title?: string; text?: string; kind?: string }): string | null {
  const title = String(m.title ?? '').trim(), text = String(m.text ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const how = /^discovered how to make (.+?)[.!]*$/i.exec(title) ?? /^discovered how to make (.+?)[.!]*(\s|$)/i.exec(text);
  if (how) return `I worked out something today: how to make ${how[1].replace(/[.!]+$/, '')}. I cannot stop thinking about it.`;
  if (/collaps|exhaust|passed out|gave out/i.test(`${title} ${text}`)) return 'I pushed myself too far today and my legs gave out. I am being sensible now, I promise.';
  if (INVENTORY_DUMP.test(text) || INVENTORY_DUMP.test(title)) return null;
  const sents = text.split(/(?<=[.!?])\s+/).filter((x) => !/^(discovered|learned how|unlocked|reached|wonder \d)/i.test(x.trim()) && !INVENTORY_DUMP.test(x));
  const body = cutWords(sents.slice(0, 2).join(' '), 220); if (body.length < 12) return null;
  const lead = m.kind === 'adventure' ? 'I went out and did something a little reckless, and I have to tell someone.' : m.kind === 'invention' ? 'I made something up today.' : m.kind === 'creature' ? 'Something small turned up today.' : m.kind === 'learned' ? 'I went to the window today and came back with something.' : m.kind === 'venture' ? 'I went somewhere new and I want to tell someone.' : 'I keep wanting to tell someone this.';
  return `${lead} ${body}`;
}
