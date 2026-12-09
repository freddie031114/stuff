import { describe, expect, it } from 'vitest';
import { makeWorld, run } from './helpers';
import { similarity } from '../src/util/text';

/** Guards the "the town keeps repeating itself" failure mode of the free mock mode. */
describe('conversation variety (mock LLM)', () => {
  it('villagers do not repeat themselves line for line', async () => {
    const { w } = makeWorld({ seed: 7 });
    const events = await run(w, 288 * 6);
    const names = w.chars.map((c) => c.profile.name);
    const norm = (t: string) => {
      let s = t.replace(/^.*?\): "/, '').replace(/"$/, '').toLowerCase();
      for (const n of names) s = s.split(n.toLowerCase()).join('x');
      return s;
    };
    const says = events.filter((e) => e.kind === 'say' && e.actors.length === 2);
    expect(says.length).toBeGreaterThan(300);

    // 1. a speaker never says the same (normalised) line again within their last 12 lines
    const lastBySpeaker = new Map<string, string[]>();
    let closeRepeats = 0;
    for (const e of says) {
      const who = e.actors[0];
      const k = norm(e.text);
      const hist = lastBySpeaker.get(who) ?? [];
      if (hist.slice(-12).includes(k)) closeRepeats++;
      hist.push(k);
      lastBySpeaker.set(who, hist);
    }
    expect(closeRepeats / says.length).toBeLessThan(0.06);

    // 2. overall, most lines are new, and near-identical lines (>= 0.85 similarity) stay a minority
    const unique = new Set(says.map((e) => norm(e.text)));
    expect(unique.size / says.length).toBeGreaterThan(0.5);
    const seen: string[] = [];
    let near = 0;
    for (const e of says) {
      const k = norm(e.text);
      if (seen.some((s) => similarity(s, k) >= 0.85)) near++;
      seen.push(k);
    }
    expect(near / says.length).toBeLessThan(0.5);
  }, 60000);
});
