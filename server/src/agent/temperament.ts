import { clamp } from '../util/text.js';

const SOCIAL_HIGH = /(chatty|warm|nosy|charming|energetic|curious|loose-lipped|theatrical|generous|kind|boastful|enthusiastic)/i;
const SOCIAL_LOW = /(guarded|absent-minded|dry-witted|precise|stubborn|lonely|observant|gentle)/i;

/** 0 (reclusive) … 1 (life of the party), derived from personality traits. */
export function sociability(traits: string[]): number {
  let s = 0.5;
  for (const t of traits) {
    if (SOCIAL_HIGH.test(t)) s += 0.11;
    if (SOCIAL_LOW.test(t)) s -= 0.11;
  }
  return clamp(s, 0.12, 0.95);
}

const CLASH_PAIRS: Array<[RegExp, RegExp]> = [
  [/(boastful|sly|charming|insecure)/i, /(precise|observant|honest|dry-witted)/i],
  [/(blunt|stubborn|theatrical)/i, /(nosy|chatty|proud)/i],
  [/(absent-minded|inventive)/i, /(precise|proud)/i],
  [/(proud|warm)/i, /(blunt|guarded)/i],
  [/(loose-lipped|nosy)/i, /(guarded|sly)/i],
];

/** How much two personalities rub each other the wrong way (0…1). */
export function clash(a: string[], b: string[]): number {
  let n = 0;
  for (const [x, y] of CLASH_PAIRS) {
    if (a.some((t) => x.test(t)) && b.some((t) => y.test(t))) n++;
    if (b.some((t) => x.test(t)) && a.some((t) => y.test(t))) n++;
  }
  return clamp(n / 3, 0, 1);
}
