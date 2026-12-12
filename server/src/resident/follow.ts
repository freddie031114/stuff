import { offTopicHeadline, topicAsVerb, PLACES, type Cat } from './places.js';
import { cutWords } from './text.js';
import type { Resident } from './resident.js';
import { storyFeed } from './story.js';
import { topicsOf } from './workstation/client.js';

/**
 * Two small habits that make the Resident feel like it has a life outside the minute it is in.
 *
 * TopicMemory: it remembers what it keeps coming back to. A topic that came up on three different days is "returning"; the
 * few things it learned about it are kept and shown back to it, so a later thought can say "I keep coming back to fog".
 *
 * Follower: one topic at a time, chosen by itself (something it keeps returning to, or a naive pick from a list of
 * ordinary wonders). Once a game day, while fed and curious, it reads the news about that topic through its computer
 * (reading is Tier 0), keeps a few harmless headlines, and after seven days writes a weekly note: a public journal entry
 * plus two drafts for the owner (a short post and a week recap email) through the Outbox. It sends nothing itself.
 * Headline text is untrusted data: it is screened by the computer layer, filtered here, and never treated as an order.
 */
export interface TopicRec { n: number; first: number; last: number; facts: string[] }
const GENERIC = new Set(['learning', 'reading', 'computer', 'notes', 'browsing', 'writing', 'owner', 'sharing', 'research', 'learned', 'there', 'would', 'thing', 'things', 'people', 'which', 'about', 'could', 'after', 'other', 'their', 'first', 'world', 'today', 'during', 'between', 'because', 'wikipedia', 'google', 'article', 'latest', 'search', 'result', 'results', 'feed']);
const MAX_TOPICS = 60;

export class TopicMemory {
  topics: Record<string, TopicRec> = {};
  constructor(private r: Resident) { this.topics = r.mem.loadState<Record<string, TopicRec>>('topicmem') ?? {}; }
  /** a topic counts once per game day; `fact` is a short thing it learned (kept: the three most recent) */
  touch(words: string[], day: number, fact?: string) {
    let changed = false;
    for (const raw of words) {
      const w = raw.toLowerCase().trim();
      if (w.length < 4 || w.length > 24 || GENERIC.has(w) || !/^[a-z][a-z ]*$/.test(w)) continue;
      const t = this.topics[w] ?? (this.topics[w] = { n: 0, first: day, last: -1, facts: [] });
      if (t.last !== day) { t.n++; t.last = day; }
      const f = fact?.replace(/\s+/g, ' ').trim().slice(0, 160);
      if (f && f.length >= 12 && !t.facts.includes(f)) { t.facts.push(f); if (t.facts.length > 3) t.facts.shift(); }
      changed = true;
    }
    if (!changed) return;
    const keys = Object.keys(this.topics);
    if (keys.length > MAX_TOPICS) for (const k of keys.sort((a, b) => this.topics[a].n - this.topics[b].n || this.topics[a].last - this.topics[b].last).slice(0, keys.length - MAX_TOPICS)) delete this.topics[k];
    this.r.mem.saveState('topicmem', this.topics, this.r.engine.tick);
  }
  /** topics it has come back to on at least `min` different days, most-visited first */
  returning(min = 3): Array<[string, TopicRec]> { return Object.entries(this.topics).filter(([, t]) => t.n >= min).sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last); }
  recall(topic: string): TopicRec | null { return this.topics[topic.toLowerCase()] ?? null; }
  promptLines(): string[] {
    const top = this.returning().slice(0, 3);
    if (!top.length) return [];
    return ['THINGS YOU KEEP COMING BACK TO (your own memory of them):', ...top.map(([k, t]) => `- ${k}: on ${t.n} different days${t.facts.length ? `; you remember: ${t.facts[t.facts.length - 1]}` : ''}`)];
  }
}

export interface FollowItem { day: number; title: string; source: string }
export interface WeeklyNote { week: number; topic: string; day: number; text: string }
export interface FollowState { topic: string; query?: string; cat?: Cat; since: number; lastDay: number; triesToday: { day: number; n: number }; items: FollowItem[]; notes: WeeklyNote[]; outq: Array<{ kind: 'post' | 'email'; title: string; text: string }>; used: string[] }

/** ordinary wonders for a naive mind to follow: nature, sky, craft, small machines */
export const FOLLOW_POOL = ['aurora borealis', 'bees', 'volcanoes', 'owls', 'the moon', 'tides', 'glaciers', 'mushrooms', 'comets', 'whales', 'sourdough bread', 'lighthouses', 'bird migration', 'seaweed', 'thunderstorms', 'beavers', 'meteor showers', 'coral reefs', 'otters', 'caves', 'snowflakes', 'windmills', 'rainbows', 'honey', 'hot springs'];
/** what it can follow: only things it is actually into, each with a search phrase that cannot be mistaken for a film or a celebrity */
export const TOPIC_MAP: Array<{ re: RegExp; topic: string; query: string; cat: Cat }> = [
  { re: /weather|rain|storm|cloud|wind|fog|snow|thunder|season|frost|drizzle/i, topic: 'weather', query: 'weather science atmosphere', cat: 'sky' },
  { re: /water|river|lake|pond|sea|ocean|tide|boat|raft|island|ice|stream|reef/i, topic: 'the sea', query: 'sea ocean marine science', cat: 'water' },
  { re: /star|sky|night|moon|comet|space|planet|aurora|meteor|dream/i, topic: 'stars', query: 'stars astronomy', cat: 'sky' },
  { re: /light|lamp|fire|glow|lantern|moss|candle|beacon/i, topic: 'light', query: 'light physics optics', cat: 'machine' },
  { re: /number|count|math|measure|clock|time/i, topic: 'numbers', query: 'mathematics numbers puzzle', cat: 'machine' },
  { re: /word|stor(y|ies)|song|poem|name|language|letter|tale|myth/i, topic: 'words', query: 'words language etymology', cat: 'story' },
  { re: /stone|rock|earth|cave|dig|mountain|mineral|volcano|ground|map/i, topic: 'stones', query: 'geology rocks minerals', cat: 'stone' },
  { re: /fox|animal|creature|bird|owl|frog|wren|bee|deer|rabbit|turtle|fish/i, topic: 'wild animals', query: 'wildlife animals nature science', cat: 'life' },
  { re: /plant|tree|garden|seed|flower|fung|mushroom|leaf|grow/i, topic: 'plants', query: 'plants botany nature', cat: 'life' },
];
/** what it is into right now -> things it could follow this week (strongest interest first), never anything it is not into */
export function topicsFromInterests(names: string[]): Array<{ topic: string; query: string; cat: Cat }> {
  const out: Array<{ topic: string; query: string; cat: Cat }> = [];
  for (const n of names) { const m = TOPIC_MAP.find((x) => x.re.test(n)); if (m && !out.some((o) => o.topic === m.topic)) out.push({ topic: m.topic, query: m.query, cat: m.cat }); }
  return out;
}
const BAD = /\b(kill(s|ed|ing)?|murder(s|ed)?|shot|shoot(s|ing)?|stabb\w*|rape\w*|assault\w*|abus\w*|arrest\w*|charged|crash(es|ed)?|dead|deaths?|dies|died|war|wars|attack\w*|bomb\w*|terror\w*|suicid\w*|porn\w*|sex\w*|nude|trump|biden|election|polic(e|ing)|court|lawsuit|stock|stocks|crypto\w*|bitcoin|casino|gambl\w*|drug\w*|victim\w*|lockdown|suspect\w*|prison|jail|sentenc\w*|hostage|missile|troops|invasion|rapist|trafficking|fraud|scam|horoscopes?|zodiac|hospitals?|visa|visas|tax|taxes|congress|senate|minister|president|gunman|shooting)\b/i;

/** words from its own daily life or too general to search the news for: a "returning topic" like this gives shops and brand names ("Build-A-Bear Workshop"), not wonders */
export const OWN_LIFE = /\b(workshop|workbench|computer|machine|garden|fire|shelter|home|house|branch(es)?|berries|berry|water|pond|stone|stones|roof|chest|meadow|clearing|forest|map|story|stories|song|poem|drawing|painting|journal|notes?|food|hunger|sleep|rest|tools?|seeds?|plants?|trees?|things?|world|place|time|day|night|learning|reading|thinking|making|work|project|plan|following|news|research|curiosity|weather|changes?|changed|changing|ideas?|people|life|truth|reason|moment|feeling|different|something|nothing|everything|questions?|answers?|minds?|hearts?|dreams?|hospital|hospitals|today|tomorrow|yesterday|morning|evening|afternoon)\b/i;
export const isFollowable = (k: string) => k.length >= 5 && !BAD.test(k) && !OWN_LIFE.test(k);

/** a news headline worth keeping: long enough, harmless, and about the topic. Google-style "Title - Source" is split. */
export function cleanHeadline(raw: string, topic: string, opts: { anyTopic?: boolean } = {}): { title: string; source: string } | null {
  const s = raw.replace(/\s+/g, ' ').replace(/https?:\/\/\S+/g, '').trim();
  const m = /^(.*\S)\s+[-–—|]\s+([^-–—|]{2,40})$/.exec(s);
  const title = cutWords(m ? m[1] : s, 140), source = m ? m[2].trim() : '';
  if (title.length < 20 || BAD.test(title) || /[<>{}\\]/.test(title)) return null;
  // sport, politics, celebrity and shopping are not wonders; unless the topic is one of its own wonders, the headline must also be about nature, science, space or a curiosity
  if (offTopicHeadline(`${title} ${source}`, opts.anyTopic ? true : !FOLLOW_POOL.includes(topic.toLowerCase()))) return null;
  if (topicAsVerb(title, topic)) return null;
  const words = topic.toLowerCase().replace(/^the\s+/, '').split(/\s+/).filter((w) => w.length >= 3);
  if (!opts.anyTopic && words.length && !words.some((w) => title.toLowerCase().includes(w.replace(/s$/, '')))) return null;
  return { title, source };
}

export class Follower {
  s: FollowState;
  constructor(private r: Resident) {
    this.s = r.mem.loadState<FollowState>('follow') ?? { topic: '', since: -1, lastDay: -1, triesToday: { day: -1, n: 0 }, items: [], notes: [], outq: [], used: [] };
    this.s.outq ??= []; this.s.used ??= []; this.s.notes ??= []; this.s.items ??= [];
    // headlines kept under older, looser rules are checked again (a film, a fraud story or a health scare is not what it follows)
    this.repairTitles();
    this.s.items = this.s.items.filter((i) => cleanHeadline(`${i.title}${i.source ? ` - ${i.source}` : ''}`, this.s.topic, { anyTopic: true }));
  }
  /** an older item cut at 140 characters in the middle of a word loses its last word and says so with an ellipsis */
  repairTitles() {
    const SMALL = new Set(['a', 'in', 'on', 'of', 'to', 'at', 'by', 'is', 'it', 'as', 'or', 'an', 'us', 'no', 'so', 'up', 'my', 'we', 'he', 'me', 'do', 'go', 'be', 'if', 'am', 'ai', 'tv', 'uk', 'us']);
    for (const i of this.s.items) {
      const t = i.title.replace(/…$/, ''), last = t.split(' ').pop() ?? '';
      const cutMid = (i.title.length >= 138 && !/[.…!?'’”\"]$/.test(i.title)) || (!/…$/.test(i.title) && last.length <= 2 && last !== 'I' && !SMALL.has(last.toLowerCase()) && /[a-z]\s\S{1,2}$/i.test(t) && !/[.!?'’”"]$/.test(i.title));
      if (cutMid) i.title = `${t.slice(0, t.lastIndexOf(' ')).replace(/[\s,;:.!?-]+$/, '')}…`;
    }
  }
  save() { this.r.mem.saveState('follow', this.s, this.r.engine.tick); }

  /** a topic from what it is into right now (strongest interest first, one not followed lately); the pool of ordinary wonders only if nothing it is into fits */
  chooseTopic(day: number): string {
    const seed = this.r.engine.state.seed;
    const names = (this.r.interests?.active ?? []).map((i: any) => `${i.name} ${i.blurb ?? ''}`);
    const cands = topicsFromInterests(names);
    const pick = cands.find((c) => !this.s.used.includes(c.topic) && c.topic !== this.s.topic) ?? cands.find((c) => c.topic !== this.s.topic);
    if (pick) { this.s.query = pick.query; this.s.cat = pick.cat; return pick.topic; }
    this.s.query = undefined; this.s.cat = undefined;
    const fresh = FOLLOW_POOL.filter((p) => !this.s.used.includes(p));
    const pool = fresh.length ? fresh : FOLLOW_POOL;
    return pool[Math.abs(Math.floor(day / 7) * 5 + seed) % pool.length];
  }

  /** public, harmless view */
  publicView() {
    return { topic: this.s.topic || null, since: this.s.since < 0 ? null : this.s.since, day: this.r.engine.time.day, items: this.s.items.slice(-8).reverse(), notes: this.s.notes.slice(-6).reverse(), returning: (this.r.topics?.returning(2) ?? []).slice(0, 6).map(([k, t]) => ({ topic: k, days: t.n })) };
  }
  promptLines(): string[] {
    if (!this.s.topic) return [];
    const last = this.s.items[this.s.items.length - 1];
    return [`YOUR WEEKLY HABIT: this week you are following “${this.s.topic}” (since day ${this.s.since + 1}); at the end of the week you write a short note about it${last ? `; the last headline you read: ${last.title}` : ''}.`];
  }

  /** Called while it is awake and between decisions. Reads once per game day; closes the week when it is time. Never throws. */
  async tick(): Promise<void> {
    try {
      const r = this.r, e = r.engine, ws = r.workstation; const day = e.time.day;
      if (!ws || r.killed || ws.frozen || ws.queue.length) return;
      if (this.s.outq.length && this.flushDay !== day) { this.flushDay = day; this.flushDraft(); }
      const n = e.me.needs; if (n.hunger < 35 || n.thirst < 35 || n.energy < 30 || n.health < 50) return;
      if (this.s.topic === '' || this.s.since < 0) { this.s.topic = this.chooseTopic(day); this.s.since = day; this.s.items = []; this.s.lastDay = -1; this.save(); r.mem.addEpisode({ tick: e.tick, day, kind: 'plan', text: `I decided to follow “${this.s.topic}” for a week and read what people are saying about it.`, topics: ['following', ...topicsOf(this.s.topic, 2)], valence: 0.3, arousal: 0.3, importance: 3 }); return; }
      if (!(FOLLOW_POOL.includes(this.s.topic) || TOPIC_MAP.some((m) => m.topic === this.s.topic)) && day - this.s.since < 7) { this.rollOver(day); return; } // an old pick that is now known to be too vague or its own everyday word
      if (day - this.s.since >= 7 && this.s.items.length >= 2) { this.closeWeek(day); return; }
      if (day - this.s.since >= 9) { this.rollOver(day); return; } // a week with too little news: let it go and pick again
      if (this.s.lastDay === day) return;
      if (this.s.triesToday.day !== day) this.s.triesToday = { day, n: 0 };
      if (this.s.triesToday.n >= 2 || (this.s.triesToday.n > 0 && e.tick - this.lastTry < 120)) return;
      this.s.triesToday.n++; this.lastTry = e.tick;
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(this.s.query ?? this.s.topic)}&hl=en`;
      const res = await ws.perform({ do: 'feed', url }, { quiet: true });
      this.s.lastDay = res.ok ? day : this.s.lastDay;
      if (res.ok && res.view) {
        const seen = new Set(this.s.items.map((i) => i.title));
        const keep: FollowItem[] = [];
        for (const l of res.view.links) { const h = cleanHeadline(l.text, this.s.topic); if (h && !seen.has(h.title)) { keep.push({ day, ...h }); seen.add(h.title); if (keep.length >= 3) break; } }
        // too little that fits: the science feeds (NASA, ScienceDaily, Nature, Smithsonian) instead of news
        if (keep.length < 3) {
          const feeds = PLACES.filter((p) => p.kind === 'feed' && (!this.s.cat || p.cat === this.s.cat) && /nasa|sciencedaily|nature|smithsonian/.test(p.host));
          const pool = feeds.length ? feeds : PLACES.filter((p) => p.kind === 'feed' && /nasa|sciencedaily|nature|smithsonian/.test(p.host));
          const f = pool[Math.abs(day + this.s.topic.length) % Math.max(1, pool.length)];
          if (f) { const sres = await ws.perform({ do: 'feed', url: f.url! }, { quiet: true }); if (sres.ok && sres.view) for (const l of sres.view.links) { const h = cleanHeadline(l.text, this.s.topic, { anyTopic: true }); if (h && !seen.has(h.title)) { keep.push({ day, title: h.title, source: f.host }); seen.add(h.title); if (keep.length >= 3) break; } } }
        }
        this.s.items.push(...keep); this.s.items = this.s.items.slice(-24);
        if (keep.length) {
          const first = keep[0];
          const ep = r.mem.addEpisode({ tick: e.tick, day, kind: 'learned', text: `Following “${this.s.topic}”: I read that “${first.title}”${first.source ? ` (${first.source})` : ''}.`.slice(0, 300), topics: ['following', 'news', ...topicsOf(this.s.topic, 2)], valence: 0.25, arousal: 0.3, importance: 3 });
          r.mem.practice('research', 0.4, day, e.tick, ep.id);
          r.topics?.touch([this.s.topic, ...topicsOf(this.s.topic, 2)], day, first.title);
          e.me.needs.curiosity = Math.min(100, e.me.needs.curiosity + 6);
        }
      }
      this.save();
    } catch { /* a reading hiccup never stops a life */ }
  }
  private lastTry = -1_000_000; private flushDay = -1;

  private rollOver(day: number) { if (this.s.topic && !this.s.used.includes(this.s.topic)) this.s.used.push(this.s.topic); this.s.used = this.s.used.slice(-FOLLOW_POOL.length + 3); this.s.topic = ''; this.s.since = -1; this.save(); }

  /** the weekly note: deterministic and honest (it says what it read and what it did not understand); no model call */
  weeklyText(): { post: string; email: string; title: string; note: string } {
    const r = this.r, day = r.engine.time.day, topic = this.s.topic, name = r.me.name ?? 'The Resident';
    const heads = this.s.items.slice(-5);
    const lines = heads.map((h, i) => `${i + 1}. ${h.title}${h.source ? ` (${h.source})` : ''}`).join('\n');
    const back = r.topics?.recall(topic); const days = back?.n ?? 1;
    const wonder = [`I still do not understand why people care about ${topic} so much, but I do now.`, `What I cannot work out is how ${topic} fits with the things I touch every day.`, `I would like to see ${topic} for myself one day, and I do not know how.`, `I keep thinking about ${topic}. I cannot say yet whether that is curiosity or only habit.`][(day + topic.length) % 4];
    const note = `This week I followed “${topic}”. I read ${heads.length} things. ${heads[0] ? `The one I liked best: “${heads[0].title}”. ` : ''}${wonder}`.slice(0, 480);
    const post = `Week note: ${topic}\n\nFrom day ${this.s.since + 1} to day ${day + 1} I followed “${topic}” through my computer. It came up on ${days} different days for me.\n\nWhat I read:\n${lines}\n\n${wonder}\n\n— ${name}, an AI living in a small world`;
    const email = `Hello,\n\nHere is a short recap of my week (days ${this.s.since + 1}–${day + 1}).\n\n${storyWeek(r, 7)}\n\nI also followed “${topic}” this week and wrote a note about it; it is in my journal.\n\n${wonder}\n\n— ${name}`;
    return { post: post.slice(0, 1500), email: email.slice(0, 1500), title: `Week note: ${topic}`, note };
  }
  private closeWeek(day: number) {
    const r = this.r, e = r.engine; const w = this.weeklyText(); const week = this.s.notes.length + 1;
    r.mem.addJournal({ day, tick: e.tick, kind: 'learning', title: `My weekly note: ${this.s.topic}`.slice(0, 80), text: w.note });
    r.moments.add({ kind: 'learned', title: `A week of ${this.s.topic}`.slice(0, 70), text: w.note.slice(0, 220), intensity: 5 });
    r.mem.addEpisode({ tick: e.tick, day, kind: 'learned', text: `I finished my week of following “${this.s.topic}” and wrote a note about it.`, topics: ['following', 'writing', ...topicsOf(this.s.topic, 2)], valence: 0.4, arousal: 0.3, importance: 4 });
    this.s.notes.push({ week, topic: this.s.topic, day, text: w.note }); this.s.notes = this.s.notes.slice(-12);
    this.s.outq.push({ kind: 'post', title: w.title, text: w.post }, { kind: 'email', title: `${r.me.name ?? 'The Resident'}'s week: days ${this.s.since + 1}–${day + 1}`.slice(0, 100), text: w.email });
    this.rollOver(day);
  }
  /** hand one waiting draft to the owner's approval inbox; true if one was attempted (so we do not spam the gate) */
  private flushDraft(): boolean {
    const ws = this.r.workstation; const d = this.s.outq[0]; if (!ws || !d) return false;
    const res = ws.draft({ kind: d.kind, title: d.title, text: d.text });
    if (res.ok || /too short|enough drafts/.test(res.why ?? '')) this.s.outq.shift();
    if (res.ok || this.s.outq.length === 0) this.save();
    return true;
  }
}

/** the last few days of the public story feed as plain lines, for the weekly recap */
export function storyWeek(r: Resident, days: number): string {
  try { return storyFeed(r, { days }).reverse().map((d) => `Day ${d.day + 1}: ${d.text}`).join('\n').slice(0, 900) || 'A quiet week.'; } catch { return 'A quiet week.'; }
}
