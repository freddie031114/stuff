import type { TownEvent } from '@town/shared';
import type { World } from './world.js';

export interface DayDigest {
  day: number;
  weekdayName: string;
  dateLabel: string;
  names: Record<string, string>;
  weather: Array<{ time: string; text: string }>;
  endWeather: string;
  chats: Array<{ a: string; b: string; topic: string; place: string | null; time: string }>;
  quotes: Array<{ who: string; to?: string; text: string; place?: string; time: string; importance: number }>;
  trade: { orders: number; coins: number; dishes: Record<string, number>; byChar: Record<string, { spent: number; items: string[] }> };
  milestones: Array<{ kind: string; text: string; actors: string[]; time: string; importance: number }>;
  visitors: Array<{ kind: 'whisper' | 'gift' | 'event'; actors: string[]; place?: string; text: string }>;
  moods: Record<string, { word: string; emoji: string }>;
  coins: Record<string, number>;
  /** the most important events of the day, most important first */
  top: TownEvent[];
  eventCount: number;
}

export function eventsForDay(w: World, day: number): TownEvent[] {
  if (w.db) {
    const rows = w.db.db.prepare('SELECT * FROM events WHERE day=? ORDER BY id ASC').all(day) as any[];
    const out = rows.map((r) => ({ id: r.id, tick: r.tick, day: r.day, time: r.time, kind: r.kind, actors: JSON.parse(r.actors), place: r.place ?? undefined, text: r.text, importance: r.importance }) as TownEvent);
    const have = new Set(out.map((e) => e.id));
    for (const e of w.dayLog) if (e.day === day && !have.has(e.id)) out.push(e);
    return out.filter((e) => e.kind !== 'move').sort((a, b) => a.id - b.id);
  }
  return w.dayLog.filter((e) => e.day === day);
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function dayDigest(w: World, day: number): DayDigest {
  const evs = eventsForDay(w, day);
  const names: Record<string, string> = {};
  for (const c of w.chars) names[c.id] = c.profile.name;
  const weekdayName = WEEKDAYS[day % 7];
  const d: DayDigest = {
    day,
    weekdayName,
    dateLabel: `${weekdayName}, Day ${day + 1}`,
    names,
    weather: [],
    endWeather: w.state.weather.kind,
    chats: [],
    quotes: [],
    trade: { orders: 0, coins: 0, dishes: {}, byChar: {} },
    milestones: [],
    visitors: [],
    moods: Object.fromEntries(w.chars.map((c) => [c.id, { word: c.mood.word, emoji: c.mood.emoji }])),
    coins: Object.fromEntries(w.chars.map((c) => [c.id, c.coins])),
    top: [],
    eventCount: evs.length,
  };
  for (const e of evs) {
    switch (e.kind) {
      case 'world':
        if (!/Something is in the air/.test(e.text)) d.weather.push({ time: e.time, text: e.text });
        break;
      case 'conversation': {
        const m = /talked about (.+?)(?: (?:at|in|outside)\b.*)?\.$/.exec(e.text);
        if (m && e.actors.length >= 2) d.chats.push({ a: e.actors[0], b: e.actors[1], topic: m[1], place: e.place ?? null, time: e.time });
        break;
      }
      case 'say': {
        const m = /^(.+?)(?: \(to (.+?)\))?: "(.+)"$/.exec(e.text);
        if (m) d.quotes.push({ who: e.actors[0], to: e.actors[1], text: m[3], place: e.place, time: e.time, importance: e.importance });
        break;
      }
      case 'economy': {
        const m = /orders (?:an? |some )?(.+?)(?: \((\d+) coins?\))? at the/.exec(e.text);
        if (m) {
          d.trade.orders++;
          const price = Number(m[2] ?? 0);
          d.trade.coins += price;
          d.trade.dishes[m[1]] = (d.trade.dishes[m[1]] ?? 0) + 1;
          const who = e.actors[0];
          if (who) {
            const b = (d.trade.byChar[who] ??= { spent: 0, items: [] });
            b.spent += price;
            b.items.push(m[1]);
          }
        } else d.milestones.push({ kind: e.kind, text: e.text, actors: e.actors, time: e.time, importance: e.importance });
        break;
      }
      case 'visitor': {
        const kind = /whispers to/.test(e.text) ? 'whisper' : /left|finds/.test(e.text) ? 'gift' : 'event';
        // never forward visitor-typed words: replace quoted text
        d.visitors.push({ kind, actors: e.actors, place: e.place, text: e.text.replace(/“[^”]*”/g, '“…”').replace(/\(.*?note.*?\)/g, '') });
        break;
      }
      case 'gossip':
      case 'secret':
      case 'relationship':
      case 'craft':
      case 'goal':
      case 'arrival':
      case 'calendar':
      case 'story':
      case 'mood':
        d.milestones.push({ kind: e.kind, text: e.text, actors: e.actors, time: e.time, importance: e.importance });
        break;
    }
  }
  d.top = evs.filter((e) => e.kind !== 'move' && e.kind !== 'action').sort((a, b) => b.importance - a.importance || a.id - b.id).slice(0, 25);
  d.quotes.sort((a, b) => b.importance - a.importance);
  return d;
}

/** A character's own day: what they remember, who they spoke to. */
export interface CharDay {
  id: string;
  name: string;
  day: number;
  dateLabel: string;
  weather: string;
  mood: { word: string; emoji: string; valence: number };
  needs: Record<string, number>;
  moments: Array<{ text: string; importance: number; type: string; people: string[] }>;
  partners: Array<{ id: string; name: string; topic: string; place: string | null }>;
  meals: string[];
  spoke: string[];
  goals: string[];
  coins: number;
  job: string | null;
  visitorNotes: number;
  tomorrow: string[];
}

export function charDay(w: World, charId: string, day: number, digest: DayDigest): CharDay {
  const c = w.char(charId)!;
  const mpt = w.cfg.tickGameMinutes;
  const dayOfTick = (tick: number) => Math.floor((360 + tick * mpt) / 1440);
  const mems = w.memories.all(charId).filter((m) => dayOfTick(m.tick) === day && m.type !== 'summary' && m.type !== 'plan');
  const moments = mems
    .slice()
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 10)
    .map((m) => ({ text: m.text, importance: m.importance, type: m.type, people: m.people }));
  const partners = digest.chats
    .filter((ch) => ch.a === charId || ch.b === charId)
    .map((ch) => {
      const id = ch.a === charId ? ch.b : ch.a;
      return { id, name: digest.names[id] ?? id, topic: ch.topic, place: ch.place ? w.locName(ch.place) : null };
    });
  return {
    id: charId,
    name: c.profile.name,
    day,
    dateLabel: digest.dateLabel,
    weather: digest.endWeather,
    mood: c.mood,
    needs: { ...c.needs },
    moments,
    partners,
    meals: digest.trade.byChar[charId]?.items ?? [],
    spoke: digest.quotes.filter((q) => q.who === charId).slice(0, 3).map((q) => q.text),
    goals: [...c.profile.goals.short.slice(0, 1), ...c.profile.goals.long.slice(0, 1)],
    coins: c.coins,
    job: c.profile.job?.title ?? null,
    visitorNotes: digest.visitors.filter((v) => v.actors.includes(charId)).length,
    tomorrow: c.plan.slice(0, 3).map((s) => s.activity),
  };
}
