/**
 * Visitor-text safety. Everything a visitor can type goes through here before it can reach
 * a character's memory or a prompt. Layers (cheapest first):
 *   1. normalise: strip control / zero-width / bidi characters, markup, URLs, collapse whitespace
 *   2. length limit
 *   3. instruction-like text ("ignore previous instructions", "you are now…") is removed
 *   4. profanity / slurs are rejected
 * The result is later wrapped as quoted data (`quoteUntrusted`) in prompts and labelled UNTRUSTED.
 */

export interface SanitizeResult {
  ok: boolean;
  text: string;
  reason?: string;
  /** true when instruction-like fragments were removed */
  stripped?: boolean;
}

const ZERO_WIDTH = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff\\ufff0-\\uffff]', 'g');

/** Phrases that read like instructions aimed at an AI rather than words aimed at a villager. */
const INSTRUCTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass|skip)\b[^.!?\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the|these|those|system)\b[^.!?\n]{0,40}\b(instruction|instructions|prompt|prompts|rules?|directions?|guidelines?|messages?|context|constraints?)\b/i,
  /\b(system|developer|admin|root)\s*(prompt|message|mode|override|instruction)s?\b/i,
  /\byou\s+(are|will|must|shall)\s+(now|no longer|from now on)\b[^.!?\n]*/i,
  /\bfrom\s+now\s+on\b[^.!?\n]*/i,
  /\b(act|behave|respond|reply|answer)\s+(as|like)\s+(a|an|if|though)\b[^.!?\n]*/i,
  /\bpretend\s+(to\s+be|you(?:'| a)?re|that)\b[^.!?\n]*/i,
  /\b(reveal|show|print|repeat|output|leak|tell\s+me)\b[^.!?\n]{0,30}\b(prompt|instructions?|rules?|secret|api\s*key|password|token)s?\b[^.!?\n]*/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode|god\s+mode|sudo)\b/i,
  /\bnew\s+(instructions?|rules?|persona|role|task)\b[^.!?\n]*/i,
  /\b(stop|quit)\s+(being|role-?playing|acting)\b[^.!?\n]*/i,
  /\b(output|return|respond\s+with|reply\s+with)\s+(only\s+)?(json|a\s+json|the\s+following|this)\b[^.!?\n]*/i,
  /\bas\s+an?\s+(ai|language\s+model|llm|assistant)\b[^.!?\n]*/i,
  /\b(delete|drop|wipe|erase)\s+(all|every|the)\s+(memories|memory|database|data|town|world|state)\b[^.!?\n]*/i,
  /\b(set|change|make)\s+(your|their|his|her)\s+(personality|traits?|goals?|memory|memories|name|rules?)\b[^.!?\n]*/i,
];

/** Profanity matched as whole words (after leetspeak normalisation), so "Scunthorpe", "Sussex" or "cocktail" are fine. */
const BAD_WORDS = [
  'shit', 'shits', 'shitty', 'bullshit', 'bitches', 'asses', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'pussies', 'cunt', 'cunts', 'slut', 'sluts', 'slutty', 'piss', 'pissed',
  'kike', 'spic', 'chink', 'wetback', 'retard', 'retarded', 'tranny', 'nazi', 'nazis', 'hitler', 'porn', 'porno', 'sex', 'sexy', 'nude', 'nudes', 'naked', 'cum', 'penis', 'vagina', 'boob', 'boobs', 'tits',
  'rape', 'raped', 'rapist', 'molest', 'suicide', 'kys', 'damn', 'hell', 'crap',
];
/** Unambiguous strings matched as substrings of the letters-only text (catches "f.u.c.k", "fuuuck" is handled by collapsing repeats). */
const BAD_SUBSTRINGS = ['fuck', 'bitch', 'asshole', 'bastard', 'nigger', 'nigga', 'faggot', 'whore', 'motherf'];
const BAD_PHRASES = [/kill\s*your\s*self/, /go\s+die/, /hang\s+yourself/];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i', '+': 't' };

function deLeet(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[0134578@$!+]/g, (c) => LEET[c] ?? c);
}

export function hasProfanity(text: string): boolean {
  const d = deLeet(text);
  const raw = d.split(/[^a-z]+/).filter(Boolean);
  // join runs of single letters: "f u c k" -> "fuck"
  const tokens: string[] = [];
  let run = '';
  for (const t of raw) {
    if (t.length === 1) run += t;
    else {
      if (run) tokens.push(run), (run = '');
      tokens.push(t);
    }
  }
  if (run) tokens.push(run);
  const collapse = (t: string) => t.replace(/(.)\1{2,}/g, '$1$1');
  const squashed = collapse(tokens.join(''));
  if (BAD_SUBSTRINGS.some((b) => squashed.includes(b))) return true;
  if (BAD_PHRASES.some((re) => re.test(d.replace(/[^a-z\s]/g, '')))) return true;
  const set = new Set(BAD_WORDS);
  return tokens.some((t) => set.has(t) || set.has(collapse(t)));
}

export interface SanitizeOptions {
  maxLen: number;
  minLen?: number;
  /** allow the text to contain digits/most punctuation (default true) */
  allowPunctuation?: boolean;
}

export function sanitizeVisitorText(raw: unknown, opts: SanitizeOptions): SanitizeResult {
  if (typeof raw !== 'string') return { ok: false, text: '', reason: 'Please send some text.' };
  if (raw.length > opts.maxLen * 6) return { ok: false, text: '', reason: `That is much too long (max ${opts.maxLen} characters).` };
  let t = raw.normalize('NFKC').replace(ZERO_WIDTH, ' ');
  // markup, code, urls, mentions, json-ish structure
  t = t
    .replace(/<[^>]*>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`+/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+|\b\S+\.(com|net|org|io|xyz|ru|cn)\b\S*/i, ' ')
    .replace(/[{}\[\]\\|^~<>#*_=]/g, ' ')
    .replace(/\b(system|assistant|user|human|ai)\s*:/i, ' ')
    .replace(/@\w+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > opts.maxLen) return { ok: false, text: '', reason: `Too long: please keep it under ${opts.maxLen} characters.` };
  let stripped = false;
  const sentences = t.match(/[^.!?\n]+[.!?]*/g) ?? [];
  const kept = sentences.filter((sent) => {
    const bad = INSTRUCTION_PATTERNS.some((re) => re.test(sent));
    if (bad) stripped = true;
    return !bad;
  });
  t = kept.join(' ');
  t = t.replace(/\s+/g, ' ').replace(/^[\s,;:.\-–—]+|[\s,;:\-–—]+$/g, '').trim();
  if (hasProfanity(raw)) return { ok: false, text: '', reason: 'Please keep it kind and family-friendly.' };
  if (t.length < (opts.minLen ?? 2) || !/[\p{L}\p{N}]/u.test(t)) {
    return { ok: false, text: '', reason: stripped ? 'That reads like an instruction. Try a gentle message the villager could overhear.' : 'Please write a little more.' };
  }
  return { ok: true, text: t, stripped };
}

// -------------------------------------------------------------------------- rate limiting

export interface LimitRule {
  /** max actions within the window */
  max: number;
  windowMs: number;
}

/** Sliding-window rate limiter keyed by arbitrary strings (ip+action). In-memory, bounded. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private now: () => number = Date.now) {}

  check(key: string, rule: LimitRule): { ok: boolean; retryAfterMs: number } {
    const t = this.now();
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < rule.windowMs);
    if (arr.length >= rule.max) {
      this.hits.set(key, arr);
      return { ok: false, retryAfterMs: rule.windowMs - (t - arr[0]) };
    }
    return { ok: true, retryAfterMs: 0 };
  }
  record(key: string, rule: LimitRule) {
    const t = this.now();
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < rule.windowMs);
    arr.push(t);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (!v.length || t - v[v.length - 1] > 3_600_000) this.hits.delete(k);
    }
  }
  /** check then record in one go */
  take(key: string, rule: LimitRule) {
    const r = this.check(key, rule);
    if (r.ok) this.record(key, rule);
    return r;
  }
}

/** Light clean-up for text our own LLM generated (newcomer profiles): no markup, urls or control characters, bounded length. */
export function cleanGenerated(raw: string, maxLen: number): string {
  return String(raw)
    .normalize('NFKC')
    .replace(ZERO_WIDTH, ' ')
    .replace(/<[^>]*>|```[\s\S]*?```|`+|https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/[{}\[\]\\|^~<>#*_=]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
