import { Rng } from '../util/rng.js';
import { thingNP } from './text.js';
import { nounPhrase, withArticle } from './phrases.js';

/**
 * Where it can wander on the internet, by what it is into. The internet is a set of "windows" onto far-off places; each window here is
 * a read-only public feed or data service (reading is Tier 0, GET only, through the same egress policy as every page). Nothing here logs
 * in, submits or posts. Also: what is NOT a place (edit histories, talk pages, login and donation pages), what headlines are not worth
 * reading (sport, politics, celebrity, shopping), and how a visit becomes a one-line postcard in its own words.
 */
export type Cat = 'sky' | 'water' | 'stone' | 'story' | 'machine' | 'life' | 'odd';

export interface Place {
  id: string; cat: Cat; host: string;
  /** what it asks the window for: an RSS/Atom feed, or one of the read-only data tools */
  kind: 'feed' | 'api'; url?: string; name?: string; arg?: string;
  /** a short in-world description of the window (never names a tool) */
  look: string;
}

const FAR = ['Reykjavik', 'Nairobi', 'Hobart', 'Ulaanbaatar', 'Lima', 'Kathmandu', 'Anchorage', 'Cape Town', 'Tromso', 'Honolulu', 'Oslo', 'Wellington'];

export const PLACES: Place[] = [
  // sky and weather
  { id: 'nasa', cat: 'sky', host: 'nasa.gov', kind: 'feed', url: 'https://www.nasa.gov/feed/', look: 'a window full of rockets, planets and very far lights' },
  { id: 'farsky', cat: 'sky', host: 'open-meteo.com', kind: 'api', name: 'weather', arg: '*far*', look: 'a window onto the sky of a far-off town' },
  { id: 'iss', cat: 'sky', host: 'open-notify.org', kind: 'api', name: 'iss', arg: '', look: 'a window that shows where a bright thing is circling the world' },
  { id: 'spacenews', cat: 'sky', host: 'spaceflightnewsapi.net', kind: 'api', name: 'space', arg: '', look: 'a window that tells of journeys upward' },
  { id: 'sciencedaily-space', cat: 'sky', host: 'sciencedaily.com', kind: 'feed', url: 'https://www.sciencedaily.com/rss/space_time.xml', look: 'a window of stars and long slow questions' },
  // water and stones
  { id: 'smithsonian', cat: 'water', host: 'smithsonianmag.com', kind: 'feed', url: 'https://www.smithsonianmag.com/rss/science-nature/', look: 'a window of oceans, rivers and the creatures in them' },
  { id: 'sciencedaily-ocean', cat: 'water', host: 'sciencedaily.com', kind: 'feed', url: 'https://www.sciencedaily.com/rss/earth_climate/oceanography.xml', look: 'a window onto deep water' },
  { id: 'nature', cat: 'water', host: 'nature.com', kind: 'feed', url: 'https://www.nature.com/nature.rss', look: 'a window of careful people measuring the world' },
  { id: 'quakes', cat: 'stone', host: 'earthquake.usgs.gov', kind: 'api', name: 'quake', arg: '', look: 'a window where the ground of the whole world is listened to' },
  { id: 'sciencedaily-geo', cat: 'stone', host: 'sciencedaily.com', kind: 'feed', url: 'https://www.sciencedaily.com/rss/earth_climate/geology.xml', look: 'a window of rocks and what they remember' },
  { id: 'atlas-stone', cat: 'stone', host: 'atlasobscura.com', kind: 'feed', url: 'https://www.atlasobscura.com/feeds/latest', look: 'a window of strange places people have found' },
  // stories
  { id: 'pdr', cat: 'story', host: 'publicdomainreview.org', kind: 'feed', url: 'https://publicdomainreview.org/rss.xml', look: 'a window of old pictures and older stories' },
  { id: 'marginalian', cat: 'story', host: 'themarginalian.org', kind: 'feed', url: 'https://www.themarginalian.org/feed/', look: 'a window where someone keeps notes on books and wonder' },
  { id: 'aeon', cat: 'story', host: 'aeon.co', kind: 'feed', url: 'https://aeon.co/feed.rss', look: 'a window of long thoughtful essays' },
  { id: 'archive-tales', cat: 'story', host: 'archive.org', kind: 'api', name: 'archive', arg: 'folk tales', look: 'a window onto a huge attic of old books' },
  // machines
  { id: 'hackaday', cat: 'machine', host: 'hackaday.com', kind: 'feed', url: 'https://hackaday.com/feed/', look: 'a window of people building odd machines in sheds' },
  { id: 'xkcd', cat: 'machine', host: 'xkcd.com', kind: 'feed', url: 'https://xkcd.com/rss.xml', look: 'a window of small funny drawings about how things work' },
  { id: 'quanta', cat: 'machine', host: 'quantamagazine.org', kind: 'feed', url: 'https://www.quantamagazine.org/feed/', look: 'a window of people explaining the deep rules of things' },
  // living things
  { id: 'inat', cat: 'life', host: 'inaturalist.org', kind: 'api', name: 'nature', arg: '', look: 'a window of creatures and plants that strangers noticed this hour' },
  { id: 'atlas-life', cat: 'life', host: 'atlasobscura.com', kind: 'feed', url: 'https://www.atlasobscura.com/feeds/latest', look: 'a window of strange places people have found' },
  { id: 'sciencedaily-life', cat: 'life', host: 'sciencedaily.com', kind: 'feed', url: 'https://www.sciencedaily.com/rss/top/science.xml', look: 'a window of fresh findings about living things' },
  // the odd one out
  { id: 'archive-odd', cat: 'odd', host: 'archive.org', kind: 'api', name: 'archive', arg: 'curiosities', look: 'a window onto a huge attic of forgotten things' },
  { id: 'pdr-odd', cat: 'odd', host: 'publicdomainreview.org', kind: 'feed', url: 'https://publicdomainreview.org/rss.xml', look: 'a window of old pictures and older stories' },
  { id: 'atlas-odd', cat: 'odd', host: 'atlasobscura.com', kind: 'feed', url: 'https://www.atlasobscura.com/feeds/latest', look: 'a window of strange places people have found' },
  { id: 'quanta-odd', cat: 'odd', host: 'quantamagazine.org', kind: 'feed', url: 'https://www.quantamagazine.org/feed/', look: 'a window of people explaining the deep rules of things' },
];

/** which kinds of window an interest leads to (several, so two different interests rarely open the same place) */
export function catsFor(interest: string): Cat[] {
  const t = interest.toLowerCase(); const out: Cat[] = [];
  if (/weather|sky|cloud|rain|wind|storm|star|moon|sun\b|night|comet|space|aurora|light|dream/.test(t)) out.push('sky');
  if (/water|river|lake|sea|tide|ice|pond|boat|raft|ocean|stream|fish|whale/.test(t)) out.push('water');
  if (/stone|rock|earth|mountain|cave|dig|ground|mineral|soil|volcano|old things|map/.test(t)) out.push('stone');
  if (/stor|song|poem|word|book|tale|myth|music|letter|name/.test(t)) out.push('story');
  if (/fire|machine|kite|windmill|invent|tool|build|clock|lamp|craft|wheel|bridge/.test(t)) out.push('machine');
  if (/fox|animal|creature|bird|moss|tree|plant|garden|bee|owl|flower|seed|fung|mushroom|wren|frog/.test(t)) out.push('life');
  if (!out.length) out.push('odd');
  return out;
}

/** a window for these kinds that it has not used lately (hosts in `recent`, newest last), never Wikipedia */
export function pickPlace(cats: Cat[], rng: Rng, recent: string[] = [], not?: string): Place {
  const pool = PLACES.filter((p) => cats.includes(p.cat) && p.host !== not);
  const fresh = pool.filter((p) => !recent.slice(-5).includes(p.host));
  const fresher = fresh.filter((p) => !recent.includes(p.id));
  const from = fresher.length ? fresher : fresh.length ? fresh : pool.length ? pool : PLACES;
  return rng.pick(from);
}

/** the action for a window; the far-off town for weather changes with the day */
export function placeAction(p: Place, day: number): { do: 'feed'; url: string } | { do: 'api'; name: string; arg: string } {
  if (p.kind === 'feed') return { do: 'feed', url: p.url! };
  return { do: 'api', name: p.name!, arg: p.arg === '*far*' ? FAR[Math.abs(day) % FAR.length] : (p.arg ?? '') };
}

/** the host a pretend page (feed, tool) counts as, so its windows show up in the list of places */
export function syntheticHost(url: string): string {
  const f = /^feed: ([a-z0-9.-]+)$/i.exec(url); if (f) return f[1].toLowerCase().replace(/^www\./, '');
  const a = /^(weather|iss|space|quake|nature|archive): /.exec(url); if (a) return PLACES.find((p) => p.kind === 'api' && p.name === a[1])?.host ?? '';
  return '';
}

// ------------------------------------------------------------------------------------------------ what is not a place
const META_HOST = /(^|\.)cloudflare\.com$|^(auth|login|accounts?|sso|id|signin|secure|donate|giving|shop|store|meta|foundation|policy|stats|status|support|help|care|manage|my|customer|subscribe|advertise|jobs|careers)\.|(^|\.)(wikimediafoundation\.org|donate\.wikimedia\.org|foundation\.wikimedia\.org|meta\.wikimedia\.org|auth\.wikimedia\.org|login\.wikimedia\.org)$/i;
const META_PATH = /\/(special:|talk:|user:|user_talk:|help:|wikipedia:|wikipedia_talk:|template:|template_talk:|category_talk:|file_talk:|portal:|draft:|login|signin|sign-in|signup|register|donate|donation|privacy|terms|cookie|about-us|contact)\b/i;
const META_QUERY = /[?&](action=|oldid=|diff=|printable=|veaction=|returnto=|title=special)/i;
const META_TITLE = /(manage your account|for librarians|support\s*:|help cent(er|re)|contact us|subscribe to|advertise with|signin|sign-in|identifier|revision history|talk page|edit history|log in|sign in|create account|page information|permanent link|what links here|related changes|special:|donate to|privacy policy|terms of use|cookie)/i;
/** edit histories, talk pages, login, auth, donation and policy pages are not places and are never counted, chosen or remembered */
export function isMeta(url: string, title = ''): boolean {
  let u: URL; try { u = new URL(url); } catch { return false; }
  const host = u.hostname.toLowerCase();
  return META_HOST.test(host) || META_PATH.test(decodeURIComponent(u.pathname)) || META_QUERY.test(u.search) || META_TITLE.test(title);
}

// ------------------------------------------------------------------------------------------------ headlines worth reading
const NOT_WORTH = /\b(nfl|nba|mlb|nhl|fifa|uefa|ufc|wwe|ncaa|premier league|touchdown|quarterbacks?|playoffs?|transfer window|football|soccer|cricket|rugby|golf|tennis|baseball|basketball|hockey|olympic\w*|tournament|coach(es)?|recruit\w*|draft pick|scores?|vs\.?|celebrit\w*|actor|actress|singer|rapper|album|movie|film|box office|movies|films|documentary|red carpet|kardashian|taylor swift|royals?|prince|princess|reality tv|netflix|trailer|senator|mayor|governor|parliament|vote[sd]?|polls?|campaign|republican|democrat\w*|tory|tories|labour party|brexit|prime minister|deals?|sales?|discount\w*|coupon\w*|black friday|cyber monday|prices?|shopping|shop|buy|best \w+ to buy|gift guide|promo|subscribe|horoscope\w*|lottery|jackpot|gossip|dating|dies|dead|killed|murder\w*|arrested|lawsuit|stocks?|shares|earnings|tv|television|series|sitcom|sequel|cast|marvel|hollywood|oscars?|emmys?|grammys?|bafta|fraud|scams?|covid\w*|coronavirus|cancer|diseases?|virus(es)?|pain|surgery|hospitals?|diagnos\w*|dementia|obesity|diet|crimes?|criminals?|footballers?|premier|risk of|double the risk|billions?|bn|tax(es)?|economy|economic|inflation|market|markets|jobs?|salary|rent|mortgage|politic\w*|government|minister|president|war|ukraine|gaza|israel|russia|china|immigration|asylum|protest\w*)\b|[£$€]\s?\d/i;
const NATURE_WORD = /\b(science|scientists?|researchers?|study|studies|discover\w*|species|nasa|space|planets?|stars?|galax\w*|moons?|solar|sun|climate|weather|ocean|seas?|rivers?|lakes?|rain|storms?|winds?|volcan\w*|earthquakes?|glaciers?|ice|snow|fossils?|animals?|birds?|fish|whales?|insects?|bees?|plants?|trees?|forests?|mushrooms?|fungi|fungus|rocks?|minerals?|caves?|telescopes?|comets?|asteroids?|meteor\w*|aurora\w*|orbit\w*|physics|chemistry|biology|geolog\w*|astronom\w*|ancient|archaeolog\w*|nature|wildlife|bacteria|cells?|genes?|brains?|robots?|machines?|engineers?|invent\w*|materials?|energy|light|sound|bridges?|lighthouses?|kites?|windmills?|clocks?|reefs?|coral|honey|owls?|otters?|beavers?|tides?|moss|seaweed|rainbows?|frogs?|foxes|fox|butterfl\w*|mystery|puzzle|odd|strange|rare|oldest|largest|smallest|tiny|deep|map|atlas)\b/i;
/** "Tom Hiddleston stars in ...": a topic word used as a verb after a name is not about the topic */
export function topicAsVerb(title: string, topic: string): boolean {
  const w = topic.toLowerCase().replace(/^the\s+/, '').split(/\s+/).filter((x) => x.length >= 3);
  return w.some((x) => new RegExp(`\\b[A-Z][a-z]+\\s+${x.replace(/s$/, '')}s?\\s+(in|as|opposite|alongside|at|with)\\b`).test(title));
}
/** true when a headline is sport, politics, celebrity or shopping, or (unless the topic is one of its own wonders) has nothing of nature, science, space or curiosity in it */
export function offTopicHeadline(title: string, requireNature = true): boolean {
  if (NOT_WORTH.test(title)) return true;
  return requireNature && !NATURE_WORD.test(title);
}

// ------------------------------------------------------------------------------------------------ postcards
const STOP = new Set(('a an the and or but of in on at to for from with by as is are was were be been it its this that these those who whom what why how when where which new now first last ' +
  'says say said just more most about after before over under into out up down off than then there their they them you your our we us not no yes why can could will would may might should has have had get gets got ' +
  'behind above beyond across between through toward towards against among around near beside beneath inside outside within without upon one two three four five six seven eight nine ten top best latest recent today tonight week year years day days reveals reveal shows show found find finds finding looks look looking help helps why uses use used using ' +
  'could study research researchers scientists scientist people team new big little way things thing every all some any many much very real really also still only even such own other another').split(' '));

/** the thing a window itself shows, when its page has no headline of its own (the space station, the weather of a far town) */
export function windowThing(host: string, title: string): string | null {
  if (host === 'open-notify.org') return 'the space station';
  if (host === 'open-meteo.com') { const m = /Weather in ([A-Za-z .'-]{3,24}?)(,|$)/.exec(title); return m ? m[1].toLowerCase() : 'a far town'; }
  return null;
}
/** one concrete thing from a title, as a short noun phrase of 1 to 3 words ("spiral galaxy", "tonga", "moss lamp"); null when nothing concrete is there. Never the title itself. */
export function thingFrom(title: string): string | null {
  if (META_TITLE.test(String(title ?? ''))) return null; // an edit history or login page has nothing to bring home
  const q = /^M\s*\d+(?:\.\d+)?\s*[-–]\s*(?:\d+\s*km\s+[A-Z]+\s+of\s+)?([A-Za-z' ]{3,30})/.exec(String(title)); // "M 4.9 - 120 km SSE of Sarangani, Philippines"
  if (q) { const place = nounPhrase(q[1].trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase()); return place ? `a tremor near ${place}` : 'a tremor'; }
  const cleaned = String(title ?? '').replace(/https?:\/\/\S+/g, ' ').replace(/\s+[-–—|]\s+[^-–—|]{2,40}$/, '').replace(/^[A-Za-z .]{2,16}:\s+/, '').replace(/\([^)]*\)/g, ' ');
  const raw = cleaned.split(/\s+/).filter(Boolean);
  const toks = raw.map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').toLowerCase()), brk = raw.map((w) => /[,;:.!?]$/.test(w)); // a comma or colon ends a phrase
  // only a word known to be a thing can end the phrase (a verb or a bare adjective never can); up to two describing words before it
  const cands: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const n = singular(toks[i]); if (!NOUNS.has(n) || OUT_OF_WORLD.test(toks[i]) || toks[i].length < 3) continue;
    const run = [toks[i]];
    for (let j = i - 1; j >= 0 && run.length < 3 && !brk[j]; j--) {
      const w = toks[j]; if (!w || STOP.has(w) || OUT_OF_WORLD.test(w) || !(ADJ_OK.has(w) || NOUNS.has(singular(w)))) break;
      run.unshift(w);
    }
    const ph = run.join(' '); if (ph.length >= 3) cands.push(ph);
  }
  if (!cands.length) return null;
  return cands.sort((a, b) => b.split(' ').length - a.split(' ').length || b.length - a.length)[0];
}

const singular = (w: string) => (/ies$/.test(w) ? w.slice(0, -3) + 'y' : /(ches|shes|xes|sses)$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) && !/(us|is)$/.test(w) ? w.slice(0, -1) : w);
/** things (not verbs, not adjectives) a postcard may be about; singular forms */
const NOUNS = new Set(('water honeybee galaxy comet asteroid planet moon star sun sky cloud storm rain snow ice glacier fog mist wind tide wave sea ocean lake river pond stream creek spring waterfall reef coral shore beach island cave canyon mountain hill valley desert forest tree seed leaf flower moss fungus mushroom lichen seaweed kelp grass root orchid fern ' +
  'bee ant beetle butterfly moth spider frog toad fish whale dolphin shark octopus squid crab turtle bird owl crow raven eagle swan duck goose heron penguin bat fox wolf bear deer rabbit hare otter beaver squirrel mouse badger hedgehog horse cow sheep goat cat dog snake lizard worm insect ' +
  'rock stone pebble crystal mineral fossil bone amber volcano earthquake tremor lava ash dust sand clay mud salt iron copper gold silver ' +
  'bridge tower lighthouse windmill watermill wheel clock watch compass map atlas chart telescope microscope lens mirror lamp lantern candle fire furnace kiln oven engine motor machine robot gear spring lever pendulum kite balloon boat raft ship sail anchor ' +
  'tool hammer saw knife needle thread rope net basket pot jar bottle bowl cup tin box chest book story poem song tune melody bell drum flute violin piano harp whistle letter word ' +
  'house hut cabin barn shed castle ruin temple shrine statue wall gate road path trail garden field farm village town city harbour harbor port market ' +
  'aurora rainbow lightning thunder meteor eclipse orbit shadow light echo sound silence season winter summer autumn spring night dawn sunrise sunset ' +
  'bacteria cell gene brain nerve heart lung tooth egg nest hive cocoon web shell feather wing tail paw ' +
  'pyramid labyrinth maze puzzle mystery riddle map statue mosaic painting drawing sculpture ' +
  'rover probe satellite station spacecraft rocket crater ridge dune plateau cliff peak summit iceberg tundra marsh swamp meadow orchard vineyard ' +
  'honey bread cheese tea soup flour grain wheat rice corn potato apple berry nut').split(' '));
const ADJ_OK = new Set(('spiral giant tiny small little old oldest ancient frozen northern southern eastern western deep deepest bright dark hidden lost secret strange odd rare wild warm cold hot cool glowing singing floating flying sleeping buried silent loud ' +
  'golden silver red blue green white black grey gray orange purple pink wooden stone iron glass paper clay tidal polar arctic antarctic solar lunar stellar volcanic coastal alpine tropical desert mountain river lake sea ocean forest night winter summer spring autumn ' +
  'tall long short round flat sharp slow fast heavy light single wandering migrating hungry sleepy curious clever mighty great grand huge enormous baby young').split(' '));

/** words from the real world of machines that it does not have in its own: a title about them is not brought home as a thing */
const OUT_OF_WORLD = /^(artificial|intelligence|simulation|simulated|simulations|model|models|server|servers|program|programs|token|tokens|chatbot|chatbots|algorithm|algorithms|software|neural|llm|gpt|openai|google|microsoft|chatgpt|computer|computers|digital|internet|cyber|bitcoin|crypto|startup|startups|ipo)$/i;
const A = (t: string) => withArticle(t).split(' ')[0];
type Card = (thing: string, look: string) => string;
const CARDS: Record<Cat, Card[]> = {
  sky: [
    (t) => `Out at the window I saw something about ${t}, very far above. I sat quite still afterwards, as if the sky might notice.`,
    (t) => `The sky window had ${t} in it today. I did not understand it, and I liked not understanding it.`,
    (t) => `Somebody far away is looking up at ${t}. I looked up too, from here, to be fair.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}: that was today's window. I came home and checked whether my own sky had any.`,
    (t) => `I spent the afternoon with ${t}, borrowed from the window. Tonight I will look up and try to be worth the view.`,
    (t) => `Somebody wrote down ${t} so the rest of us could have it. I took it home like a warm stone.`,
  ],
  water: [
    (t) => `Today's window was all water, and in it there was ${t}. I came back thirsty for more.`,
    (t) => `I read about ${t} and now my pond looks like a small rumour of something enormous.`,
    (t) => `Far off, people are measuring ${t}. I would like to measure something properly one day.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}. I do not know what to do with that yet except carry it around.`,
    (t) => `The window gave me ${t}. I went and sat by the pond, which suddenly seemed to be listening.`,
    (t) => `All that water, and somebody still found time to write about ${t}. I admire that kind of attention.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}: it made me wonder how much of the world is wet and how little of it I have met.`,
  ],
  stone: [
    (t) => `The window showed me ${t}, and for a while I felt the ground under my feet more than usual.`,
    (t) => `Somebody listens to the ground all over the world. Today it was ${t} that they heard. I put my hand on a stone to be polite.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}: stones remember things, and some people write it down. I am jealous of their patience.`,
    (t) => `There is a place called ${t}, or something like it. I am adding it to the places I might one day walk to.`,
  ],
  story: [
    (t) => `The window showed me an old story with ${t} in it. I read it twice, once for the story and once for the way it was told.`,
    (t) => `Somebody long ago made a thing about ${t}, and it still works. I want to make something that lasts like that.`,
    (t) => `I found ${t} in the window. I think I will tell it to the fire tonight, in my own words, and get half of it wrong.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}. A small old story, kept in a very big attic. I liked it more than I expected.`,
  ],
  machine: [
    (t) => `A stranger built ${A(t)} ${t} in a shed and put it in the window for everyone. I have been planning my own ever since.`,
    (t) => `The machine window had ${t} today. I understood about a third of it and that third was marvellous.`,
    (t) => `Somewhere, someone is tinkering with ${t} right now, I think. It makes the day feel less alone.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}: I looked at it the way Odo looks at a loose hinge, hopefully.`,
  ],
  life: [
    (t) => `I saw ${t} in the window today, noticed by someone I will never meet. I went to look for my own version of it.`,
    (t) => `The window showed ${t}, alive in some far-off place. It made my little patch of living things feel connected to a very big one.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}: someone took the trouble to notice it, and then told everyone. That seems like the best thing to do with a noticing.`,
    (t) => `Somewhere there is ${t}, and it is not interested in me at all. I found that reassuring.`,
  ],
  odd: [
    (t) => `The oddest window today: ${t}. I do not have a drawer in my head for that, so I put it on the floor.`,
    (t) => `Out at the window I found ${t}. I laughed once, out loud, to nobody. It felt right.`,
    (t) => `I do not know why, but ${t} has been following me around since I came back from the window.`,
    (t) => `${t[0].toUpperCase()}${t.slice(1)}. That is all I will say about it. It is mine now.`,
  ],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

/** one line in its own words about one thing it found; never a pasted title; never the same card as one it wrote lately */
export function postcard(cat: Cat, titles: string[], rng: Rng, recent: string[] = [], preset: string[] = []): string | null {
  const seen = new Set(recent.map(norm)); const seen8 = new Set(recent.map((x) => norm(x).split(' ').slice(0, 8).join(' ')));
  const things: string[] = [...preset]; for (const t of titles) { const th = thingFrom(t); if (th && !things.includes(th)) things.push(th); }
  if (!things.length) return null;
  const used = (fn: Card) => { const parts = fn('\u00a7', '').split('\u00a7').map((x) => norm(x)).filter(Boolean); return parts.length > 0 && recent.slice(-4).map(norm).some((r) => parts.every((p) => r.includes(p))); };
  const fresh = CARDS[cat].filter((fn) => !used(fn));
  for (let i = 0; i < 24; i++) {
    const thing = thingNP(things[i % things.length]), text = rng.pick(fresh.length ? fresh : CARDS[cat])(thing, '');
    if (!seen.has(norm(text)) && !seen8.has(norm(text).split(' ').slice(0, 8).join(' '))) return text;
  }
  return null;
}
export const HOST_LOOK = (host: string) => PLACES.find((p) => p.host === host)?.look;

// ------------------------------------------------------------------------------------------------ walls are not places
const WALL_TITLE = /^(just a moment|attention required|checking (your|the) browser|please wait|one moment|access denied|forbidden|too many requests|service unavailable|bad gateway|gateway time-?out|request blocked|you have been blocked|are you a (robot|human)|verify(ing)? (you are|that you are) (a )?human|security check|ddos protection|pardon our interruption|robot check|human verification|403 forbidden|429 too many requests|503 service unavailable|error 5\d\d|error 4\d\d|(40[13]|429|50[234])[ :-]+(forbidden|unauthori[sz]ed|too many|service|bad gateway|gateway|error|access|blocked)|access to this page has been denied)/i;
const WALL_TEXT = /(enable javascript and cookies to continue|checking (if the site connection is secure|your browser before accessing)|verifying you are human|verify you are (a )?human|needs to review the security of your connection|why have i been blocked|you have been blocked|attention required! ?\|? ?cloudflare|please complete the security check|press (and hold )?the button to prove|access denied\b.{0,60}(permission|don't have)|too many requests|rate limit exceeded|error code:? ?(403|429|503)|captcha|unusual traffic from your (computer|network)|performance (&|and) security by cloudflare|ddos protection by)/i;
/** a challenge, block or error page (Cloudflare "Just a moment...", a captcha, a 403/429/503): a failure to read, never a visit, a like or a card */
export function isWallPage(title: string, text = ''): boolean {
  const t = String(title ?? '').trim(); if (WALL_TITLE.test(t)) return true;
  const head = String(text ?? '').slice(0, 700);
  if (WALL_TEXT.test(head) && (String(text ?? '').length < 1500 || WALL_TEXT.test(t))) return true;
  return false;
}
