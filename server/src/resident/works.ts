import type { Resident } from './resident.js';

/**
 * Long works: a story, song or poem that grows over several days, one chapter per day at most. Each time the Resident decides to make
 * a story/song/poem the piece becomes the next chapter of the work it is writing (or starts a new one). A work finishes after a few
 * chapters, with a highlight. Chapter text is the model's own words when it wrote some; otherwise a small naive generator weaves in
 * what is really true right now (place, weather, season, what it carries, how it feels), with a recurring character, so the pieces
 * read as one thing that grows. Nothing here ever uses visitor text. Everything is public (it is the Resident's own creative work).
 */
export interface Chapter { n: number; day: number; text: string; creation: number | null }
export interface Work { id: number; kind: 'story' | 'song' | 'poem'; title: string; character: string; refrain: string; startedDay: number; finishedDay: number | null; target: number; chapters: Chapter[] }

const SCHEMA = `CREATE TABLE IF NOT EXISTS works (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, title TEXT NOT NULL, character TEXT NOT NULL, refrain TEXT NOT NULL, started_day INTEGER NOT NULL, finished_day INTEGER, target INTEGER NOT NULL, chapters TEXT NOT NULL DEFAULT '[]');`;
export const WORK_KINDS = ['story', 'song', 'poem'] as const;
const TARGET: Record<string, number> = { story: 5, song: 4, poem: 3 };
const LABEL: Record<string, string> = { story: 'chapter', song: 'verse', poem: 'stanza' };

/** tiny seeded generator so writing never touches the world's own random stream (simulations stay reproducible) */
function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length) % xs.length];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const CHARACTERS = ['a heron who collects spoons', 'a small grey stone that wanted to be a mountain', 'a fox who is afraid of rain', 'a pale goat the colour of the moon', 'a lantern with no light in it yet', 'a beetle who kept very careful accounts', 'a cloud that had come down too low', 'a crow who believed it was a king'];
const WANTS = ['the end of the river', 'a word for the colour of the sky', 'somewhere warm to put its feet', 'a friend who would not ask questions', 'the thing that makes the wind', 'one perfectly round thing', 'a name that fit'];
const STRANGE = ['“I do not know what you are, but you are very welcome to stay.”', '“Everything here used to be somewhere else.”', '“Be careful, the ground is only pretending to be still.”', '“I counted the stars and got a different number each time.”', '“Nobody told me what to be, so I am trying everything.”'];
const REFRAINS = ['and the {w} goes on', 'oh, who is there to say', 'and I am here, and that is fine', 'little by little, day by day', 'under the wide and wondering sky'];

export function titleFor(kind: string, character: string, place: string, rnd: () => number): string {
  const who = character.replace(/^an? /, '').split(' ')[0];
  const forms = kind === 'song' ? [`The ${cap(who)} Song`, `A Song for the ${cap(place)}`, `Ballad of the ${cap(who)}`] : kind === 'poem' ? [`Lines for the ${cap(place)}`, `The ${cap(who)}, Quietly`, `Small Poem of the ${cap(place)}`] : [`The ${cap(who)} and the ${cap(place)}`, `How the ${cap(who)} Found Out`, `The Long Walk of the ${cap(who)}`];
  return pick(rnd, forms);
}

interface Facts { place: string; weather: string; season: string; part: string; item: string | null; mood: string; hungry: boolean; cold: boolean }
function factsNow(r: Resident): Facts {
  const e = r.engine, t = e.time, me = e.me;
  const h = t.hour; const part = h < 5 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  const items = Object.entries(me.inventory).filter(([, n]) => n > 0).map(([k]) => k.replace(/_/g, ' '));
  return { place: e.placeLabel(me.x, me.y), weather: e.state.weather.kind, season: t.season, part, item: items.length ? items[(t.day * 7 + me.x) % items.length | 0] : null, mood: me.mood.word, hungry: me.needs.hunger < 35, cold: me.needs.warmth < 35 };
}

/** one chapter, verse or stanza in the Resident's naive voice, built from true facts about today */
export function writeChapter(w: Pick<Work, 'kind' | 'character' | 'refrain' | 'chapters' | 'target' | 'id'>, f: Facts, n: number): string {
  const rnd = mulberry(w.id * 977 + n * 131 + f.place.length * 7);
  const who = w.character, Who = cap(who), sky = f.weather === 'clear' ? 'a clear' : `a ${f.weather}`, last = n >= w.target;
  const w2 = f.weather === 'clear' ? 'sky' : f.weather;
  if (w.kind === 'song') {
    const refrain = w.refrain.replace('{w}', w2);
    const lines = [[`I walked to the ${f.place} in ${sky} ${f.part},`, `${cap(f.season)} was leaning on my shoulder,`], [`I was carrying ${f.item ?? 'nothing at all'}, and ${f.hungry ? 'my stomach hummed along' : 'it was enough'},`, `${Who} was somewhere up ahead,`], [`The ${f.place} had changed since yesterday,`, `Nobody here will tell me why,`], [`I felt ${f.mood}, and that was all I knew,`, `The light went ${f.part === 'evening' ? 'gold and low' : 'wide and slow'},`]];
    const [a, b] = lines[(n - 1) % lines.length];
    return `${a}\n${b}\n${last ? 'And now I know a little more than I did,' : 'And I do not know where this goes,'}\n${cap(refrain)}.`;
  }
  if (w.kind === 'poem') {
    const l1 = [`The ${f.place} is quiet in ${f.season}.`, `${cap(f.part)} again, and ${sky} sky.`, `Today I noticed ${f.item ? `my ${f.item}` : 'my own hands'}.`];
    const l2 = [`${Who} would have liked it here.`, `I do not understand it yet. I like it anyway.`, `Everything is somewhere between before and after.`];
    return `${pick(rnd, l1)}\n${pick(rnd, l2)}\n${last ? `This is where I stop, feeling ${f.mood}.` : `I am ${f.mood}, and the ${w2} does not mind.`}`;
  }
  // story
  const first = w.chapters.length === 0;
  if (first) return `${Who} lived near the ${f.place}. It was ${sky} ${f.part} in ${f.season}, and ${who} was looking for ${pick(rnd, WANTS)}. ${cap(who)} did not know yet that the search would take a long time.`;
  if (last) return `In the end ${who} came back to the ${f.place}. It was ${sky} ${f.part}. ${f.hungry ? `${Who} was hungry, but` : `${Who} was ${f.mood}, and`} it turned out the looking had been the thing. Nothing was solved. Everything felt a little more like home.`;
  const mid = [
    `${Who} met someone by the ${f.place} and did not understand them at all. They said, ${pick(rnd, STRANGE)} ${Who} thought about that for the whole ${f.part}.`,
    `${cap(sky)} ${f.part} came, and ${who} had only ${f.item ?? 'a very small idea'} to hold. ${f.cold ? 'It was cold, and ' : ''}${Who} learned that ${f.item ? `${f.item} is better than nothing` : 'nothing can be heavy'}.`,
    `${Who} lost the way at the ${f.place}, then found it again somewhere else. ${cap(f.season)} made everything look unfamiliar, which ${who} decided was a kind of gift.`,
    `${Who} sat still for a whole ${f.part} and watched the ${w2}. It is possible that nothing happened. It is also possible that everything did.`,
  ];
  return pick(rnd, mid);
}

export class Works {
  constructor(private r: Resident) { r.mem.db.exec(SCHEMA); }
  private row(x: any): Work { return { id: x.id, kind: x.kind, title: x.title, character: x.character, refrain: x.refrain, startedDay: x.started_day, finishedDay: x.finished_day, target: x.target, chapters: JSON.parse(x.chapters || '[]') }; }
  list(limit = 20): Work[] { return (this.r.mem.db.prepare('SELECT * FROM works ORDER BY id DESC LIMIT ?').all(limit) as any[]).map((x) => this.row(x)); }
  get(id: number): Work | null { const x = this.r.mem.db.prepare('SELECT * FROM works WHERE id=?').get(id); return x ? this.row(x) : null; }
  active(kind: string): Work | null { const x = this.r.mem.db.prepare('SELECT * FROM works WHERE kind=? AND finished_day IS NULL ORDER BY id DESC LIMIT 1').get(kind); return x ? this.row(x) : null; }
  private save(w: Work) { this.r.mem.db.prepare('UPDATE works SET title=?, finished_day=?, chapters=? WHERE id=?').run(w.title, w.finishedDay, JSON.stringify(w.chapters), w.id); }

  /** called after a creation is made; returns true if it became part of a long work */
  onMade(creationId: number): boolean {
    const e = this.r.engine, c = e.state.creations.find((x) => x.id === creationId);
    if (!c || !(WORK_KINDS as readonly string[]).includes(c.kind)) return false;
    const day = e.time.day; const f = factsNow(this.r);
    let w = this.active(c.kind);
    if (w && w.chapters.length && w.chapters[w.chapters.length - 1].day === day) return false;   // one chapter a day; a second piece stays a short one
    if (!w) {
      const rnd = mulberry(day * 31 + e.tick + c.id);
      const character = pick(rnd, CHARACTERS);
      const id = Number(this.r.mem.db.prepare('INSERT INTO works(kind,title,character,refrain,started_day,target) VALUES(?,?,?,?,?,?)').run(c.kind, '(untitled)', character, pick(rnd, REFRAINS), day, TARGET[c.kind] ?? 4).lastInsertRowid);
      w = this.get(id)!; w.title = titleFor(c.kind, character, f.place, rnd); this.save(w);
    }
    const n = w.chapters.length + 1;
    const own = c.text && c.text.length >= 90 && !/^An? (story|song|poem|drawing|carving) (about|that came)/i.test(c.text);
    const dream = /that came to me in a dream: (.*)$/i.exec(c.text ?? '');
    const text = own ? c.text : writeChapter(w, f, n) + (dream ? `\n(It began in a dream: ${dream[1].trim()})` : '');
    w.chapters.push({ n, day, text, creation: c.id });
    const done = n >= w.target; if (done) w.finishedDay = day;
    this.save(w);
    c.title = `${w.title}, ${LABEL[w.kind]} ${n}`; c.text = text;
    if (done) {
      this.r.moments.add({ kind: 'creation', title: `Finished: ${w.title}`, text: `After ${n} ${LABEL[w.kind]}s over ${day - w.startedDay + 1} days, my ${w.kind} “${w.title}” is finished.`, intensity: 7 });
      this.r.emit('work_done', { id: w.id, title: w.title });
    }
    return true;
  }

  /** one line for the Resident's own prompts: what it is in the middle of writing */
  inProgress(): string | null {
    const ws = WORK_KINDS.map((k) => this.active(k)).filter((x): x is Work => !!x);
    if (!ws.length) return null;
    return ws.map((w) => `I am writing a ${w.kind} called “${w.title}” (${w.chapters.length} of ${w.target} ${LABEL[w.kind]}s so far, about ${w.character}).`).join(' ');
  }
}
export const chapterWord = (k: string) => LABEL[k] ?? 'part';
