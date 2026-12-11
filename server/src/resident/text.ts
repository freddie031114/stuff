/**
 * Small, deterministic text builders so what it says never reads like glued machine text: goal phrases (an infinitive or a noun phrase,
 * never "for build ..."), word-boundary cuts with an ellipsis, a/the for postcard nouns, and past-tense beats for the episode card.
 */
const TAIL_STOP = /\s+(and|or|the|a|an|of|that|both|to|for|with|in|on|at|my|its|is|are|where|when|who)$/i;
/** cut at a word boundary (never mid-word), drop dangling little words, and say so with an ellipsis */
export function cutWords(s: string, max: number): string {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  let c = t.slice(0, max + 1); c = c.slice(0, c.lastIndexOf(' ') > 0 ? c.lastIndexOf(' ') : max);
  for (let i = 0; i < 4 && TAIL_STOP.test(c); i++) c = c.replace(TAIL_STOP, '');
  return `${c.replace(/[\s,;:.!?-]+$/, '')}…`;
}
/** a goal as written, without trailing full stops or colons, so it can sit before ": " */
export function plainGoal(s: string): string { return String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[\s.!?:;,-]+$/, ''); }

const GOAL_VERB = /^(build|make|find|see|bring|grow|learn|understand|follow|map|watch|count|write|tell|visit|cross|climb|discover|explore|stand|dig|get|try|reach|carve|plant|gather|name|meet|keep|fix|invent|read|sing|paint|light|collect|befriend|tame|go|help|take|share|catch|taste|ask|look|listen|hear|walk|swim|sail|finish|start|raise|create|draw|play|become|have|solve|chart|trace|work|spend|stay|rest|hold|show|teach|talk|think|wonder|dream|lay|set|put|cook|bake|brew|repair|mend|craft|shape|weave|knit|survive|settle|stock|store|master|tend|befriend|hunt|forage|mark|burn|lift|carry|bury|fly|float|row|map|decipher|translate|compose|record|save|spot|name|invite|welcome|thank|forgive|remember|wake|sleep|dance|laugh)\b/i;
export interface GoalPhrase { inf: string | null; noun: string | null }
/** a goal is an infinitive ("build a little shelter") or a noun phrase ("weather and stones"); the right frame goes round each */
export function goalPhrase(text: string): GoalPhrase {
  let full = plainGoal(text).toLowerCase().replace(/^to\s+/, '');
  const deeper = /^(go deeper into|learn about|find out about|understand|learn more about|get to know)\s+(.+)$/.exec(full);
  if (deeper) return { inf: null, noun: deeper[2] };
  if (GOAL_VERB.test(full)) return { inf: full, noun: null };
  return { inf: null, noun: full };
}
export type StepKind = 'window' | 'invent' | 'adventure';
/** the next small step toward a goal, in grammar that fits it */
export function stepText(kind: StepKind, goal: string): string {
  const g = goalPhrase(goal);
  if (g.inf) { const i = cutWords(g.inf, 38); return kind === 'window' ? `look out of a window for a hint on how to ${i}` : kind === 'invent' ? `make something that helps me ${i}` : `go on an outing that might help me ${i}`; }
  const n = cutWords(g.noun ?? '', 36);
  return kind === 'window' ? `look out of a window for ${n}` : kind === 'invent' ? `make something that helps with ${n}` : `go on an outing about ${n}`;
}

const MASS = /^(water|honey|moss|clay|bread|salt|sand|mud|ash|wool|wax|light|rain|snow|ice|fog|mist|wind|lava|dust|silence|sound|music|thunder|lightning|fire|steam|smoke|amber|iron|copper|gold|silver|dew|frost|hail|starlight|moonlight|sunlight|twilight|darkness|weather|climate|space|time|air|sky|dark)$/i;
/** a noun phrase that sits well after "at", "about" or "with": "the stars", "a star", "moss", "some nuts"; never a bare singular count noun */
export function thingNP(t: string): string {
  const s = String(t ?? '').trim(); if (!s) return s;
  if (/^(the|a|an|some|my|its|this|that|these|those|one|two|three|four|five|many|few|several)\s/i.test(s) || /^an? (tremor)/i.test(s)) return s;
  const last = s.split(/\s+/).pop()!;
  if (MASS.test(last)) return s;                                   // "moss", "deep water"
  if (/(s|ies)$/i.test(last) && !/(ss|us|is)$/i.test(last)) return s; // "stars" reads fine bare
  return `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
}

const IRREG: Record<string, string> = { stand: 'stood', dig: 'dug', get: 'got', find: 'found', go: 'went', sit: 'sat', make: 'made', take: 'took', run: 'ran', swim: 'swam', climb: 'climbed', tell: 'told', keep: 'kept', hold: 'held', sleep: 'slept', speak: 'spoke', bring: 'brought', catch: 'caught', build: 'built', fly: 'flew', give: 'gave', see: 'saw', hear: 'heard', leave: 'left', lose: 'lost', meet: 'met', say: 'said', sing: 'sang', write: 'wrote', begin: 'began', draw: 'drew', eat: 'ate', fall: 'fell', feel: 'felt', know: 'knew', lay: 'laid', lead: 'led', light: 'lit', read: 'read', ride: 'rode', rise: 'rose', set: 'set', shake: 'shook', throw: 'threw', wake: 'woke', wear: 'wore', win: 'won', sail: 'sailed', carry: 'carried', try: 'tried', cry: 'cried', bury: 'buried', hurry: 'hurried' };
const PAST_OK = /^(found|made|saw|met|took|came|went|stood|sat|dug|got|walked|crossed|climbed|followed|named|carried|brought|built|kept|held|lit|told|heard|woke|slept|crawled|stumbled|wandered|watched|read|learned|noticed|finished|reached|chose|set|started|began|gave|was|were|had|fell|fed|ate|saved|reached|traded|tried|asked|talked|invented|kept|tamed|befriended|spotted|followed|discovered|explored|visited|tasted|sailed|swam|ran)\b/i;
function pastWord(v: string): string | null { v = v.toLowerCase(); return IRREG[v] ?? (/e$/.test(v) ? `${v}d` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ied` : /^[a-z]{3,}$/.test(v) && !/ing$|ed$|s$/.test(v) ? `${v}ed` : null); }
/** "Stand in the rain and not go in" -> "stood in the rain and did not go in"; null when it cannot be done safely (a first-person line) */
export function pastTense(title: string): string | null {
  const t = String(title ?? '').trim().replace(/[.!]+$/, ''); if (!t) return null;
  if (/\b(I|me|my|mine|myself|we|our|us)\b/.test(t)) return null;
  const w = t.split(/\s+/), v = w[0].toLowerCase();
  if (PAST_OK.test(t)) return t.charAt(0).toLowerCase() + t.slice(1);
  const past = pastWord(v);
  if (!past || !GOAL_VERB.test(v)) return null;
  const rest = w.slice(1).join(' ').replace(/\band not (\w+)/g, 'and did not $1').replace(/\band (\w+)/g, (m, x: string) => (GOAL_VERB.test(x) && pastWord(x) ? `and ${pastWord(x)}` : m));
  return `${past}${rest ? ' ' + rest : ''}`;
}
/** a beat for the episode card: always a past-tense clause (never a bare title or an infinitive after the name) */
export function beatClause(kind: string, title: string, text = ''): string {
  const t = String(title ?? '').trim().replace(/[.!]+$/, ''), lo = t.charAt(0).toLowerCase() + t.slice(1);
  if (kind === 'adventure' || kind === 'dare') { const p = pastTense(t); return p ?? `went on an adventure: “${t}”`; }
  if (/^a postcard from the window$/i.test(t)) return text ? `brought home a postcard from the window` : 'brought home a postcard from the window';
  const p = pastTense(t); if (p) return p;
  if (/^(first|the|a|an|one|two|three|\d)\b/i.test(t)) return `came across ${lo}`.replace(/^came across a (harvest|night|day)$/i, 'had a $1 worth remembering');
  return `had a moment: ${lo}`;
}
