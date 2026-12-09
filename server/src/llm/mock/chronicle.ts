import type { Rng } from '../../util/rng.js';
import type { DiaryOut, NewspaperOut } from '../schemas.js';
import type { CharDay, DayDigest } from '../../sim/digest.js';

// ---------------------------------------------------------------------------- diaries

interface DiaryStyle {
  open: string[];
  close: string[];
  weather?: Partial<Record<string, string[]>>;
}

const STYLES: Record<string, DiaryStyle> = {
  mira: {
    open: ['Dear diary,', 'Dear diary, I have flour on the page again.'],
    close: ['Tomorrow: more scones, fewer worries.', 'Grandmother would have liked today. I think.', 'Kettle on, lights low. Goodnight.'],
  },
  odd: {
    open: ['Log entry, day {n}.', 'Notes, in no particular order:'],
    close: ['Must remember to eat. Writing that down so I remember.', 'The invention can wait until morning. Probably.', 'Goodnight. (Check the kettle.)'],
  },
  juniper: {
    open: ['Entry for {date}.', 'A record, for whoever reads these someday:'],
    close: ['I will not admit this aloud, but it was a good day.', 'The books were quiet. So was I. Goodnight.', 'Back to the poetry tomorrow.'],
  },
  fenn: {
    open: ['To my future biographers,', 'Memoirs of a Merchant, {date}:'],
    close: ['Tomorrow I sell something grand. Today I sold something fine.', 'Fortune favours the bold, and the well-fed.', 'A great man needs his sleep. Goodnight!'],
  },
  pip: {
    open: ['Hi diary!!', 'Dear diary!!! Guess what.'],
    close: ['Cannot wait for tomorrow!!', 'Best day! (They are all the best day.)', 'Sleepy now. Night night!'],
  },
  bea: {
    open: ["Captain's log, {date}.", 'Wind from the east, knees from the west.'],
    close: ['Fair winds tomorrow, I hope.', 'Old bones, good friends, quiet harbour. Goodnight.', 'The sea in my head is calm tonight.'],
  },
};
const GENERIC_STYLE: DiaryStyle = {
  open: ['Dear diary,', 'Journal entry, {date}.'],
  close: ['Tomorrow is another day.', 'Goodnight.'],
};

const WEATHER_LINE: Record<string, string[]> = {
  rain: ['It rained for much of the day.', 'The rain tapped at the windows all afternoon.'],
  storm: ['What a storm! The thunder rattled everything.', 'Thunder all evening. I jumped more than once.'],
  fog: ['The fog was thick and strange today.', 'Everything was wrapped in fog.'],
  cloudy: ['Grey skies, but gentle ones.', 'Clouds all day, though it stayed dry.'],
  clear: ['The sky was clear and kind.', 'Sunshine for most of the day.'],
};

const NEED_WORDS: Record<string, string> = { energy: 'tired', hunger: 'hungry', social: 'a bit lonely', fun: 'a little bored', purpose: 'restless' };

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function mockDiary(c: CharDay, rng: Rng): DiaryOut {
  const st = STYLES[c.id] ?? GENERIC_STYLE;
  const fillTpl = (t: string) => t.replace('{n}', String(c.day + 1)).replace('{date}', c.dateLabel);
  const parts: string[] = [fillTpl(rng.pick(st.open))];
  const wl = rng.pick(WEATHER_LINE[c.weather] ?? WEATHER_LINE.clear);
  parts.push(parts[0].endsWith(',') ? wl.replace(/^./, (ch) => ch.toLowerCase()) : wl);

  const body: string[] = [];
  const partners = [...new Map(c.partners.map((p) => [p.name, p])).values()];
  if (partners.length === 1) {
    const p = partners[0];
    body.push(`I spent a while talking with ${p.name} about ${p.topic}${p.place ? ` at the ${p.place}` : ''}.`);
  } else if (partners.length >= 2) {
    const p = partners[0];
    const q = partners[1];
    body.push(`I talked with ${p.name} about ${p.topic}, and later with ${q.name}${partners.length > 2 ? ` (and ${partners.length - 2} more chat${partners.length > 3 ? 's' : ''})` : ''}.`);
  } else body.push(rng.pick(['I kept mostly to myself today.', 'It was a quiet day with hardly a soul to talk to.']));
  if (c.meals.length) body.push(`I had ${withArticle(c.meals[0])} at the Cafe.`);
  const refl = c.moments.find((m) => m.type === 'reflection');
  if (refl) body.push(`Something I realised: ${refl.text.replace(/^I /, 'I ')}`);
  if (c.visitorNotes) body.push(rng.pick(['A strange voice seemed to drift past me on the wind today. I keep wondering whose it was.', 'Somebody left something kind for us in town. I like not knowing who.']));
  const whisper = c.moments.find((m) => m.type === 'whisper');
  if (whisper && !c.visitorNotes) body.push('A voice on the wind said something that stuck with me.');
  if (c.spoke.length && rng.chance(0.6)) body.push(`I think the best thing I said was: “${c.spoke[0].replace(/^"|"$/g, '')}”`);
  const top = c.moments.find((m) => m.type === 'observation' && m.importance >= 3.4);
  if (top && body.length < 4) body.push(clean(top.text.replace(/^I thought: /, '').replace(/"/g, '')).replace(/([^.!?”])$/, '$1.'));
  parts.push(...body.slice(0, 4));

  const lowNeed = Object.entries(c.needs).sort((a, b) => a[1] - b[1])[0];
  if (lowNeed && lowNeed[1] < 35) parts.push(`I'm ${NEED_WORDS[lowNeed[0]] ?? 'worn out'} tonight.`);
  else parts.push(`I feel ${c.mood.word} tonight.`);
  if (c.goals.length && rng.chance(0.5)) parts.push(`Still on my mind: ${c.goals[0].replace(/\.$/, '').toLowerCase()}.`);
  parts.push(rng.pick(st.close));
  return { text: parts.join(' ').slice(0, 1150) };
}

// ---------------------------------------------------------------------------- newspaper

interface Story {
  title: string;
  body: string;
  tag: string;
  score: number;
}

const TAGLINES = [
  "All the news that's fit to gossip",
  'Printed fresh at midnight, read by everyone by breakfast',
  'Small town, big feelings',
  'Now with 20% more rumours',
  'Sixteen hours of rumour, one page of truth',
  'If it happened, we heard about it. Twice.',
];

const first = (n: string) => n.split(' ')[0];
const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const pluralise = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const withArticle = (dish: string) => (/^(a|an|some|the)\s/i.test(dish) ? dish : `${/^[aeiou]/i.test(dish) ? 'an' : 'a'} ${dish}`);
const weatherWord = (t: string) => (/storm|thunder/i.test(t) ? 'storm' : /snow/i.test(t) ? 'snow' : /rain/i.test(t) ? 'rain' : /fog/i.test(t) ? 'fog' : /clear|sunshine/i.test(t) ? 'clear skies' : 'cloud');
const ensurePeriod = (s: string) => (/[.!?”"]$/.test(s) ? s : s + '.');

export function mockNewspaper(d: DayDigest, rng: Rng): NewspaperOut {
  const stories: Story[] = [];
  const nm = (id: string) => d.names[id] ?? id;

  // --- weather
  if (d.weather.length) {
    const last = d.weather[d.weather.length - 1];
    const kind = /storm|thunder/i.test(last.text) ? 'storm' : /snow/i.test(last.text) ? 'snow' : /rain/i.test(last.text) ? 'rain' : /fog/i.test(last.text) ? 'fog' : /clear|sunshine/i.test(last.text) ? 'clear' : 'cloudy';
    const titles: Record<string, string[]> = {
      storm: ['Thunder Rattles Tiny Town', 'Storm Sends Villagers Scurrying Indoors'],
      snow: ['Snow Settles on Tiny Town', 'First Flakes Fall, Villagers Delighted'],
      rain: ['Rain Drums on the Rooftops', 'Umbrellas Out as Rain Settles In'],
      fog: ['Fog Drifts In From the Pond', 'Mystery Mist Muffles the Town'],
      clear: ['Sunshine Spills Over Tiny Town', 'Skies Clear, Spirits Lift'],
      cloudy: ['Clouds Gather Over the Rooftops', 'A Grey Sort of Day, Say Locals'],
    };
    stories.push({
      title: rng.pick(titles[kind]),
      body: `${d.weather.map((w) => `At ${w.time.split(' ')[1]}: ${ensurePeriod(w.text)}`).slice(-3).join(' ')} ${rng.pick(['Residents took it in their stride.', 'The pond, as ever, had opinions.', 'Chimneys smoked a little harder than usual.'])}`,
      tag: 'weather',
      score: kind === 'storm' ? 8 : 4,
    });
  }

  // --- the town's chattiest pair
  if (d.chats.length) {
    const pair = new Map<string, { a: string; b: string; topics: string[]; n: number }>();
    for (const c of d.chats) {
      const k = [c.a, c.b].sort().join('|');
      const p = pair.get(k) ?? { a: c.a, b: c.b, topics: [], n: 0 };
      p.n++;
      if (!p.topics.includes(c.topic)) p.topics.push(c.topic);
      pair.set(k, p);
    }
    const top = [...pair.values()].sort((x, y) => y.n - x.n)[0];
    const quote = d.quotes.find((q) => (q.who === top.a || q.who === top.b) && q.to && (q.to === top.a || q.to === top.b));
    stories.push({
      title: top.n >= 3 ? `${first(nm(top.a))} and ${first(nm(top.b))} Can't Stop Talking` : `${first(nm(top.a))} and ${first(nm(top.b))} Share a Quiet Word`,
      body:
        `${nm(top.a)} and ${nm(top.b)} chatted ${pluralise(top.n, 'time')} today, ${top.topics.length ? `touching on ${list(top.topics.filter((t) => t.length < 40).slice(0, 2))}` : 'mostly about nothing in particular'}.` +
        (quote ? ` “${/[?!]$/.test(quote.text) ? quote.text : quote.text.replace(/[.,]+$/, ',')}” said ${first(nm(quote.who))}, according to one witness.` : '') +
        ` In all, ${pluralise(d.chats.length, 'conversation')} took place around town.`,
      tag: 'community',
      score: 3 + Math.min(4, top.n),
    });
  }

  // --- cafe
  if (d.trade.orders >= 1) {
    const dishes = Object.entries(d.trade.dishes).sort((a, b) => b[1] - a[1]);
    const diners = Object.entries(d.trade.byChar).sort((a, b) => b[1].spent - a[1].spent);
    stories.push({
      title: d.trade.orders >= 4 ? `Cafe Does Roaring Trade: ${d.trade.orders} Orders` : 'Cafe Keeps the Town Fed',
      body: `${pluralise(d.trade.orders, 'order')} crossed the Cafe counter today${d.trade.coins ? `, worth ${d.trade.coins} coins` : ''}. The favourite was ${withArticle(dishes[0]?.[0] ?? 'soup')}.${diners.length ? ` Regulars included ${list(diners.slice(0, 3).map(([id]) => nm(id)))}.` : ''} ${rng.pick(['Mira declined to comment, being busy.', 'The scones, as ever, were the real story.', 'Reports of a second helping remain unconfirmed.'])}`,
      tag: 'market',
      score: 3 + Math.min(3, d.trade.orders / 2),
    });
  }

  // --- milestones
  const kindTitle: Record<string, string[]> = {
    relationship: ['Friendship Blooms in Tiny Town', 'Bonds Deepen Around Town', 'Old Friends, New Chapters'],
    'relationship-': ['Tensions Simmer Between Neighbours', 'Trust Frays Between Neighbours', 'A Cold Wind Between Neighbours'],
    secret: ['A Secret Slips Out', 'Hush-Hush: Confidences Shared'],
    gossip: ['Rumour Mill Turns Faster Than Ever', 'Whispers Spread Across Town'],
    craft: ['Something New Takes Shape', 'Local Hands Make Something Wonderful'],
    goal: ['Local Resident Makes Progress on a Dream', 'Big Plans Afoot'],
    arrival: ['A New Face in Town', 'Newcomer Arrives'],
    calendar: ['What Is On in Tiny Town', 'Town Calendar'],
    mood: ['Spirits Run High', 'A Wave of Feeling Washes Over Town'],
    economy: ['Coins Change Hands', 'Money Matters'],
    story: ['Town Talk', 'Notes From the Notice Board'],
  };
  const market = d.milestones.filter((x) => x.kind === 'economy');
  if (market.length)
    stories.push({
      title: market.length > 2 ? 'Market Stalls See Steady Custom' : 'Shoppers Browse the Market',
      body: `${market.slice(0, 3).map((m) => ensurePeriod(m.text)).join(' ')} ${rng.pick(['Fenn, naturally, claims credit.', 'Prices remain, as ever, negotiable.', 'The pies were said to be hot.'])}`,
      tag: 'market',
      score: 2.8,
    });
  for (const m of d.milestones.filter((x) => x.kind !== 'story' && x.kind !== 'economy').sort((a, b) => b.importance - a.importance).slice(0, 4)) {
    const sour = m.kind === 'relationship' && /fallen out|rival|bitter|argu|feud|cold|dislike|spreading|betray|heard that/i.test(m.text);
    const titles = kindTitle[sour ? 'relationship-' : m.kind] ?? ['Town Talk'];
    const t = titles.find((x) => !stories.some((st) => st.title === x)) ?? titles[0];
    stories.push({ title: t, body: `${ensurePeriod(m.text.replace(/^Something is in the air: /, ''))} ${rng.pick(['More as it develops.', 'Neighbours are watching closely.', 'The Crier will keep an ear to the ground.'])}`, tag: m.kind, score: 3 + m.importance * 0.6 });
  }

  // --- visitors
  const whispers = d.visitors.filter((v) => v.kind === 'whisper');
  const gifts = d.visitors.filter((v) => v.kind === 'gift');
  if (whispers.length)
    stories.push({
      title: 'A Mysterious Voice on the Wind',
      body: `${list([...new Set(whispers.flatMap((v) => v.actors).map(nm))].slice(0, 3)) || 'Several residents'} reported hearing a gentle voice on the wind today. Nobody could say whose. ${rng.pick(['Theories range from ghosts to very polite pigeons.', 'The voice was said to be kind. The Crier is inclined to believe it.', 'Odd has begun taking notes.'])}`,
      tag: 'mystery',
      score: 5.5,
    });
  if (gifts.length)
    stories.push({
      title: gifts.some((g) => /finds/.test(g.text)) ? 'Anonymous Gift Found, Delighting Finder' : 'Gifts Appear Around Town',
      body: `${gifts.slice(0, 3).map((g) => ensurePeriod(g.text)).join(' ')} Whoever is behind it, the Crier says thank you.`,
      tag: 'mystery',
      score: 5,
    });

  // --- mood
  const moody = Object.entries(d.moods).filter(([, m]) => ['exhausted', 'hangry', 'elated', 'upset', 'lonely'].includes(m.word));
  if (moody.length) {
    const [id, m] = rng.pick(moody);
    const lines: Record<string, string> = {
      exhausted: `${nm(id)} was seen yawning into their tea. "I'll sleep when I'm dead," they reportedly said, then sat down.`,
      hangry: `${nm(id)} was reported to be, in the words of a bystander, "extremely hangry." The Cafe has been warned.`,
      elated: `${nm(id)} has been floating around town with a huge smile. Nobody knows why, and nobody is complaining.`,
      upset: `${nm(id)} was in a thoroughly bad mood by evening. Neighbours are giving them a wide berth.`,
      lonely: `${nm(id)} looked a little lonely at the end of the day. A friendly knock on the door might be welcome.`,
    };
    stories.push({ title: `${first(nm(id))} ${m.word === 'elated' ? 'Walking on Air' : m.word === 'exhausted' ? 'Running on Fumes' : m.word === 'lonely' ? 'Could Use a Friend' : m.word === 'hangry' ? 'Is Not to Be Trifled With' : 'Has a Day'} ${m.emoji}`, body: lines[m.word], tag: 'people', score: 3.2 });
  }

  // --- overheard
  const q = d.quotes.find((x) => x.text.length > 18 && x.text.length < 110);
  if (q) stories.push({ title: 'Overheard in Town', body: `“${q.text}” — ${nm(q.who)}${q.to ? `, to ${first(nm(q.to))}` : ''}${q.place ? `, at the ${q.place.replace(/_/g, ' ')}` : ''}.`, tag: 'overheard', score: 2.5 });

  // --- fillers so there are always at least three stories
  const fillers: Story[] = [
    { title: 'Town Declared "Pleasantly Quiet"', body: `Despite ${pluralise(d.eventCount, 'recorded happening')} today, nothing earth-shattering occurred. The Crier considers this a win.`, tag: 'news', score: 1 },
    { title: 'Notice Board', body: 'Cafe doors open at 07:00 sharp. Library hours posted by the door. The workshop welcomes visitors, and asks them not to touch the large gear.', tag: 'notices', score: 1 },
    { title: 'Reminder: Say Hello to a Neighbour', body: 'Studies by this newspaper (informal, and mostly over soup) show that conversation improves moods by at least a bit.', tag: 'community', score: 0.8 },
  ];
  for (const f of fillers) if (stories.length < 4) stories.push(f);

  stories.sort((a, b) => b.score - a.score);
  // keep tag variety: at most two per tag
  const picked: Story[] = [];
  const perTag = new Map<string, number>();
  for (const s of stories) {
    if ((perTag.get(s.tag) ?? 0) >= 2) continue;
    picked.push(s);
    perTag.set(s.tag, (perTag.get(s.tag) ?? 0) + 1);
    if (picked.length === 5) break;
  }
  while (picked.length < 3) picked.push(fillers[picked.length % fillers.length]);
  const headline = picked[0].title;
  const weatherNote = d.weather.length ? d.weather.map((w) => `${weatherWord(w.text)} at ${w.time.split(' ')[1]}`).join(', then ').replace(/^./, (c) => c.toUpperCase()) + '.' : `A ${d.endWeather === 'clear' ? 'fair' : d.endWeather} day, by all accounts.`;
  return {
    headline,
    tagline: TAGLINES[d.day % TAGLINES.length],
    stories: picked.map(({ title, body, tag }) => ({ title, body: body.slice(0, 680), tag })),
    weatherNote: weatherNote.slice(0, 150),
  };
}
