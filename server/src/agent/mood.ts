import type { MoodInfo, Needs } from '@town/shared';
import { clamp } from '../util/text.js';

const norm = (v: number) => (v - 50) / 50;

export function moodValence(needs: Needs, residue: number): number {
  const base =
    norm(needs.energy) * 0.22 + norm(needs.hunger) * 0.22 + norm(needs.social) * 0.22 + norm(needs.fun) * 0.2 + norm(needs.purpose) * 0.14;
  return clamp(base + residue, -1, 1);
}

/** Mood as a word + emoji, derived from needs and the emotional residue of recent events. */
export function deriveMood(needs: Needs, residue: number): MoodInfo {
  const v = moodValence(needs, residue);
  let word: string;
  let emoji: string;
  if (needs.energy < 18) [word, emoji] = ['exhausted', '😴'];
  else if (needs.hunger < 18) [word, emoji] = ['hangry', '😖'];
  else if (residue < -0.45) [word, emoji] = ['upset', '😠'];
  else if (residue < -0.25) [word, emoji] = ['grumpy', '😒'];
  else if (needs.social < 22) [word, emoji] = ['lonely', '🥺'];
  else if (needs.fun < 20) [word, emoji] = ['bored', '😑'];
  else if (needs.purpose < 18) [word, emoji] = ['restless', '😟'];
  else if (v > 0.74 || residue > 0.5) [word, emoji] = ['elated', '🤩'];
  else if (v > 0.5) [word, emoji] = ['happy', '😄'];
  else if (v > 0.3) [word, emoji] = ['content', '🙂'];
  else if (v > 0.1) [word, emoji] = ['calm', '😌'];
  else if (v > -0.1) [word, emoji] = ['uneasy', '😕'];
  else if (v > -0.3) [word, emoji] = ['down', '😞'];
  else [word, emoji] = ['miserable', '😭'];
  return { word, emoji, valence: Math.round(v * 100) / 100 };
}

/** Emotional residue decays towards 0 each tick. */
export function decayResidue(r: number): number {
  return Math.abs(r) < 0.01 ? 0 : r * 0.985;
}
