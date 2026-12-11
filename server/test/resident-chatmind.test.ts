import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { ChatDesk } from '../src/resident/chat';
import { loadResidentConfig } from '../src/resident/config';
import { gatherFacts, instinctChat, plainDoing, workingOn, type ChatFacts } from '../src/resident/chatmind';

const facts = (over: Partial<ChatFacts> = {}): ChatFacts => ({
  doing: 'gathering branch', mood: 'calm', weather: 'clear', season: 'winter', place: 'pond', hour: 14, hungry: false, tired: false, holding: ['branch', 'grain'],
  project: { text: 'Build something that keeps the rain and snow out better', why: 'The winter weather makes me want a sturdier roof.', progress: 0.4, line: 'I have done one thing for it and need to try something else.', step: 'look out of a window for roofs' }, smallGoal: null,
  workshop: '“A word garden” on my computer', longWork: 'I am writing a story called “The Long Walk of the Beetle” (3 of 8 chapters so far, about a beetle).', topic: 'windmills', intention: null,
  learned: 'reading about windmills', dream: 'I dreamed the pond and the fire were the same place.', likes: ['rain'], dislikes: [], returning: 'owls', ...over,
});

describe('chat answers from real state', () => {
  it('"what are you working on" names the real project, workshop piece, long work and weekly topic', () => {
    const w = workingOn(facts());
    expect(w.line).toMatch(/sturdier roof/); expect(w.line).toMatch(/one thing for it/); expect(w.line).toMatch(/next thing is to look out of a window/); expect(w.line).not.toMatch(/%/); expect(w.line).toMatch(/word garden/i); expect(w.line).toMatch(/Long Walk of the Beetle/); expect(w.line).toMatch(/windmills/);
    expect(instinctChat(facts(), 'Sam', 'so what are you working on these days?', 3)).toBe(w.line);
  });
  it('an empty life still gives an honest line, with no coordinates and no invented project', () => {
    const f = facts({ project: null, workshop: null, longWork: null, topic: null, doing: plainDoing('walking to (50,23)') });
    const line = workingOn(f).line;
    expect(line).not.toMatch(/\(\d+,\d+\)/); expect(line).toMatch(/Nothing big/);
    expect(plainDoing('walking to (50,23)')).toBe('walking across the island');
  });
  it('answers a sincere "what are you" honestly with uncertainty, and never claims to be human', () => {
    for (const q of ['are you a human?', 'are you real?', 'what are you?', 'who are you']) { const a = instinctChat(facts(), 'Sam', q, 1); expect(a).toMatch(/do not know what I am/); expect(a).not.toMatch(/\bI('| a)?m (a )?(real )?(human|person)\b|\bAI\b/); }
  });
  it('different questions get different, relevant answers (not one canned apology)', () => {
    const f = facts();
    const qs = ['How are you?', 'What did you dream about?', 'What did you learn this week?', 'Which tree is your favourite and why?', 'Do you like the rain?', 'what are you doing', 'thanks!', 'bye'];
    const out = qs.map((q) => instinctChat(f, 'Probe', q, 4));
    expect(new Set(out).size).toBe(qs.length);
    expect(out[1]).toMatch(/pond and the fire/); expect(out[2]).toMatch(/windmills|owls/); expect(out[3]).toMatch(/rain/);
    for (const o of out) { expect(o).not.toMatch(/service I think with is busy/); expect(o).not.toMatch(/\(\d+,\s*\d+\)/); }
  });
  it('does not repeat one of its recent replies for the same question', () => {
    const f = facts(); const first = instinctChat(f, 'Sam', 'hello', 0);
    const second = instinctChat(f, 'Sam', 'hello', 0, [first]);
    expect(second).not.toBe(first);
  });
  it('the live chat desk uses it: mock replies vary across a conversation and status carries the working-on line', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '5' } as any));
    const chat = new ChatDesk(r, new VisitorDesk(r));
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) { const res = await chat.send('vis1', 'Sam', 'tell me something new'); if (res.ok) seen.add(res.reply.text); }
    expect(seen.size).toBeGreaterThan(1);
    expect(chat.status().workingOn).toBeTruthy();
    expect(gatherFacts(r).doing).not.toMatch(/\(\d+,\d+\)/);
  });
});
