/**
 * Small language helpers so what it says reads like a person: the right article for a thing ("an apple", "some nuts"), and a check that
 * a name for a thing really is a thing (a short noun phrase), not a thought or a sentence that slipped into a name slot.
 */
export const VOWEL = /^[aeiou]/i;
/** "an apple", "a stone", "some nuts" (plurals and mass nouns take "some") */
export function withArticle(thing: string): string {
  const t = thing.replace(/_/g, ' ').trim(); if (!t) return t;
  if (/^(the|a|an|some|my|its|his|her|their)\s/i.test(t)) return t;
  if (/(s|ies)$/i.test(t) && !/(ss|us|is)$/i.test(t)) return `some ${t}`;
  if (/^(honey|water|moss|clay|bread|salt|sand|mud|ash|wool|wax|soup|stew)$/i.test(t)) return `some ${t}`;
  return `${VOWEL.test(t) ? 'an' : 'a'} ${t}`;
}
const AUX = new Set(['i', 'you', 'we', 'they', 'it', 'is', 'are', 'was', 'were', 'am', 'be', 'been', 'do', 'did', 'does', 'will', 'would', 'should', 'could', 'can', 'my', 'me', 'this', 'that', 'there', 'then', 'when', 'what', 'why', 'how', 'who', 'not', 'to']);
const VERBISH = /^(examin|look|find|found|dig|dug|walk|think|wonder|follow|see|saw|watch|listen|climb|try|tri|let|take|took|put|hold|held|go|went|come|came|make|made|keep|kept|turn|stand|stood|sit|sat)/i;
/**
 * A name for a thing: 1 to 4 words, no sentence punctuation, does not start with a pronoun or a verb form. Returns the cleaned phrase or null.
 */
export function nounPhrase(raw: string): string | null {
  const s = String(raw ?? '').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim().replace(/^[-–—•*\s]+/, '');
  if (!s || s.length > 48) return null;
  if (/[.!?;:,()\[\]{}]/.test(s)) return null;
  const w = s.split(' ');
  if (w.length < 1 || w.length > 4) return null;
  const first = w[0].toLowerCase();
  if (AUX.has(first) || /ing$/.test(first) || VERBISH.test(first)) return null;
  if (w.some((x) => /^(from|in|into|during|while|because|where)$/i.test(x)) && w.length > 3) return null;
  return s.toLowerCase().replace(/^(\w)/, (m) => m);
}
