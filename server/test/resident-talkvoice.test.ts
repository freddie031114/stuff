import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { ChatDesk } from '../src/resident/chat';
import { loadResidentConfig } from '../src/resident/config';
import { noteFrom, withBack, scrubTics, gatherFacts, instinctChat } from '../src/resident/chatmind';
import { kamiSide } from '../src/resident/nbtalk';
import { Rng } from '../src/util/rng';

const mkR = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '9' } as any));

describe('Talk notes are told in its own voice', () => {
  const INV = 'What I was carrying (1 digging stick, 1 stone axe, 1 basket, 3 reeds, 2 clay) when it gave out.';
  const events = [
    { title: 'Discovered how to make cooked fish!', text: 'Discovered how to make cooked fish! Fish is safer and more filling cooked over fire.', kind: 'discovery' },
    { title: 'Collapsed from exhaustion', text: INV, kind: 'life' },
    { title: 'A postcard from the window', text: 'The sky window had a bright comet in it today. I did not understand it, and I liked not understanding it.', kind: 'learned' },
    { title: 'Climb above the forest', text: 'From the top, my whole world is a handful of colour. I stood there until the wind got bored of me.', kind: 'adventure' },
    { title: 'Moss lamp', text: 'I made a moss lamp. It lights the home at dusk. It is the best thing I own.', kind: 'invention' },
    { title: 'A fox', text: 'A fox sat in the long grass and watched me eat. We did not speak.', kind: 'creature' },
    { title: 'Crossed the water to Kettle Isle', text: 'I pushed the raft out at dawn. The far side was a small island, and I named it Kettle Isle.', kind: 'venture' },
    { title: 'Found a thing', text: 'Pocket: 2 stone, 3 branch, 1 flint, 4 reeds, and a good mood.', kind: 'life' },
  ];
  it('100 generated notes: no inventory dump, no sentence starting "Discovered how", nothing from the game system', () => {
    const made: string[] = [];
    for (let i = 0; i < 100; i++) { const n = noteFrom(events[i % events.length]); if (n) made.push(n); }
    expect(made.length).toBeGreaterThan(60);
    for (const n of made) {
      expect(n).not.toMatch(/what i was carrying|\(\d+ [a-z ]+,/i); expect(n).not.toMatch(/\b\d+ [a-z_ ]{3,20},\s*\d+ [a-z_ ]{3,20},/);
      expect(n).not.toMatch(/(^|[.!?]\s+)Discovered how/); expect(n).not.toMatch(/\b(AI|simulation|server|owner|model|unlocked|wonder \d)\b/);
    }
    expect(noteFrom(events[0])).toMatch(/how to make cooked fish/); expect(noteFrom(events[1])).not.toMatch(/stone axe/); expect(noteFrom(events[7])).toBeNull();
  });
});

describe('talk with neighbors is composed from its real state', () => {
  it('30 replies from Kami: never the stock line, never the same one within ten, always something real', () => {
    const r = mkR(); r.interests.s.list.length = 0; r.interests.s.list.push({ id: 1, name: 'water', blurb: 'where water goes and what it carries', origin: 'x', strength: 90, depth: 1, bornDay: 0, lastDay: 0, status: 'active' });
    r.inventions.s.list.push({ id: 1, kind: 'item', name: 'moss lamp', text: 'x', day: 1, status: 'kept', props: {}, found: null, needs: {}, uses: 5, clean: 5, strikes: 0, log: [] } as any);
    const rng = new Rng(7), recent: string[] = [], all: string[] = [];
    for (const [i, tag] of (['friendship', 'rivalry', 'crush', 'debt', 'project', 'gossip'] as const).entries()) for (let k = 0; k < 5; k++) {
      const t = kamiSide(r, ['Pim', 'Odo', 'Mira'][(i + k) % 3], 'hello', tag, rng, recent); all.push(t);
      expect(recent.slice(-10)).not.toContain(t); recent.push(t);
      expect(t).not.toMatch(/funnily enough|undefined/); expect(t.length).toBeGreaterThan(20);
      expect(t, 'lowercase i after a name').not.toMatch(/(^|[.!?,]\s+)i\b(?!\.e)/);
    }
    expect(all.length).toBe(30);
    expect(all.filter((t) => /water|moss lamp/i.test(t)).length).toBeGreaterThan(5);
  });
  it('in a lived world the neighbor talks do not all end the same way', async () => {
    const r = mkR();
    for (let i = 0; i < 144 * 6; i++) { const n = r.engine.me.needs; n.hunger = Math.max(n.hunger, 60); n.thirst = Math.max(n.thirst, 60); await r.runTicks(1); }
    const kami = r.neighbors.s.log.flatMap((c) => c.lines.filter((l) => l.who === 'Kami').map((l) => l.text));
    if (kami.length >= 3) expect(new Set(kami).size).toBeGreaterThan(Math.floor(kami.length / 2));
    expect(kami.filter((t) => /funnily enough/.test(t)).length).toBe(0);
  });
});

describe('Talk answers give the other person something to answer', () => {
  it('a reply with no question gets a varied back (question, dare, offer, story, joke) and never repeats the same one', () => {
    const r = mkR(); const f = gatherFacts(r); const seen = new Set<string>(); const shapes = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const out = withBack('I like the rain.', f, i * 7 + 1, []); expect(out).toMatch(/\?$/); seen.add(out);
      shapes.add(/dare|bet/.test(out) ? 'dare' : /Shall I go and look/.test(out) ? 'offer' : /Has anything like that happened/.test(out) ? 'story' : /running joke/.test(out) ? 'joke' : 'question');
    }
    expect(seen.size).toBeGreaterThan(8); expect(shapes.size).toBeGreaterThanOrEqual(3);
    expect(withBack('Where were you going?', f, 1)).toBe('Where were you going?'); // already asks
  });
  it('does not reuse "forbidden dirt"', () => { expect(scrubTics('The strangest thing was the warm thing from the forbidden dirt.')).not.toMatch(/forbidden dirt/); });
  it('through the real chat path, a model reply with no question comes back with one, and the instinct answer still works', async () => {
    const r = mkR(); Object.defineProperty(r.llm, 'live', { get: () => true });
    (r.llm as any).call = async () => ({ value: { reply: 'It was a quiet day by the fire.' }, mocked: false, model: 'fake' });
    Object.defineProperty(r, 'withholdChat', { get: () => false });
    const chat = new ChatDesk(r, new VisitorDesk(r));
    const res: any = await chat.send('v1', 'Sam', 'hello there');
    expect(String(res.reply?.text ?? res.text ?? JSON.stringify(res))).toMatch(/\?/);
    expect(instinctChat(gatherFacts(r), 'Sam', 'what is your strangest day', 3)).toBeTruthy();
  });
});

describe('names and openers in Talk (message 21)', () => {
  it('a cut-down name is never used, a full name at most once in four replies, and no opener repeats twice running', async () => {
    const { polishReply, opener, instinctChat } = await import('../src/resident/chatmind');
    expect(polishReply('Oh, rev, that is a lovely question. What do you think?', 'Reviewer', [])).toBe('That is a lovely question. What do you think?');
    expect(polishReply('Rev, the fire is warm today.', 'Reviewer', [])).toBe('The fire is warm today.');
    expect(polishReply('I like the rain, rev.', 'Reviewer', [])).toBe('I like the rain.');
    expect(polishReply('Sam, the fire is warm today.', 'Sam', [])).toMatch(/^Sam, the fire/);
    expect(polishReply('Sam, the fire is warm today.', 'Sam', ['Hello Sam, welcome.'])).toBe('The fire is warm today.');
    expect(polishReply('Oh, hello. I am here.', 'Sam', ['Oh, hello there. Hi.'])).toBe('Hello. I am here.');
    const r = mkR(); const f = (await import('../src/resident/chatmind')).gatherFacts(r);
    const said: string[] = [], texts = ['hello there', 'how are you', 'what is that', 'tell me something', 'I like your garden', 'what do you think of rain', 'ok', 'thanks', 'what are you working on', 'do you like it here'];
    for (let i = 0; i < 30; i++) {
      const raw = instinctChat(f, 'Reviewer', texts[i % texts.length], 1000 + i * 17, said);
      const t = polishReply(raw, 'Reviewer', said); said.push(t);
      expect(t).not.toMatch(/(^|[ ,])rev\b/i);
      if (i > 0) expect(opener(t), `${said[i - 1]} / ${t}`).not.toBe(opener(said[i - 1]));
    }
    expect(said.filter((t) => /\bReviewer\b/.test(t)).length).toBeLessThanOrEqual(8);
  });
});
