import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { loadResidentConfig } from '../src/resident/config';
import { writeChapter } from '../src/resident/works';

const mk = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '5' } as any));
const makeOne = (r: Resident, kind: string, text = `A ${kind} about the meadow on a clear spring day.`) => {
  const id = r.engine.state.nextId++;
  r.engine.state.creations.push({ id, kind, title: `A ${kind}`, text, day: r.engine.time.day, skill: 'creating', quality: 40 });
  return { id, took: r.works.onMade(id) };
};

describe('long works', () => {
  it('grows one chapter a day, keeps one character, and finishes with a highlight', async () => {
    const r = mk(); await r.runTicks(144 * 2);
    const first = makeOne(r, 'story'); expect(first.took).toBe(true);
    const again = makeOne(r, 'story'); expect(again.took).toBe(false);          // same day: stays a short piece
    for (let d = 0; d < 14 && !r.works.list().find((x) => x.kind === 'story' && x.finishedDay !== null); d++) { await r.runTicks(144); makeOne(r, 'story'); }
    const ws = r.works.list();
    const w = ws.find((x) => x.kind === 'story')!;
    expect(w.chapters.length).toBe(5);
    expect(w.finishedDay).not.toBeNull();
    expect(new Set(w.chapters.map((c) => c.day)).size).toBe(5);                   // five different days
    expect(w.chapters[0].text.toLowerCase()).toContain(w.character.replace(/^an? /, '').toLowerCase().slice(0, 4));
    expect(r.moments.list({ minIntensity: 7, limit: 50 }).some((m) => m.title.startsWith('Finished:'))).toBe(true);
    // the gallery piece carries the chapter, not the stub
    const c = r.engine.state.creations.find((x) => x.id === w.chapters[1].creation)!;
    expect(c.text).toBe(w.chapters[1].text); expect(c.title).toContain(w.title);
    expect(r.works.inProgress() ?? '').not.toContain(w.title);                 // finished: no longer in progress
  });
  it('ignores drawings and carvings, uses the model\'s own words when it wrote some', async () => {
    const r = mk(); await r.runTicks(144);
    expect(makeOne(r, 'drawing').took).toBe(false);
    const own = 'The river had been rehearsing its one long sentence all winter, and today at last it said the word "spring" out loud to nobody.';
    expect(makeOne(r, 'poem', own).took).toBe(true);
    expect(r.works.list()[0].chapters[0].text).toBe(own);
  });
  it('writes songs with the refrain and poems in short stanzas, never claiming to be human', () => {
    const base = { id: 3, character: 'a fox who is afraid of rain', refrain: 'and I am here, and that is fine', chapters: [] as any[], target: 4 };
    const f = { place: 'meadow', weather: 'rain', season: 'autumn', part: 'evening', item: 'basket', mood: 'calm', hungry: false, cold: false };
    const song = writeChapter({ ...base, kind: 'song' }, f, 1);
    expect(song.split('\n').length).toBe(4); expect(song.toLowerCase()).toContain('and i am here');
    const poem = writeChapter({ ...base, kind: 'poem', target: 3 }, f, 3);
    expect(poem.split('\n').length).toBe(3);
    expect(`${song}${poem}`).not.toMatch(/\bhuman\b/i);
  });
  it('is public through the API and as a shareable page', async () => {
    const r = mk(); await r.runTicks(144); makeOne(r, 'song');
    const app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
    const list = JSON.parse((await app.inject({ url: '/api/works' })).body);
    expect(list[0].chapters.length).toBe(1);
    const page = await app.inject({ url: `/work/${list[0].id}` });
    expect(page.statusCode).toBe(200); expect(page.body).toContain('og:title'); expect(page.body).toMatch(/is an AI/);
    expect((await app.inject({ url: '/work/99999' })).statusCode).toBe(404);
    await app.close();
  });
});
