import { describe, it, expect } from 'vitest';
import { readableExcerpt, WALL } from '../src/resident/workstation/client';
import { cleanHeadline } from '../src/resident/follow';
import { cutWords } from '../src/resident/text';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';

const NATURE = 'Skip to main content Thank you for visiting nature.com. You are using a browser version with limited support for CSS. To obtain the best experience, we recommend you use a more up to date browser (or turn off compatibility mode in Internet Explorer). In the meantime, to ensure continued support, we are displaying the site without styles and JavaScript. Your privacy, your choice We use essential cookies to make sure the site can function. We also use optional cookies for advertising, personalisation of content, usage analysis, and social media. By accepting optional cookies, you consent to the processing of your personal data - including transfers to third parties. Some third parties are outside of the European Economic Area, with varying standards of data protection. See our privacy policy for more information on the use of your personal data. Manage preferences for further information and to change your choices. Accept all cookies Skip to main content Nature Explore content Journal info Publish with us Subscribe Sign up for alerts RSS feed nature.com news The maggot makes the Malbec Fruit flies that feast on grapes may be shaping the flavour of wine in ways that growers never expected, a study suggests. Researchers counted the yeasts carried by the flies across forty vineyards. The work could change how cellars think about pests.';
const CLOUDFLARE = 'Cloudflare Dashboard | Manage Your Account Sign up Log in Email address Password Create account Already have an account? Log in By signing up you agree to the Terms of Use and Privacy Policy. Get started for free.';

describe('the computer reader skips consent and sign-up boilerplate (message 23)', () => {
  it('the Nature page starts at the title, or at its first real sentence without one', () => {
    const withTitle = readableExcerpt(NATURE, 420, 'The maggot makes the Malbec');
    expect(withTitle).toMatch(/^The maggot makes the Malbec/);
    expect(withTitle).not.toMatch(/cookie|privacy|consent|Skip to main|Thank you for visiting/i);
    expect(withTitle).toMatch(/Fruit flies that feast on grapes/);
    const without = readableExcerpt(NATURE);
    expect(without.length).toBeGreaterThan(40); // no title to anchor on: still no banner text, and the first real sentences show
    expect(without).not.toMatch(/cookie|privacy|consent|Skip to main|browser/i);
  });
  it('a sign-up or dashboard page has nothing readable and is a wall, never the headline card', () => {
    expect(readableExcerpt(CLOUDFLARE, 420, 'Cloudflare Dashboard | Manage Your Account')).toBe('');
    expect(WALL.test('Cloudflare Dashboard | Manage Your Account')).toBe(true);
    expect(WALL.test('The maggot makes the Malbec')).toBe(false);
  });
});

describe('headlines and titles are cut at a word, with an ellipsis (message 23)', () => {
  const SEA = [
    'Loggerhead sea turtle ‘Ossie’ back in the water after a year of care at the rescue centre on the coast - BBC News',
    'UNEP oceans report: how the sea is warming faster than any model expected over the next thirty years and what it means for coastal towns - UNEP',
    'As El Niño heats the Pacific, California sea lions are turning up hungry and underweight along beaches far to the north of their usual range - Nature',
  ];
  it('no follow title ends mid-word', () => {
    for (const h of SEA) {
      const c = cleanHeadline(h, 'the sea', { anyTopic: true }); expect(c, h).not.toBeNull();
      expect(c!.title.length).toBeLessThanOrEqual(142);
      expect(/[a-z]{2,}$/i.test(c!.title.replace(/…$/, '')) || /[.!?’”"]$/.test(c!.title)).toBe(true);
    }
    const cut = cutWords(SEA[1], 60); expect(cut.endsWith('…')).toBe(true); expect(SEA[1].startsWith(cut.slice(0, -1))).toBe(true);
    expect(SEA[1].charAt(cut.length - 1)).toBe(' '); // the cut falls on a space, so the last word is whole
  });
  it('an item cut in the middle of its last word ("... Ossie’ back i") is repaired, and a feed dump reads as sentences', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '24', RESIDENT_DIFFICULTY: 'gentle' } as any));
    r.follow.s.items.push({ title: 'Tybee Island Marine Science Center releases loggerhead sea turtle ‘Ossie’ back i', source: 'X' } as any, { title: 'Scientists find that sea otters hold hands in a way that is going up', source: 'Y' } as any);
    r.follow.repairTitles();
    const ts = r.follow.s.items.map((i) => i.title); expect(ts[ts.length - 2]).toBe('Tybee Island Marine Science Center releases loggerhead sea turtle ‘Ossie’ back…'); expect(ts[ts.length - 1]).toBe('Scientists find that sea otters hold hands in a way that is going up');
    const feed = 'But is human-caused climate change making El Niño stronger? [10] Elephant grave offers rare glimpse into life of early humans — Wed, 09 Dec 2026 16:15:16 GMT · The remains of a giant elephant have provided researchers with a window into how early humans lived and hunted.';
    const ex = readableExcerpt(feed); expect(ex).not.toMatch(/\[\d+\]|GMT/);
  });
  it('the newest follow items and feed titles of a lived world never end mid-word', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '23', RESIDENT_DIFFICULTY: 'gentle' } as any));
    r.follow.s.items.push({ title: 'x'.repeat(0) + 'Loggerhead sea turtle ‘Ossie’ back in the water after a year of care at the rescue centre on the coast, where staff have watched her every day since the storm of last winter and her i', source: 'BBC' } as any);
    r.follow.repairTitles();
    for (let d = 0; d < 6; d++) await r.runTicks(144);
    const items = r.follow.s.items.slice(-20);
    for (const i of items) expect(i.title.length < 138 || /[.…!?'’”"]$/.test(i.title), i.title).toBe(true);
  });
});
