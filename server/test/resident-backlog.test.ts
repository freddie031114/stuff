import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { ResidentRunner } from '../src/resident/runner';
import { buildResidentApp } from '../src/resident/api';
import { RealWeather, wmoToKind } from '../src/resident/outside/weather';

const mk = (extra: Record<string, string> = {}) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', ...extra } as any));

describe('backlog: seasons, holidays, dreams, wrongness, life story, weather', () => {
  it('four holidays a year are noticed, remembered and announced', async () => {
    const r = mk(); const said: string[] = [];
    r.listeners.push((ev) => { if (ev.type === 'announce') said.push(ev.data.text); });
    await r.runTicks(144 * 23);
    const eps = r.mem.retrieve('holiday', 1, 20).filter((x) => x.ep.kind === 'holiday');
    expect(eps.length).toBeGreaterThanOrEqual(3);   // days 7, 14, 21
    expect(said.some((t) => /Long Light/.test(t))).toBe(true);
    expect(said.some((t) => /Harvest Home/.test(t))).toBe(true);
  });
  it('a dream can inspire what it makes the next day', async () => {
    const r = mk();
    await r.runTicks(144 * 8);
    r.orch.dream = 'a long road made of glass, and a bird that sang my name'; r.orch.dreamDay = r.engine.time.day;
    r.engine.me.needs.creativity = 10;
    const before = r.engine.state.creations.length;
    await r.runTicks(144 * 2);
    const made = r.engine.state.creations.slice(before);
    expect(made.length).toBeGreaterThan(0);
    expect(made.some((c) => /dream/i.test(c.title + c.text))).toBe(true);
  });
  it('"things I got wrong" lists revised beliefs with what changed their mind; the life story has chapters and milestones', async () => {
    const r = mk(); const app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
    await r.runTicks(144 * 9);
    const ep = r.mem.addEpisode({ tick: r.engine.tick, day: r.engine.time.day, kind: 'sick', text: 'I got ill after eating the red berries.', topics: ['berries'], valence: -0.8, arousal: 0.5, importance: 8 });
    r.mem.upsertBelief({ statement: 'red berries are safe to eat', evidence: [ep.id], delta: 0.6, day: 1, tick: 1, source: 'experience', reliability: 0.8, initial: 0.7 } as any);
    r.mem.upsertBelief({ statement: 'red berries are safe to eat', evidence: [ep.id], delta: -0.9, replacement: 'red berries can make me ill', because: 'I got ill after eating them.', day: 3, tick: 400 } as any);
    const wrong = (await app.inject({ url: '/api/wrong' })).json();
    expect(wrong.length).toBeGreaterThan(0);
    expect(JSON.stringify(wrong)).toMatch(/red berries can make me ill/);
    const story = (await app.inject({ url: '/api/story' })).json();
    expect(story.days).toBeGreaterThanOrEqual(9);
    expect(story.milestones.length).toBeGreaterThan(0);
    expect(story.best.length).toBeGreaterThan(0);
    await app.close();
  });
  it('real weather mirroring is off by default, maps codes, and a failure leaves the world\'s own weather', async () => {
    expect(wmoToKind(0)).toBe('clear'); expect(wmoToKind(63)).toBe('rain'); expect(wmoToKind(73)).toBe('snow'); expect(wmoToKind(95)).toBe('storm'); expect(wmoToKind(45)).toBe('fog');
    const r = mk();
    const ok = new RealWeather(r, -33.87, 151.21, (async () => ({ ok: true, json: async () => ({ current: { weather_code: 73 } }) })) as any);
    expect(await ok.poll()).toBe('snow');
    await r.runTicks(30);
    expect(r.engine.state.weather.kind).toBe('snow');
    const bad = new RealWeather(r, 0, 0, (async () => { throw new Error('offline'); }) as any);
    expect(await bad.poll()).toBeNull();
    expect(r.engine.forcedWeather).toBeNull();
  });
});
