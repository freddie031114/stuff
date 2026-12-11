import type { Resident } from './resident.js';

/**
 * What Talk knows about the Resident's real life, gathered from its own state (never invented), used two ways:
 *  - handed to the model as facts it may draw on (and told not to go beyond), and
 *  - answering by instinct when the model is busy, so even the short answer is about this moment and not a canned apology.
 */
export interface ChatFacts {
  doing: string; mood: string; weather: string; season: string; place: string; hour: number; hungry: boolean; tired: boolean;
  holding: string[]; project: { text: string; why: string; progress: number } | null; smallGoal: string | null; workshop: string | null; longWork: string | null; topic: string | null; intention: string | null;
  learned: string | null; dream: string | null; likes: string[]; dislikes: string[]; returning: string | null;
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
    project: pr.project ? { text: pr.project.text, why: pr.project.why ?? '', progress: pr.project.progress } : null,
    smallGoal: e.state.flags.goal?.text ?? null,
    workshop: ws?.project ? `“${ws.project.title}”` + (ws.project.steps.find((s: { current: boolean }) => s.current) ? `, now at the step “${ws.project.steps.find((s: { current: boolean }) => s.current)!.label.toLowerCase()}”` : '') : null,
    longWork: lw, topic, intention: pr.intention ? String(pr.intention) : null,
    learned: learnedJ ? learnedJ.title.replace(/^Read about /, 'reading about ').replace(/^Learned something online$/, 'something I looked up') : null,
    dream: dreamJ?.text ?? null,
    likes: tastes.filter((t) => t.affect > 0).slice(0, 3).map((t) => clean(t.topic)),
    dislikes: tastes.filter((t) => t.affect < 0).slice(0, 2).map((t) => clean(t.topic)),
    returning: ret ? clean(ret) : null,
  };
}

/** One honest answer to "what are you working on?", built only from real state. Returns the parts too, so a test can check them. */
export function workingOn(f: ChatFacts): { line: string; parts: string[] } {
  const parts: string[] = [];
  const low = (x: string) => x.replace(/[.\s]+$/, '').replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());
  if (f.project) parts.push(`My biggest aim right now is to ${low(f.project.text).replace(/^to /, '')}${f.project.why ? ` (${low(f.project.why)})` : ''}; I think I am ${Math.round(f.project.progress * 100)}% of the way there`);
  if (f.smallGoal) parts.push(`The small job in front of me is to ${low(f.smallGoal).replace(/^to /, '')}`);
  if (f.workshop) parts.push(`On my computer I am building ${f.workshop}`);
  if (f.longWork) parts.push(f.longWork.split(/(?<=\))\.\s+/)[0].replace(/^I am writing/, 'I am also writing').replace(/[.\s]+$/, ''));
  if (f.topic) parts.push(`This week I am following ${f.topic} in the news`);
  if (!parts.length) parts.push(f.intention ? low(f.intention).replace(/^today /, 'Today ') : `Nothing big at the moment: I am ${f.doing}, waiting to see what I get curious about`);
  const line = parts.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join('. ').replace(/[.\s]*$/, '.');
  return { line, parts };
}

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
  const norm = (s: string) => s.trim().slice(0, 60).toLowerCase();
  const seen = new Set(recent.map(norm));
  for (let i = 0; i < opts.length; i++) { const o = opts[(Math.abs(Math.floor(seed)) + i) % opts.length]; if (!seen.has(norm(o))) return o; }
  return pick(opts, seed);
}
