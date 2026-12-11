import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';
import { PLACES, catsFor, isMeta, thingFrom, postcard, offTopicHeadline, syntheticHost, pickPlace, type Cat } from '../src/resident/places';
import { cleanHeadline } from '../src/resident/follow';
import { Rng } from '../src/util/rng';

const LONG = 'Slow water carves stone over many thousands of years and the river keeps its own counsel. '.repeat(30);
function setup() {
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
  const opened: string[] = [];
  const mk = (url: string, host: string) => ({
    url, title: `A tiny river that runs uphill, seen from ${host}`, text: LONG, page: 1, pages: 1, forms: 0,
    links: [
      { n: 1, text: 'Weather: Revision history - Wikipedia', href: 'https://en.wikipedia.org/w/index.php?title=Weather&action=history' },
      { n: 2, text: 'Log in to continue', href: 'https://auth.wikimedia.org/login' },
      { n: 3, text: 'Donate to the foundation', href: 'https://donate.wikimedia.org/' },
      { n: 4, text: 'Talk about this article', href: 'https://en.wikipedia.org/wiki/Talk:Weather' },
      { n: 5, text: `A tiny river that runs uphill, reported on ${host}`, href: `https://${host}/articles/river-${opened.length}` },
    ],
  });
  const gw: WsGateway = {
    act: async (a: any) => {
      opened.push(`${a.do}:${a.url ?? a.name ?? a.title ?? a.query ?? ''}`);
      const url = a.do === 'feed' ? a.url : a.do === 'open' ? a.url : `https://example.org/${a.do}`;
      const host = new URL(url).hostname.replace(/^www\./, '');
      return { ok: true, view: mk(url, host) };
    },
    site: async () => null, state: async () => ({ mode: 'fetch', stopped: false, url: '', title: '', actionsToday: 0, busy: false, lastActionAt: 0, log: [], files: [], preflight: [] } as any), screen: async () => null, setStopped: async () => true,
  };
  const gate = new ApprovalGate(r.mem); const tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
  r.workstation = new Workstation(r, gate, tools, gw);
  return { r, opened };
}
const fed = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; };
async function untilHour(r: Resident, hour: number) { for (let i = 0; i < 600 && r.engine.time.hour !== hour; i++) { fed(r); await r.runTicks(1); } }
async function oneOuting(r: Resident, hour = 9) {
  const before = r.sitelife.s.done.length; await untilHour(r, hour);
  for (let i = 0; i < 80; i++) { fed(r); await r.runTicks(1); if (!r.sitelife.s.outing && r.sitelife.s.done.length > before) break; }
}

describe('what is a place', () => {
  it('revision histories, talk pages, logins, auth hosts and donation pages are not places', () => {
    for (const u of ['https://en.wikipedia.org/w/index.php?title=Weather&action=history', 'https://en.wikipedia.org/wiki/Special:Search?search=x', 'https://en.wikipedia.org/wiki/Talk:Weather', 'https://auth.wikimedia.org/login', 'https://foundation.wikimedia.org/wiki/Home', 'https://wikimediafoundation.org/', 'https://donate.wikimedia.org/', 'https://en.wikipedia.org/wiki/Help:Contents', 'https://example.com/login']) expect(isMeta(u), u).toBe(true);
    expect(isMeta('https://en.wikipedia.org/wiki/Weather', 'Weather: Revision history - Wikipedia')).toBe(true);
    for (const u of ['https://en.wikipedia.org/wiki/Weather', 'https://hackaday.com/2026/12/01/a-tiny-kiln/', 'https://www.nasa.gov/image-article/x/']) expect(isMeta(u), u).toBe(false);
  });
  it('the catalogue has at least two non-Wikipedia windows for every kind of interest, on different hosts', () => {
    for (const cat of ['sky', 'water', 'stone', 'story', 'machine', 'life', 'odd'] as Cat[]) {
      const hosts = new Set(PLACES.filter((p) => p.cat === cat).map((p) => p.host)); expect(hosts.size, cat).toBeGreaterThanOrEqual(2);
      for (const h of hosts) expect(h).not.toMatch(/wiki/);
    }
    expect(catsFor('weather')).toContain('sky'); expect(catsFor('water')).toContain('water'); expect(catsFor('stories')).toContain('story'); expect(catsFor('fire')).toContain('machine'); expect(catsFor('glorp')).toEqual(['odd']);
  });
  it('windows count under their own host, never under a made-up one', () => {
    expect(syntheticHost('feed: www.hackaday.com')).toBe('hackaday.com'); expect(syntheticHost('quake: today')).toBe('earthquake.usgs.gov'); expect(syntheticHost('search: owls')).toBe('');
  });
});

describe('headlines worth reading', () => {
  it('drops sport, politics, celebrity and shopping, and keeps science and curiosities', () => {
    for (const t of ['Feels The Family Atmosphere At Notre Dame', 'Atmosphere at the stadium as the team wins the league', 'Senator says new vote on spending', 'Taylor Swift album breaks records', 'Black Friday deals on air fryers']) expect(offTopicHeadline(t), t).toBe(true);
    for (const t of ['Scientists map how the upper atmosphere warms during storms', 'A tiny moss that survives in space', 'Why deep lakes keep their own weather']) expect(offTopicHeadline(t), t).toBe(false);
    expect(cleanHeadline('Feels The Family Atmosphere At Notre Dame - Sports Desk', 'atmosphere')).toBeNull();
    expect(cleanHeadline('Researchers map how the atmosphere of Jupiter moves - Science Desk', 'atmosphere')).not.toBeNull();
  });
});

describe('postcards', () => {
  const TITLES = ['Hubble Spots a Spiral Galaxy Behind the Veil - NASA', 'M 4.8 - 40 km SW of Tonga', 'Why the moon looks bigger at the horizon', 'A kiln built from a single biscuit tin', 'The oldest map of the sea floor', 'Weather: Revision history - Wikipedia'];
  it('is one line in its own words about one thing; no pasted title; no sentence glued from a headline', () => {
    const made = new Set<string>();
    for (const t of TITLES) for (const cat of ['sky', 'water', 'stone', 'story', 'machine', 'life', 'odd'] as Cat[]) {
      const c = postcard(cat, [t], new Rng(1 + made.size)); if (!c) continue; made.add(c);
      const words = t.replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean);
      for (let i = 0; i + 4 <= words.length; i++) expect(c.toLowerCase(), `${c} / ${t}`).not.toContain(words.slice(i, i + 4).join(' ').toLowerCase());
      expect(c).not.toMatch(/Revision history|Wikipedia|NASA|\bAI\b|simulation|server|owner|model/);
      expect(c.length).toBeLessThan(260);
    }
    expect(made.size).toBeGreaterThan(20);
    expect(thingFrom('Hubble Spots a Spiral Galaxy Behind the Veil - NASA')).toBeTruthy();
    expect(postcard('sky', ['Where the International Space Station is'], new Rng(2), [], ['the space station'])).toMatch(/the space station/);
    expect(thingFrom('Is it ok?')).toBeNull();
    expect(String(thingFrom('The AI Avalanche Continues to Sweep Over Math'))).not.toMatch(/\bai\b|model|server|simulation/i);
    expect(String(thingFrom('Large Language Model Simulation Server Update'))).not.toMatch(/model|simulation|server/i);
  });
  it('does not repeat a recent card', () => {
    const rng = new Rng(3), recent: string[] = [];
    for (let i = 0; i < 6; i++) { const c = postcard('sky', ['A bright comet over the northern sea'], rng, recent); if (!c) break; expect(recent).not.toContain(c); recent.push(c); }
    expect(recent.length).toBeGreaterThan(2);
  });
});

describe('outings use the wider internet', () => {
  it('two different interests lead to two different non-Wikipedia hosts, and a meta page is never opened or counted', async () => {
    const hostsFor = async (interest: string) => {
      const { r, opened } = setup();
      r.interests.s.list.length = 0; r.interests.s.list.push({ id: 1, name: interest, blurb: 'x', origin: 'x', strength: 90, depth: 1, bornDay: 0, lastDay: 0, status: 'active' });
      for (let k = 0; k < 4; k++) await oneOuting(r, 9 + (k % 2));
      return { r, opened };
    };
    const a = await hostsFor('weather'), b = await hostsFor('machines');
    for (const x of [a, b]) {
      expect(x.opened.some((o) => /action=history|auth\.wikimedia|donate|Talk:|login/.test(o))).toBe(false);
      for (const h of x.r.sitelife.hostList()) expect(isMeta(`https://${h}/`), h).toBe(false);
      expect(x.r.sitelife.s.done.length).toBeGreaterThan(0);
      for (const d of x.r.sitelife.s.done) { expect(d.postcard, d.summary).toBeTruthy(); expect(d.summary).not.toMatch(/Revision history/); }
    }
    const nonWiki = (r: Resident) => new Set(r.sitelife.hostList().filter((h) => !/wiki/.test(h)));
    expect(nonWiki(a.r).size).toBeGreaterThanOrEqual(2); expect(nonWiki(b.r).size).toBeGreaterThanOrEqual(2);
    expect([...nonWiki(a.r)].join()).not.toBe([...nonWiki(b.r)].join());
    // the postcards reach the story feed and the thoughts
    expect(a.r.sitelife.s.cards!.length).toBeGreaterThan(0);
  });
  it('one trip a day while awake: when the usual slots are missed, a catch-up trip still happens', async () => {
    const { r } = setup();
    // be too hungry for the usual morning and noon slots, fine in the afternoon
    for (let day = 0; day < 3; day++) {
      const startDay = r.engine.time.day;
      for (let i = 0; i < 1500 && r.engine.time.day === startDay; i++) {
        const n = r.engine.me.needs; n.thirst = 90; n.energy = 90; n.health = 90; n.hunger = r.engine.time.hour < 14 ? 30 : 60;
        await r.runTicks(1);
      }
      expect(r.sitelife.s.done.some((d) => d.day === startDay), `day ${startDay}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------- wider world (message 20 item 2)
describe('urges and the raft project', () => {
  const mkResident = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
  const well = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; n.warmth = 90; };
  it('over 200 ticks of a healthy, awake life at least three urge actions fire', async () => {
    const r = mkResident(); r.engine.state.flags.urges = { day: -1, today: 0, invented: 0, lastTick: -1000 };
    await r.runTicks(60);
    let fired0 = (r.engine.state.flags as any).urges?.fired ?? 0, ticks = 0, days = new Set<number>();
    for (let i = 0; i < 200; i++) { well(r); if (r.engine.me.status === 'sleeping') r.engine.me.status = 'idle' as any; await r.runTicks(1); ticks++; days.add(r.engine.time.day); }
    const fired = ((r.engine.state.flags as any).urges?.fired ?? 0) - fired0;
    expect(fired, JSON.stringify(r.urges.report())).toBeGreaterThanOrEqual(3);
    expect(r.urges.report().rejectedToday).toBeTruthy();
  });
  it('a run-down Resident still does the quiet things (a mark, a name, a buried note), and says why when it does not', () => {
    const r = mkResident(); r.engine.me.needs.health = 33; r.engine.me.needs.energy = 80;
    const rng = new Rng(5); const seen = new Set<string>();
    for (let i = 0; i < 40; i++) { const v = r.urges.pickVerb(new Rng(i + 1), ['carve', 'name', 'capsule', 'specimen', 'tame']); if (v) seen.add(v); }
    expect(seen.size).toBeGreaterThan(0); expect([...seen].every((v) => ['carve', 'name', 'capsule', 'specimen', 'tame'].includes(v))).toBe(true); void rng;
    r.engine.me.needs.health = 10; r.urges.tick(); expect(r.urges.report().last).toBe('too run down');
  });
  it('the raft wish becomes a project that takes days: gather, build on a later day, cross, and an island appears', async () => {
    const r = mkResident(); const e = r.engine, v = r.voyage;
    await r.runTicks(5); well(r);
    expect(v.errand()).toBeNull();
    v.s.stage = 'gather'; v.s.startDay = e.time.day; const startDay = e.time.day;
    expect(v.errand()).toBe('gather'); expect(v.promptLines().join(' ')).toMatch(/raft/);
    let builtOn = -1, doneOn = -1;
    for (let i = 0; i < 900 && (v.s.stage as string) !== 'done'; i++) {
      well(r); if (e.me.status === 'sleeping') e.me.status = 'idle' as any;
      if (!r.verbs.s.raft) { e.me.inventory.log = 4; e.me.inventory.cordage = 2; }
      await r.runTicks(1);
      if ((v.s.stage as string) === 'sail' && builtOn < 0) builtOn = e.time.day; if ((v.s.stage as string) === 'done') doneOn = e.time.day;
    }
    expect(r.verbs.s.raft).toBe(true);
    expect(builtOn, 'the raft was never built on the same day the project started').toBeGreaterThan(startDay);
    expect(v.s.stage as string, JSON.stringify(v.view())).toBe('done');
    expect(doneOn).toBeGreaterThan(builtOn);
    const island = r.verbs.s.regions.find((g) => g.biome === 'small island')!;
    expect(island).toBeTruthy(); expect(island.named).toBe(true); expect(v.view().island).toBe(island.name);
    expect(r.mem.journal({ kind: 'note', limit: 200 }).some((j: any) => /^Crossed the water to/.test(j.title))).toBe(true);
    expect(r.inventions.s.wishes.filter((w) => /raft|boat/.test(w.text)).every((w) => w.status === 'done')).toBe(true);
  });
  it('a healthy mock life gathers the raft materials in one trip and finishes the whole voyage within 30 game days', async () => {
    const r = mkResident(); const e = r.engine, v = r.voyage; await r.runTicks(5); well(r);
    e.me.inventory.stone_axe = 1;
    v.s.stage = 'gather'; v.s.startDay = e.time.day; const start = e.time.day; const stages: Record<number, string> = {};
    for (let i = 0; i < 144 * 30 && (v.s.stage as string) !== 'done'; i++) { well(r); if (e.me.status === 'sleeping' && e.time.hour >= 7) e.me.status = 'idle' as any; await r.runTicks(1); stages[e.time.day] = v.s.stage; }
    expect(v.s.stage as string, JSON.stringify(stages)).toBe('done'); expect(e.time.day - start).toBeLessThanOrEqual(30);
    expect(r.mem.journal({ kind: 'note', limit: 300 }).some((j: any) => j.title === 'A trip for the raft')).toBe(true);
  });
  it('without materials the raft is not built, and the instinct engine goes for them as an errand', async () => {
    const r = mkResident(); await r.runTicks(5); well(r);
    r.voyage.s.stage = 'gather'; r.voyage.s.startDay = r.engine.time.day - 1;
    r.engine.me.inventory.log = 4; r.voyage.s.tripDay = r.engine.time.day; // no cordage, and today's trip is already made
    for (let i = 0; i < 60; i++) { well(r); await r.runTicks(1); }
    expect(r.verbs.s.raft).toBe(false);
    expect(r.verbs.do('boat').ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------- goals (message 20 item 3)
describe('goals need real evidence over a day', () => {
  const mkResident = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
  it('a goal is never chosen and reached in the same day, even when the measure already says done', () => {
    const r = mkResident(); const day = r.engine.time.day;
    const g = r.inner.addGoal('go deeper into weather', 'it crept up on me', 'explore', day)!;
    g.progress = 1; r.inner.finish(g, 'achieved', day);
    expect(g.status).toBe('active'); expect(g.progress).toBeLessThanOrEqual(0.95);
    // a later day with no work behind it is still not enough
    r.inner.finish(g, 'achieved', day + 1); expect(g.status).toBe('active');
    // real, related work on a later day makes it count
    r.mem.addEpisode({ tick: r.engine.tick + 1, day: day + 1, kind: 'learned', text: 'Out at the window I read about weather far away.', topics: ['weather'], valence: 0.5 });
    r.mem.addEpisode({ tick: r.engine.tick + 2, day: day + 1, kind: 'venture', text: 'I stood out in the weather on purpose.', topics: ['weather'], valence: 0.5 });
    r.inner.finish(g, 'achieved', day + 1); expect(g.status).toBe('achieved');
  });
  it('a goal bar tells the truth: it waits low without work, says something true and varied, names the next step, and the step shows in the Today strip', async () => {
    const r = mkResident(); const day = r.engine.time.day;
    const g = r.inner.addGoal('go deeper into weather and stones', 'it crept up on me', 'learn', day)!; g.progress = 1;
    expect(r.inner.shown(g)).toBeLessThanOrEqual(0.1);
    const st0 = r.inner.status(g); expect(st0.line).toMatch(/not done a single thing/); expect(st0.step.text).toMatch(/weather and stones/);
    const { todayView } = await import('../src/resident/today');
    expect(todayView(r).items.some((i: any) => i.kind === 'project' && /Next: /.test(i.text) && /weather and stones/.test(i.text))).toBe(true);
    r.mem.addEpisode({ tick: r.engine.tick + 1, day, kind: 'learned', text: 'Read about weather far away.', topics: ['weather'], valence: 0.5 });
    expect(r.inner.shown(g)).toBeLessThanOrEqual(0.4); expect(r.inner.status(g).line).not.toBe(st0.line);
    r.mem.addEpisode({ tick: r.engine.tick + 2, day: day + 1, kind: 'learned', text: 'Looked at stones near the creek, weather was cold.', topics: ['stones'], valence: 0.5 });
    r.engine.time.day = day + 1 as any;
    expect(r.inner.status(g).line).toMatch(/finished|getting somewhere/);
    expect(r.inner.shown(g)).toBeGreaterThan(0.4);
  });
  it('over a lived stretch no goal is chosen and reached on the same game day, and no episode is titled "Goal reached"', async () => {
    const r = mkResident();
    for (let i = 0; i < 144 * 9; i++) { const n = r.engine.me.needs; n.hunger = Math.max(n.hunger, 60); n.thirst = Math.max(n.thirst, 60); await r.runTicks(1); }
    for (const g of r.inner.s.goals) if (g.status === 'achieved') expect(g.endedDay!, `${g.text} born ${g.born}`).toBeGreaterThan(g.born);
    for (const ep of r.episodes.s.list) { expect(ep.title).not.toMatch(/goal reached/i); expect(ep.title).not.toMatch(/^Day \d+: A new goal$/i); }
    expect(r.episodes.s.list.length).toBeGreaterThan(3);
  });
  it('the weekly review joins goals reached into one sentence', async () => {
    const { mockWeekly } = await import('../src/resident/mind');
    const r = mkResident();
    for (const t of ['go deeper into weather', 'make a kite', 'learn the stones']) r.mem.addEpisode({ tick: 5, day: 2, kind: 'goal', text: `I reached a goal I set myself: ${t}`, valence: 0.8, importance: 8 });
    const w = mockWeekly(0, 6, r.mem);
    expect(w.summary).toMatch(/I finished three goals: go deeper into weather, make a kite and learn the stones\./);
    expect((w.summary.match(/I reached a goal I set myself/g) ?? []).length).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------- thoughts and sleep (message 20 item 5)
import { CHORE_LINE } from '../src/resident/colour';
import { decide } from '../src/resident/policy';
describe('chores do not crowd the screen, and it sleeps before it collapses', () => {
  it('in any 12 consecutive thoughts at most 2 are chore lines, over a lived stretch; no collapse from exhaustion', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
    const seen: string[] = []; let last = '';
    for (let i = 0; i < 144 * 7; i++) {
      const n = r.engine.me.needs; n.hunger = Math.max(n.hunger, 55); n.thirst = Math.max(n.thirst, 55);
      await r.runTicks(1);
      const t = r.orch.thoughts[r.orch.thoughts.length - 1]; if (t && t !== last) { seen.push(t); last = t; }
    }
    expect(seen.length).toBeGreaterThan(40);
    let worst = 0, at = 0; for (let i = 0; i + 12 <= seen.length; i++) { const c = seen.slice(i, i + 12).filter((t) => CHORE_LINE.test(t)).length; if (c > worst) { worst = c; at = i; } }
    expect(worst, seen.slice(at, at + 12).join(' | ')).toBeLessThanOrEqual(2);
    expect((r.engine.state.stats as any).collapses ?? 0).toBe(0);
  });
  it('worn out in daylight (energy 26, health 49) it chooses to sleep, not another chore', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
    const n = r.engine.me.needs; n.energy = 26; n.health = 49; n.hunger = 80; n.thirst = 80; n.warmth = 80;
    const d = decide(r.engine, {} as any); expect(['sleep', 'rest']).toContain(d.action.type);
    n.energy = 40; n.health = 50; const d2 = decide(r.engine, {} as any); expect(['sleep', 'rest']).toContain(d2.action.type);
  });
});

describe('postcard nouns', () => {
  const T = ['128,000-year-old ice in Tibet could rewrite climate history | ScienceDaily','Scientists say deep lakes stay warm in winter','Why the moon looks bigger at the horizon','New fossil shows how birds learned to fly','Rain falls on Mars for first time','Tiny frogs sing in the rain','Study finds bees can count to four','Bats navigate by memory of maps','A glowing mushroom found in a cave in Brazil','How to build a windmill from a bicycle wheel','Octopus escapes from tank again','Researchers measure the speed of a glacier','Ancient bridge uncovered by drought','Volcano erupts under the sea','The strange sound of the Arctic ice','Moss can survive in space for months','Stars appear to dance in the northern sky','Giant squid filmed in the deep sea','Beavers return to the river','Wind farms spin quietly off the coast','Tides shift as the moon moves away','Scientists rethink how rivers form','Lightning strikes twice in the same tower','Seeds sleep for a thousand years','An old lighthouse keeps its light','Honeybees dance to share directions','Comet will pass Earth next week','Lakes freeze faster than predicted','Scientists find water beneath the ice','Fog rolls in over the harbour'];
  const BAD = /\b(stay|rewrite|count|measure|share|freeze|learned|falls|sing|navigate|escapes|erupts|shift|form|strikes|sleep|appear|spin|return|months|thousand|next|again)\b/;
  it('a postcard thing is never a lone verb or a bare adjective, and a title with no real noun gives no postcard', () => {
    let got = 0;
    for (const t of T) { const th = thingFrom(t); if (th) { got++; expect(th, t).not.toMatch(BAD); expect(th.split(' ').length).toBeLessThanOrEqual(3); } }
    expect(got).toBeGreaterThan(24);
    for (const t of ['Why it matters', 'Stay rewrite climate', 'Is it ok?', 'Keep going and rethink everything']) { expect(thingFrom(t), t).toBeNull(); expect(postcard('sky', [t], new Rng(1))).toBeNull(); }
    for (const t of T) for (const cat of ['sky', 'machine', 'life'] as Cat[]) { const c = postcard(cat, [t], new Rng(3)); if (c) expect(c, t).not.toMatch(/\b(a|an) (some|[a-z]*[^uis\s]s)\b(?= )|\bhad stay\b|rewrite climate/); }
  });
});

describe('the computer shows a readable excerpt (message 21)', () => {
  it('navigation text never leads the shown excerpt, and a pure menu gives nothing readable', async () => {
    const { readableExcerpt } = await import('../src/resident/workstation/client');
    const dump = 'Jump to content Main menu Main menu move to sidebar hide Navigation Main page Contents Current events Random article About Wikipedia Contact us Donate Contribute Help Learn to edit Search Search Create account Log in Personal tools Create account Log in Toggle the table of contents Ryan Gosling 52 languages Article Talk Read Edit View history Tools. Ryan Thomas Gosling is a Canadian actor who began his career as a child, and his work has been praised by critics around the world. He was born in London, Ontario, and raised in a small town nearby with his sister. His first big role was on a television programme about young performers.';
    const ex = readableExcerpt(dump);
    expect(ex).toMatch(/^Ryan Thomas Gosling is a Canadian actor/); expect(ex).not.toMatch(/Jump to content|Main menu|Log in|Donate|Create account|Toggle/);
    expect(ex.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(4);
    expect(readableExcerpt('Jump to content Main menu Search Donate Create account Log in Toggle the table of contents Home About Contact')).toBe('');
  });
});
