import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { stepText, plainGoal, cutWords, beatClause, thingNP } from '../src/resident/text';
import { postcard, thingFrom } from '../src/resident/places';
import { Rng } from '../src/util/rng';
import { todayView } from '../src/resident/today';

const mk = (seed = 11) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed) } as any));

const GOALS = [
  "Build a little shelter or beacon right at the water's edge where the twilight zone meets the shore.",
  'See every corner of this island', 'Grow my home into a proper settlement of 25 pieces', 'Bring in twelve harvests from my garden',
  'Make eight things that are only for beauty', 'weather and stones', 'go deeper into weather', 'Learn what the fox is thinking.', 'water',
  'Make something that is both water and the stars', 'Find out where the seasons go', 'to build a kite that flies', 'Understand how rain decides', 'the Fox Song',
  'Cross the water to somewhere new.', 'Befriend the heron', 'Write a song that lasts a whole winter', 'stars and numbers', 'Map the creek from source to pond.', 'Light a beacon on the far shore',
  'Tell Odo something he does not know.', 'Dig a cellar that stays cold in summer', 'old stones and what they remember', 'Read everything the window has about ice',
  'Find the edge of the map and look over it', 'Name every hill', 'Keep a fire going through one whole storm', 'The sea', 'learn about tides',
];
const TITLES = [
  'Stand in the rain at the hills and not go in', 'Dig where I probably should not', 'Get up high and look at everything at once', 'Find out what is past the last place I know',
  'Follow the rumour to the edge of the map', 'Go as far out as my legs allow', 'Climb above the pond', 'Head for the edge in the cloudy morning', 'Walk out alone in the dark and listen',
  'Dig in the open air just to see', 'Light the moss lamp and walk until it is brave', 'Follow the fox tracks until they stop', 'Cross to the second shore and look back',
];
const PAGES = [
  'Star formation - Wikipedia', 'Weather: Revision history - Wikipedia', 'Hannukah in space! NASA astronaut spins a dreidel', 'Rewrite climate: how the ice remembers', 'Why do stars twinkle?',
  'A spiral galaxy seen from the side', 'Spotted orchid found growing on an old quarry', 'M 4.9 - 120 km SSE of Sarangani, Philippines', 'Weather in Hobart, Australia', 'The deep ocean floor is more crowded than thought',
  'Honeybees stay in the hive during storms', 'Scientists stay calm as comet approaches', 'How to stay warm', 'Beetle', 'Moss', 'Where the river meets the sea', 'New lighthouse lamp turns on tonight',
];

describe('goal lines read cleanly', () => {
  it('no ".:", no mid-word cut, no "for build", on 28 real and mock goals', () => {
    for (const g of GOALS) {
      for (const k of ['window', 'invent', 'adventure'] as const) {
        const s = stepText(k, g);
        expect(s, g).not.toMatch(/\bfor (build|make|find|see|bring|grow|learn|understand|follow|map|watch|go|cross|light|dig|tell|name|keep|read|write)\b/i);
        expect(s, g).not.toMatch(/\.:|\.\.|::/);
        expect(s, g).not.toMatch(/\b(and|the|a|of|that|both|to|where|or)(…)?$/);
        expect(s.length, g).toBeLessThan(110);
        // a cut ends in an ellipsis at a word boundary: the last real word is whole
        if (s.endsWith('…')) expect(g.toLowerCase()).toContain(s.replace(/…$/, '').split(' ').slice(-1)[0].replace(/[^a-z']/gi, ''));
      }
      expect(plainGoal(g)).not.toMatch(/[.:;!?]$/);
    }
  });
  it('the Today strip goal line never has ".:" or ends mid-word', () => {
    const r = mk(4);
    for (const g of GOALS.slice(0, 6)) {
      r.inner.s.goals.forEach((x) => { x.status = 'dropped'; });
      r.inner.addGoal(g, 'because', 'custom', 3);
      const goal = todayView(r).items.find((i) => i.label === 'Goal');
      expect(goal?.text, g).toBeTruthy();
      expect(goal!.text).not.toMatch(/\.:|\.\.[^.]|\b(a|an|the|of|and)$/);
    }
  });
});

describe('episode beats are past tense and tidy', () => {
  it('no "Kami <Capital>" and no bare verb after the name on 13 real adventure titles and 17 page titles', () => {
    const verbs = /^(stand|dig|get|find|follow|go|climb|head|walk|light|cross|read|learn|look|sit|make|take|try)\b/;
    for (const t of TITLES) { const b = `Kami ${beatClause('adventure', t)}.`; expect(b, t).not.toMatch(/^Kami [A-Z]/); expect(b.slice(5), t).not.toMatch(verbs); expect(b, t).not.toMatch(/\bnot go in\b(?<!did not go in)/); }
    for (const t of PAGES) { const b = `Kami ${beatClause('learned', t)}.`; expect(b, t).not.toMatch(/^Kami [A-Z]/); expect(b.slice(5), t).not.toMatch(verbs); }
    expect(`Kami ${beatClause('adventure', 'Stand in the rain at the hills and not go in')}.`).toBe('Kami stood in the rain at the hills and did not go in.');
    expect(`Kami ${beatClause('learned', 'A postcard from the window')}.`).toBe('Kami brought home a postcard from the window.');
  });
});

describe('postcards read right', () => {
  it('no bare singular noun after "at", no lone verb as the thing, on 17 page titles in all categories', () => {
    for (const cat of ['sky', 'water', 'stone', 'story', 'machine', 'life', 'odd'] as const) {
      for (let i = 0; i < PAGES.length; i++) {
        const c = postcard(cat, [PAGES[i]], new Rng(i + 1));
        if (!c) continue;
        expect(c, `${cat}/${PAGES[i]}`).not.toMatch(/\b(at|about|of|with|for) (star|comet|moon|planet|beetle|galaxy|orchid|lamp|river)[.,]/i);
        expect(c).not.toMatch(/\b(about|at|with) (stay|rewrite|spins|twinkle|warm)\b/i);
      }
    }
    expect(thingNP('star')).toBe('a star'); expect(thingNP('stars')).toBe('stars'); expect(thingNP('moss')).toBe('moss'); expect(thingNP('the tide')).toBe('the tide'); expect(thingNP('orchid')).toBe('an orchid');
    expect(thingFrom('Scientists stay calm as comet approaches')).not.toBe('stay');
  });
});

describe('cutWords', () => {
  it('cuts at a word boundary with an ellipsis and drops dangling little words', () => {
    expect(cutWords('look out of a wind', 11)).toBe('look out…');
    expect(cutWords('short', 20)).toBe('short');
    expect(cutWords('make something that is both water and the stars today', 36)).not.toMatch(/\b(both|and|the|that|is)…$/);
  });
});

describe('the follow topic fits what it is into', () => {
  it('drops film, fraud, pain and sport headlines and keeps science', async () => {
    const { cleanHeadline, topicsFromInterests } = await import('../src/resident/follow');
    const bad = ['From Marvel to Shakespeare: Tom Hiddleston stars in a manic Much Ado About Nothing', 'More than £9bn lost to Covid fraud, report finds', 'I was in excruciating pain for years before anyone listened', 'Professional footballers face double the risk of dementia', 'The Best Horror, Science Fiction, Action and International Movies of the Year'];
    for (const t of bad) { expect(cleanHeadline(t, 'stars', { anyTopic: true }), t).toBeNull(); expect(cleanHeadline(t, 'stars'), t).toBeNull(); }
    expect(cleanHeadline('Hannukah in space! NASA astronaut spins a dreidel aboard the International Space Station', 'space')).not.toBeNull();
    expect(cleanHeadline('Hannukah in space! NASA astronaut spins a dreidel aboard the International Space Station', 'stars', { anyTopic: true })).not.toBeNull();
    expect(cleanHeadline('Astronomers map the oldest stars in the Milky Way', 'stars')).not.toBeNull();
    const t = topicsFromInterests(['rain and its moods', 'the deep water', 'old stones', 'the night sky']);
    expect(t.map((x) => x.topic)).toEqual(['weather', 'the sea', 'stones', 'stars']);
    expect(t.find((x) => x.topic === 'stars')!.query).toBe('stars astronomy');
    expect(topicsFromInterests(['politics and parties'])).toEqual([]);
  });
});

describe('each invention gives its own reason', () => {
  it('no two ideas share a reason, and the verbs no longer all say they forgot something', async () => {
    const { IDEAS, REASONS } = await import('../src/resident/tinker');
    const whys = IDEAS.filter((i) => i.why).map((i) => i.why!); expect(new Set(whys).size).toBe(whys.length);
    const forgot = IDEAS.filter((i) => i.why && /kept forgetting/.test(i.why)); expect(forgot.length).toBeLessThanOrEqual(1);
    expect(new Set(Object.values(REASONS)).size).toBeGreaterThanOrEqual(Object.values(REASONS).length - 1);
  });
});

describe('support and account pages are not places', () => {
  it('a support host or a "manage your account" page is meta', async () => {
    const { isMeta } = await import('../src/resident/places');
    expect(isMeta('https://support.nature.com/en/support/home', 'Home | Support : Nature Support')).toBe(true);
    expect(isMeta('https://www.springernature.com/gp/librarians', 'Manage your account | For Librarians | Springer Nature')).toBe(true);
    expect(isMeta('https://www.nature.com/articles/d41586-025-00001-1', 'The maggot makes the Malbec | Nature')).toBe(false);
  });
});

describe('adult sites are blocked by name', () => {
  it('blocks an adult comic and obvious adult hosts, allows ordinary ones', async () => {
    const { checkTarget } = await import('../src/resident/workstation/policy');
    for (const h of ['www.oglaf.com', 'oglaf.com', 'www.pornhub.com', 'xvideos.com', 'cams-xxx.example.org']) expect(checkTarget(h, 443).ok, h).toBe(false);
    for (const h of ['xkcd.com', 'en.wikipedia.org', 'nasa.gov', 'www.sussex.ac.uk', 'essex.gov.uk']) expect(checkTarget(h, 443).ok, h).toBe(true);
  });
});
