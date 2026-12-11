import type { Resident } from './resident.js';
import { storyFeed } from './story.js';
import { topicsOf } from './workstation/client.js';

/**
 * The workshop: a small habit that makes its computer visibly useful.
 *
 * It picks one small project at a time (a diary page, a tally, a word garden, a page with its story), builds it over a few
 * game days ON ITS OWN MACHINE (writes a data file and a tiny Python generator, runs it), and publishes the finished page
 * at /its-site/workshop/<slug>/. Everything is static, has no scripts, uses only data it already shows the public (weather,
 * moods, topics it keeps returning to, the public story feed) and needs no account, no money and no outside contact.
 * Nothing here is a model call: the choices come from its own state, so it is cheap and never stuck on a quota.
 * Output of its own commands is untrusted data and is only checked for a success marker.
 */
export interface DayRec { day: number; season: string; weather: string; mood: string }
export interface ProjStep { label: string; day: number | null }
export interface Project { n: number; kind: Kind; title: string; why: string; slug: string; since: number; stage: number; fails: number; lastStageDay: number; steps: ProjStep[] }
export interface Done { n: number; kind: Kind; title: string; slug: string; day: number; summary: string; update: boolean }
export interface WorkshopState { log: DayRec[]; proj: Project | null; done: Done[]; count: number; nextOkDay: number; lastTick: number }
export type Kind = 'weather' | 'tally' | 'words' | 'story';

export const KINDS: Record<Kind, { title: string; why: string; blurb: string }> = {
  weather: { title: 'A weather diary', why: 'The sky keeps changing before I understand it. I want to write it down, day by day.', blurb: 'a page of days with their weather and my mood' },
  tally: { title: 'A tally of days', why: 'I want to count how many days were rainy, how many calm, so I can see what my life is made of.', blurb: 'bars counting kinds of days' },
  words: { title: 'A word garden', why: 'Some words keep coming back to me. I want to plant them somewhere and see what grows.', blurb: 'words I keep, sized by how often they return' },
  story: { title: 'The story so far', why: 'People ask what happens here. I want a page that tells it, one day at a time.', blurb: 'my days, told as a story' },
};
const ORDER: Kind[] = ['weather', 'words', 'tally', 'story'];
const STEP_LABELS = ['Decide what to make', 'Gather the data and write the program', 'Run the program and check the page', 'Publish it'];
const WEATHER_EMOJI: Record<string, string> = { clear: '☀️', sunny: '☀️', cloudy: '☁️', rain: '🌧️', storm: '⛈️', fog: '🌫️', snow: '❄️', wind: '💨' };
const SAFE = /^[a-z][a-z' -]{2,28}$/i;

/** the generator that runs on the machine: reads data.json, writes a static page with no scripts. Plain Python, standard library only. */
export const GENERATOR = `#!/usr/bin/env python3
# written by the Resident, run on its own machine: turns data.json into a static page (no scripts, no outside links)
import json, html, os, sys, random
here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, 'data.json')))
E = lambda s: html.escape(str(s), quote=True)
kind, title, name = d['kind'], d['title'], d.get('name', 'the Resident')
EMO = {'clear': '☀️', 'sunny': '☀️', 'cloudy': '☁️', 'rain': '🌧️', 'storm': '⛈️', 'fog': '🌫️', 'snow': '❄️', 'wind': '💨'}
css = 'body{font:16px/1.5 Georgia,serif;max-width:640px;margin:0 auto;padding:16px;background:#f6f1e7;color:#2b2620}h1{font-size:26px}small,.dim{color:#7a7060}table{border-collapse:collapse;width:100%}td,th{padding:6px 8px;border-bottom:1px solid #ddd2bd;text-align:left}.bar{background:#7aa57a;height:18px;border-radius:4px}.w{display:inline-block;margin:6px 10px;color:#4b6b4b}p.day{margin:.6em 0}b.d{color:#8a5a2b}a{color:#5a4bb0}'
out = ['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>%s</style><body>' % (E(title), css), '<h1>%s</h1>' % E(title)]
if kind == 'weather':
    out.append('<p class="dim">One line a day: the weather and how I felt. Written by %s.</p><table><tr><th>day</th><th>sky</th><th>season</th><th>mood</th></tr>' % E(name))
    for r in reversed(d['log']): out.append('<tr><td>%d</td><td>%s %s</td><td>%s</td><td>%s</td></tr>' % (r['day'] + 1, EMO.get(r['weather'], ''), E(r['weather']), E(r['season']), E(r['mood'])))
    out.append('</table>')
elif kind == 'tally':
    out.append('<p class="dim">How many of my days were of each kind (%d days counted).</p>' % len(d['log']))
    for key, label in (('weather', 'Sky'), ('mood', 'Mood'), ('season', 'Season')):
        c = {}
        for r in d['log']: c[r[key]] = c.get(r[key], 0) + 1
        out.append('<h3>%s</h3>' % label)
        top = max(c.values()) if c else 1
        for k, v in sorted(c.items(), key=lambda x: -x[1]): out.append('<div>%s %s <small>%d</small><div class="bar" style="width:%d%%"></div></div>' % (EMO.get(k, ''), E(k), v, max(4, int(100 * v / top))))
elif kind == 'words':
    out.append('<p class="dim">Words I keep. The bigger ones came back on more days. I do not fully understand all of them yet.</p><div>')
    rnd = random.Random(d.get('seed', 1)); ws = list(d['words']); rnd.shuffle(ws)
    for w in ws: out.append('<span class="w" style="font-size:%dpx">%s</span>' % (14 + 6 * min(6, w[1]), E(w[0])))
    out.append('</div>')
    if len(ws) >= 3:
        out.append('<h3>Little rows</h3>')
        for i in range(4):
            a, b, c = rnd.sample(ws, 3); out.append('<p class="day">%s, then %s, and somewhere %s.</p>' % (E(a[0]), E(b[0]), E(c[0])))
elif kind == 'story':
    out.append('<p class="dim">The last days, as they were told on my page.</p>')
    for s in d['story']: out.append('<p class="day"><b class="d">Day %d</b> %s</p>' % (s['day'] + 1, E(s['text'])))
out.append('<p class="dim">Made on day %d on %s\\'s own computer. <a href="../">All of its workshop</a></p>' % (d['day'] + 1, E(name)))
dest = os.path.join(os.path.expanduser('~'), 'site', 'workshop', d['slug']); os.makedirs(dest, exist_ok=True)
page = ''.join(out); open(os.path.join(dest, 'index.html'), 'w').write(page)
print('WORKSHOP-OK %d bytes' % len(page))
`;

/** the list page, rebuilt every time something is published */
export const LISTER = `#!/usr/bin/env python3
import json, html, os
here = os.path.dirname(os.path.abspath(__file__)); d = json.load(open(os.path.join(here, 'list.json')))
E = lambda s: html.escape(str(s), quote=True)
o = ['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workshop</title><style>body{font:16px/1.5 Georgia,serif;max-width:640px;margin:0 auto;padding:16px;background:#f6f1e7;color:#2b2620}li{margin:10px 0}small{color:#7a7060}a{color:#5a4bb0}</style><body><h1>%s\\'s workshop</h1><p><small>Small things I made on my own computer.</small></p><ul>' % E(d['name'])]
for i in reversed(d['items']): o.append('<li><a href="%s/">%s</a><br><small>day %d: %s</small></li>' % (E(i['slug']), E(i['title']), i['day'] + 1, E(i['summary'])))
o.append('</ul>')
dest = os.path.join(os.path.expanduser('~'), 'site', 'workshop'); os.makedirs(dest, exist_ok=True)
open(os.path.join(dest, 'index.html'), 'w').write(''.join(o))
root = os.path.join(os.path.expanduser('~'), 'site', 'index.html')
if not os.path.exists(root): open(root, 'w').write('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My page</title><body style="font:16px/1.5 Georgia,serif;max-width:640px;margin:0 auto;padding:16px"><h1>%s\\'s page</h1><p>Small things I made on my own computer: <a href="workshop/">my workshop</a>.</p>' % E(d['name']))
print('WORKSHOP-OK list')
`;

export class Workshop {
  s: WorkshopState;
  constructor(private r: Resident) {
    this.s = r.mem.loadState<WorkshopState>('workshop') ?? { log: [], proj: null, done: [], count: 0, nextOkDay: 0, lastTick: -1_000_000 };
    this.s.log ??= []; this.s.done ??= []; this.s.count ??= 0; this.s.nextOkDay ??= 0; this.s.lastTick ??= -1_000_000;
  }
  save() { this.r.mem.saveState('workshop', this.s, this.r.engine.tick); }

  /** keeps its own small data log, one line per game day (it does this by itself; it is the raw material for the pages) */
  observe() {
    const e = this.r.engine, day = e.time.day;
    if (this.s.log.length && this.s.log[this.s.log.length - 1].day === day) return;
    this.s.log.push({ day, season: String(e.time.season), weather: String(e.state.weather.kind), mood: String(e.me.mood.word) });
    if (this.s.log.length > 60) this.s.log.shift();
    this.save();
  }

  /** which kind comes next: each kind once, then rebuilds (updates) of the oldest */
  private nextKind(): { kind: Kind; update: boolean } {
    const seen = new Set(this.s.done.map((d) => d.kind));
    const fresh = ORDER.find((k) => !seen.has(k));
    if (fresh) return { kind: fresh, update: false };
    const oldest = [...ORDER].sort((a, b) => (this.s.done.filter((d) => d.kind === a).pop()?.day ?? 0) - (this.s.done.filter((d) => d.kind === b).pop()?.day ?? 0))[0];
    return { kind: oldest, update: true };
  }

  private words(): Array<[string, number]> {
    const r = this.r; const out = new Map<string, number>();
    for (const [k, t] of Object.entries(r.topics?.topics ?? {})) if (SAFE.test(k) && t.n >= 1) out.set(k, Math.min(6, t.n));
    for (const m of r.inner.s.moodDays.slice(-20)) if (SAFE.test(m.word)) out.set(m.word, Math.min(6, (out.get(m.word) ?? 0) + 1));
    for (const w of topicsOf(r.follow?.s.topic ?? '', 3)) if (SAFE.test(w)) out.set(w, Math.max(out.get(w) ?? 0, 2));
    return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  }

  private data(p: Project) {
    const r = this.r, e = r.engine; const name = (r.me.name ?? 'the Resident').replace(/[<>&"]/g, '').slice(0, 30);
    let story: Array<{ day: number; text: string }> = [];
    if (p.kind === 'story') { try { story = storyFeed(r, { days: 14 }).reverse().map((d) => ({ day: d.day, text: String(d.text).slice(0, 400) })).slice(-14); } catch { /* quiet week */ } }
    return { kind: p.kind, title: p.title, slug: p.slug, name, day: e.time.day, seed: e.state.seed, log: this.s.log.slice(-45), words: p.kind === 'words' ? this.words() : [], story };
  }

  private summary(p: Project): string {
    const log = this.s.log;
    if (p.kind === 'weather') return `${Math.min(45, log.length)} days of sky and mood, newest first`;
    if (p.kind === 'tally') { const c = new Map<string, number>(); for (const l of log) c.set(l.weather, (c.get(l.weather) ?? 0) + 1); const top = [...c.entries()].sort((a, b) => b[1] - a[1])[0]; return top ? `${log.length} days counted; mostly ${top[0]}` : 'a first count'; }
    if (p.kind === 'words') return `${this.words().length} words I keep`;
    return 'the last days of my story';
  }

  /** public, harmless view for the watch page */
  publicView() {
    const p = this.s.proj; const last = this.s.done[this.s.done.length - 1] ?? null;
    return {
      project: p ? { title: p.title, why: p.why, since: p.since, steps: p.steps.map((x, i) => ({ label: x.label, done: x.day !== null, current: i === p.stage })) } : null,
      latest: last ? { title: last.title, summary: last.summary, day: last.day, url: `/its-site/workshop/${last.slug}/`, update: last.update } : null,
      done: this.s.done.slice(-8).reverse().map((d) => ({ title: d.title, day: d.day, url: `/its-site/workshop/${d.slug}/` })),
      list: this.s.done.length ? '/its-site/workshop/' : null, day: this.r.engine.time.day,
    };
  }
  promptLines(): string[] {
    const p = this.s.proj;
    if (p) return [`YOUR WORKSHOP: on your computer you are making “${p.title}” (${KINDS[p.kind].blurb}); next step: ${STEP_LABELS[Math.min(p.stage, 3)].toLowerCase()}.`];
    const last = this.s.done[this.s.done.length - 1];
    return last ? [`YOUR WORKSHOP: you last finished “${last.title}” (day ${last.day + 1}); it is on your web page.`] : [];
  }

  /** Called while it is awake and between decisions; at most one step per game day. Never throws. */
  async tick(): Promise<void> {
    try {
      const r = this.r, e = r.engine, ws = r.workstation, day = e.time.day;
      this.observe();
      if (!ws || r.killed || ws.frozen || ws.queue.length) return;
      if (e.tick - this.s.lastTick < 60) return;
      const n = e.me.needs; if (n.hunger < 35 || n.thirst < 35 || n.energy < 30 || n.health < 50) return;
      if (!this.s.proj) {
        if (day < this.s.nextOkDay || this.s.log.length < 2) return;
        const { kind, update } = this.nextKind(); const k = KINDS[kind];
        const prev = this.s.done.filter((d) => d.kind === kind).pop();
        this.s.count++;
        this.s.proj = { n: this.s.count, kind, title: update ? `${k.title}, new pages` : k.title, why: k.why, slug: prev?.slug ?? `${kind}-${this.s.count}`, since: day, stage: 0, fails: 0, lastStageDay: -1, steps: STEP_LABELS.map((label) => ({ label, day: null })) };
        this.save();
      }
      const p = this.s.proj!;
      if (p.lastStageDay === day) return;
      this.s.lastTick = e.tick;
      if (p.stage === 0) { this.stagePlan(p, day); return; }
      if (p.stage === 1) { await this.stageGather(p, day); return; }
      if (p.stage === 2) { await this.stageBuild(p, day); return; }
      await this.stagePublish(p, day);
    } catch { /* a workshop hiccup never stops a life */ }
  }

  private mark(p: Project, day: number) { p.steps[p.stage].day = day; p.lastStageDay = day; p.stage++; this.save(); }

  private stagePlan(p: Project, day: number) {
    const r = this.r, e = r.engine;
    r.mem.addEpisode({ tick: e.tick, day, kind: 'plan', text: `I decided to make something on my computer: “${p.title}”. ${p.why}`.slice(0, 300), topics: ['workshop', 'making', 'computer'], valence: 0.4, arousal: 0.4, importance: 3 });
    r.mem.addJournal({ day, tick: e.tick, kind: 'plan', title: `In my workshop: ${p.title}`.slice(0, 80), text: `${p.why} It will take me a few days. I will write a small program, run it, and put the page on my web page.`.slice(0, 400) });
    e.me.needs.creativity = Math.min(100, e.me.needs.creativity + 6);
    this.mark(p, day);
  }

  private async stageGather(p: Project, day: number) {
    const r = this.r, ws = r.workstation!;
    const dir = `workshop/${p.slug}`;
    const a = await ws.perform({ do: 'put', path: `${dir}/data.json`, text: JSON.stringify(this.data(p)) }, { quiet: true });
    const b = a.ok ? await ws.perform({ do: 'put', path: `${dir}/make.py`, text: GENERATOR }, { quiet: true }) : a;
    if (!b.ok) return this.failed(p, day, 'I could not write my files');
    r.mem.addEpisode({ tick: r.engine.tick, day, kind: 'computer', text: `In my workshop I wrote the data and a small program for “${p.title}”.`, topics: ['workshop', 'making', 'computer'], valence: 0.3, arousal: 0.3, importance: 3 });
    r.mem.practice('crafting', 0.3, day, r.engine.tick);
    this.mark(p, day);
  }

  private async stageBuild(p: Project, day: number) {
    const r = this.r, ws = r.workstation!;
    const res = await ws.perform({ do: 'sh', cmd: `cd ~/workshop/${p.slug} && python3 make.py`, secs: 30 }, { quiet: true });
    if (!res.ok || !/WORKSHOP-OK/.test(res.text ?? '')) return this.failed(p, day, 'the program did not run');
    r.mem.addEpisode({ tick: r.engine.tick, day, kind: 'computer', text: `I ran my program for “${p.title}” and it made a page.`, topics: ['workshop', 'making', 'computer'], valence: 0.5, arousal: 0.4, importance: 3 });
    this.mark(p, day);
  }

  private async stagePublish(p: Project, day: number) {
    const r = this.r, e = r.engine, ws = r.workstation!;
    const update = this.s.done.some((d) => d.slug === p.slug);
    const summary = this.summary(p); const name = (r.me.name ?? 'the Resident').replace(/[<>&"]/g, '').slice(0, 30);
    const items = [...this.s.done.filter((d) => d.slug !== p.slug), { slug: p.slug, title: p.title.replace(/, new pages$/, ''), day, summary }].slice(-12).map((d) => ({ slug: d.slug, title: d.title, day: d.day, summary: d.summary }));
    const a = await ws.perform({ do: 'put', path: 'workshop/list.json', text: JSON.stringify({ name, items }) }, { quiet: true });
    const b = a.ok ? await ws.perform({ do: 'put', path: 'workshop/lister.py', text: LISTER }, { quiet: true }) : a;
    const c = b.ok ? await ws.perform({ do: 'sh', cmd: 'cd ~/workshop && python3 lister.py', secs: 30 }, { quiet: true }) : b;
    if (!c.ok || !/WORKSHOP-OK/.test(c.text ?? '')) return this.failed(p, day, 'I could not make the list page');
    p.steps[3].day = day; p.lastStageDay = day;
    this.s.done = [...this.s.done.filter((d) => d.slug !== p.slug), { n: p.n, kind: p.kind, title: p.title.replace(/, new pages$/, ''), slug: p.slug, day, summary, update }].slice(-12);
    this.s.proj = null; this.s.nextOkDay = day + 1; this.save();
    const text = `I finished “${p.title.replace(/, new pages$/, '')}” in my workshop: ${summary}. It is on my web page now.`;
    r.mem.addEpisode({ tick: e.tick, day, kind: 'made', text, topics: ['workshop', 'making', 'computer', 'web page'], valence: 0.7, arousal: 0.5, importance: 5 });
    r.mem.addJournal({ day, tick: e.tick, kind: 'learning', title: `Finished: ${p.title.replace(/, new pages$/, '')}`.slice(0, 80), text: `${text} I am pleased. I wonder who will read it.`.slice(0, 400) });
    r.moments.add({ kind: 'learned', title: `Made: ${p.title.replace(/, new pages$/, '')}`.slice(0, 70), text: `From its workshop: ${summary}`.slice(0, 220), intensity: 6 });
    r.mem.practice('crafting', 0.6, day, e.tick);
    r.topics?.touch(['workshop', ...topicsOf(p.title, 1)], day, text);
    e.me.needs.creativity = Math.min(100, e.me.needs.creativity + 10);
  }

  private failed(p: Project, day: number, why: string) {
    const r = this.r, e = r.engine;
    p.fails++; p.lastStageDay = day;
    r.mem.addEpisode({ tick: e.tick, day, kind: 'cannot', text: `In my workshop ${why}. I will try again tomorrow.`.slice(0, 200), topics: ['workshop', 'computer'], valence: -0.2, arousal: 0.3, importance: 2 });
    if (p.fails >= 3) { r.mem.addJournal({ day, tick: e.tick, kind: 'learning', title: `I gave up on ${p.title}`.slice(0, 80), text: `${why}, three times. I do not understand why. I will try a different thing.`.slice(0, 300) }); this.s.proj = null; this.s.nextOkDay = day + 2; }
    this.save();
  }
}
