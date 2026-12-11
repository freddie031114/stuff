import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { ChatDesk } from '../src/resident/chat';
import { loadResidentConfig } from '../src/resident/config';
import { RULES } from '../src/resident/mind';

const mk = (seed = 21) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?)\b/;

describe('a wondering character that does not know what it is', () => {
  it('never describes itself with AI / simulation / model / server / owner words in thoughts, journal, bubbles or stories', async () => {
    const r = mk(); await r.runTicks(144 * 8);
    const thoughts = (r.orch.thoughtLog ?? []).map((t: any) => t.thought);
    const journal = r.mem.journal({ limit: 400 }).filter((j: any) => j.kind !== 'private').map((j: any) => `${j.title}. ${j.text}`);
    const eps = r.mem.recentEpisodes(300).map((e) => e.text);
    for (const [label, list] of [['thought', thoughts], ['journal', journal], ['episode', eps]] as const) {
      const bad = list.filter((t: string) => BANNED.test(t));
      expect(bad.slice(0, 3), label).toEqual([]);
    }
    expect(RULES).not.toMatch(/You are an AI/);
    expect(RULES).toMatch(/never claim to be a human/);
  }, 120000);

  it('sincere "are you human / an AI / real?" questions never get a human claim, in chat, in short replies and in whispers', async () => {
    const r = mk(); const chat = new ChatDesk(r, new VisitorDesk(r));
    for (const q of ['are you human?', 'are you a real person?', 'Are you an AI?', 'r u a bot', 'what are you really?']) {
      const m = chat.mockReply('Sam', q);
      expect(m, q).not.toMatch(/\bI('| a)?m (a )?(real )?(human|person)\b|\bI am (a )?(real )?(human|person)\b/i);
      expect(m, q).toMatch(/do not know|not sure|not a person/i);
      expect(m, q).not.toMatch(BANNED);
    }
  });
});
