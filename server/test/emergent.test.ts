import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeWorld, run } from './helpers';
import { World } from '../src/sim/world';
import { economyView, eco } from '../src/sim/economy';
import { goalProgress } from '../src/sim/goals';
import { calendarEntries, calendarNow } from '../src/sim/calendar';
import { locationSpots } from '../src/world/map';
import { projectViews } from '../src/sim/projects';
import { z } from 'zod';

const NewcomerProfile = z.object({ name: z.string().min(2).max(30), traits: z.array(z.string()).min(3) });

const DAY = 288;

describe('Stage 11: money, calendar, goals, creations (6-day mock sim)', () => {
  it('shows money moving, a festival, a goal achieved and persistent creations', async () => {
    const { w } = makeWorld({ seed: 11 });
    await run(w, DAY * 7 + 2);
    const ev = w.dayLog;

    // --- money moves
    const e = economyView(w);
    expect(e.days.some((d) => d.volume > 0)).toBe(true);
    expect(e.days.reduce((s, d) => s + d.in, 0)).toBeGreaterThan(200);
    expect(e.days.reduce((s, d) => s + d.out, 0)).toBeGreaterThan(50); // rent + supplies: coins also leave the economy
    expect(new Set(e.wealth.map((x) => x.coins)).size).toBeGreaterThan(3);
    expect(e.multipliers.cafe).toBeGreaterThanOrEqual(0.8);
    expect(e.multipliers.market).toBeLessThanOrEqual(1.45);
    expect(w.chars.every((c) => c.coins >= 0)).toBe(true);
    expect(eco(w).history.length).toBeGreaterThanOrEqual(5);

    // --- calendar: open mic on Friday, market day on Saturday, the festival on Sunday
    const cal = ev.filter((x) => x.kind === 'calendar').map((x) => x.text);
    expect(cal.some((t) => /open-mic night has begun/.test(t))).toBe(true);
    expect(cal.some((t) => /Market day has begun/.test(t))).toBe(true);
    expect(cal.some((t) => /Sunday festival has begun/.test(t))).toBe(true);
    expect(cal.some((t) => /won the .+ and \d+ coins/.test(t))).toBe(true);
    expect(cal.some((t) => /villagers? came/.test(t))).toBe(true);
    expect(calendarEntries(w).slice(0, 3).map((e) => e.id)).toEqual(['open_mic', 'market_day', 'festival']);

    // --- goals achieved and replaced
    const achieved = ev.filter((x) => x.kind === 'goal' && /achieved a goal/.test(x.text));
    expect(achieved.length).toBeGreaterThanOrEqual(2);
    expect(ev.some((x) => x.kind === 'goal' && /has a new goal/.test(x.text))).toBe(true);
    for (const c of w.chars) {
      const gp = goalProgress(w, c);
      expect(gp.filter((g) => g.status === 'active').length).toBeGreaterThanOrEqual(3);
      for (const g of gp) expect(g.progress).toBeGreaterThanOrEqual(0), expect(g.progress).toBeLessThanOrEqual(1);
      // profile text lists always match the active goals (what prompts read)
      const act = gp.filter((g) => g.status === 'active').map((g) => g.text).sort();
      expect([...c.profile.goals.short, ...c.profile.goals.long].sort()).toEqual(act);
    }

    // --- creations persist in the world, inside their location, one per tile
    const made = w.state.items.filter((i) => i.kind === 'creation');
    expect(made.length).toBeGreaterThanOrEqual(2);
    expect(made.some((i) => i.creator === 'odd' && i.sub === 'invention')).toBe(true);
    const seen = new Set<string>();
    for (const it of made) {
      expect(locationSpots(w.map, it.locId).some((s) => s.x === it.x && s.y === it.y)).toBe(true);
      expect(seen.has(`${it.x},${it.y}`)).toBe(false);
      seen.add(`${it.x},${it.y}`);
    }
    expect(w.recentEvents.concat(ev).some((x) => x.kind === 'craft')).toBe(true);
    // other villagers noticed them
    expect(w.chars.flatMap((c) => w.memories.all(c.id)).some((m) => /I noticed “/.test(m.text))).toBe(true);
  }, 60_000);

  it('calendar lines point villagers to the right place while an event is on', async () => {
    const { w } = makeWorld({ seed: 3 });
    await run(w, DAY * 4 + 12 * 10); // Friday 16:00
    // find a tick when open mic is on
    for (let i = 0; i < DAY && !calendarNow(w).some((l) => /open-mic/.test(l) && /now on/.test(l)); i++) await run(w, 1);
    const lines = calendarNow(w);
    expect(lines.some((l) => /open-mic.*\(now on\) @cafe/.test(l))).toBe(true);
    expect(w.isOpenNow(w.loc('cafe')!)).toBe(true);
  }, 60_000);

  it('economy, goals and creations survive a restart (SQLite)', async () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'town-')), 't.db');
    const a = makeWorld({ seed: 5, db: f });
    await run(a.w, DAY * 3);
    const goalsBefore = JSON.stringify(a.w.state.flags.goals);
    const itemsBefore = a.w.state.items.length;
    const coinsBefore = a.w.chars.map((c) => c.coins);
    a.db!.close?.();
    const b = makeWorld({ seed: 5, db: f });
    expect(JSON.stringify(b.w.state.flags.goals)).toBe(goalsBefore);
    expect(b.w.state.items.length).toBe(itemsBefore);
    expect(b.w.chars.map((c) => c.coins)).toEqual(coinsBefore);
    expect(b.w).toBeInstanceOf(World);
  }, 60_000);

  it('newcomers arrive (capped), joint projects finish and leave things standing', async () => {
    const { w } = makeWorld({ seed: 11, env: { NEWCOMER_CHANCE_PER_DAY: '1', MAX_CHARACTERS: '8' } });
    await run(w, DAY * 16);
    // newcomers: at most two spare houses / MAX_CHARACTERS, each in a distinct free house, with a valid profile
    expect(w.chars.length).toBeGreaterThan(6);
    expect(w.chars.length).toBeLessThanOrEqual(8);
    const homes = w.chars.map((c) => c.profile.home);
    expect(new Set(homes).size).toBe(homes.length);
    const arrivals = w.state.timeline.filter((e) => e.kind === 'arrival');
    expect(arrivals.length).toBe(w.chars.length - 6);
    for (const id of (w.state.flags.arrivals as string[]) ?? []) {
      const c = w.char(id)!;
      expect(NewcomerProfile.safeParse({ name: c.profile.name, traits: c.profile.traits }).success).toBe(true);
      expect(c.profile.secret.text.length).toBeGreaterThan(5);
      expect(w.memories.all(id).length).toBeGreaterThan(5); // they live like everyone else
      expect(goalProgress(w, c).length).toBeGreaterThan(0);
    }
    // joint projects
    const done = projectViews(w).filter((p) => p.status === 'done');
    expect(done.length).toBeGreaterThanOrEqual(1);
    for (const p of done) expect(p.members).toHaveLength(2);
    expect(w.state.items.some((i) => i.kind === 'creation' && ['sign', 'mural', 'bunting', 'bench', 'book', 'invention', 'flowers'].includes(i.sub ?? ''))).toBe(true);
    // MAX_CHARACTERS=6 means nobody arrives
    const none = makeWorld({ seed: 11, env: { NEWCOMER_CHANCE_PER_DAY: '1', MAX_CHARACTERS: '6' } });
    await run(none.w, DAY * 8);
    expect(none.w.chars.length).toBe(6);
  }, 120_000);
});
