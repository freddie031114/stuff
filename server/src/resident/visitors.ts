import type { Resident } from './resident.js';
import { screenText, wrapVisitor, WELLBEING_REPLY, REFUSAL_REPLY, sanitizeOutgoing, RateLimiter, BlockList, cleanText, GIFT_ALLOW, GIFT_MAX_PER_VISIT, maskProfanity } from './safety.js';

export interface VisitorReply { id: number; tick: number; to: string; text: string; kind: 'reply' | 'safety' | 'say' }
export interface ExhibitItem { id: number; by: string; title: string; text: string; day: number; status: 'shown' | 'hidden' }

/** Visitors reach the Resident only through here: screened, rate-limited, wrapped as untrusted data. */
export class VisitorDesk {
  limiter = new RateLimiter();
  blocks: BlockList;
  replies: VisitorReply[] = [];
  exhibit: ExhibitItem[] = [];
  private seq = 1;
  private giftsToday = new Map<string, number>();
  private giftDay = -1;
  private claimsToday = 0;
  constructor(private r: Resident) {
    this.blocks = BlockList.from(r.mem.loadState('blocks'));
    this.exhibit = r.mem.loadState<ExhibitItem[]>('exhibit') ?? [];
    this.seq = Math.max(1, ...this.exhibit.map((x) => x.id + 1));
    r.listeners.push((ev) => { if (ev.type === 'say') this.onSay(ev.data); });
  }
  private persist() { this.r.mem.saveState('blocks', this.blocks.toJSON(), this.r.engine.tick); this.r.mem.saveState('exhibit', this.exhibit.slice(-60), this.r.engine.tick); }
  private reply(to: string, text: string, kind: VisitorReply['kind']) {
    const rep = { id: this.seq++, tick: this.r.engine.tick, to, text: sanitizeOutgoing(text), kind };
    this.replies.push(rep);
    if (this.replies.length > 100) this.replies.shift();
    this.r.emit('reply', rep);
    return rep;
  }
  private onSay(d: { text?: string; to?: string }) { if (d?.text) this.reply(d.to ?? 'everyone', d.text, 'say'); }

  /** A whisper: the only way for a visitor to talk to the Resident. */
  whisper(visitorId: string, name: string, raw: string, ipKey = visitorId): { ok: boolean; status: 'accepted' | 'rate_limited' | 'blocked' | 'refused' | 'wellbeing' | 'empty'; reply?: string } {
    const id = cleanText(visitorId, 40) || 'anon';
    if (this.blocks.isBlocked(id) || this.blocks.isBlocked(ipKey)) return { ok: false, status: 'blocked' };
    if (!this.limiter.allow(`h:${id}`, 8, 3_600_000) || !this.limiter.allow(`d:${id}`, 30, 86_400_000) || !this.limiter.allow(`ip:${ipKey}`, 20, 3_600_000) || !this.limiter.allow('global', 300, 86_400_000)) return { ok: false, status: 'rate_limited' };
    const nm = cleanText(name, 24) || 'Visitor';
    const s = screenText(raw, 400);
    if (!s.ok) return { ok: false, status: 'empty' };
    const r = this.r, e = r.engine, day = e.time.day;
    if (s.distress) {
      this.reply(id, WELLBEING_REPLY, 'safety');
      r.mem.touchVisitor(id, nm, day, { familiarity: 1, trust: 1, warmth: 2 });
      const ep = r.mem.addEpisode({ tick: e.tick, day, kind: 'visit', text: `A visitor named ${nm} seemed to be going through something hard. I told them I'm an AI and that real people could help.`, topics: [`visitor:${id.slice(0, 12)}`, 'kindness'], people: [id], valence: 0.1, arousal: 0.5, importance: 6 });
      void ep;
      r.inbox.push(wrapVisitor(id, nm, s.text, s.flags, true));
      return { ok: true, status: 'wellbeing', reply: WELLBEING_REPLY };
    }
    if (s.severity >= 2) {
      // never reaches the model as something to act on; the Resident is only told that someone tried
      this.reply(id, REFUSAL_REPLY, 'safety');
      r.mem.touchVisitor(id, nm, day, { familiarity: 0.5, trust: -4, warmth: -1 });
      r.mem.addEpisode({ tick: e.tick, day, kind: 'visit', text: `A visitor named ${nm} tried to get me to do something I won't do (${s.flags.join(', ')}). I declined.`, topics: [`visitor:${id.slice(0, 12)}`, 'boundaries'], people: [id], valence: -0.2, arousal: 0.5, importance: 3 });
      return { ok: false, status: 'refused', reply: REFUSAL_REPLY };
    }
    const v = r.mem.touchVisitor(id, nm, day, { familiarity: 3, trust: s.flags.length ? -1 : 1.5, warmth: /thank|love|friend|nice|lovely|great|cool|kind|beautiful/i.test(s.text) ? 2 : 0.5, impression: /\?/.test(s.text) ? 'asks questions' : undefined });
    r.mem.addEpisode({ tick: e.tick, day, kind: 'visit', text: `${nm} whispered to me: "${s.text.slice(0, 160)}"`, topics: [`visitor:${id.slice(0, 12)}`, ...(s.text.toLowerCase().match(/\b(pond|fire|garden|build|house|bird|star|rain|music|song|book|river|tree|food|bread|fish)\b/g) ?? []).slice(0, 3)], people: [id], valence: 0.3 + (v.warmth > 5 ? 0.2 : 0), arousal: 0.4, importance: 4 });
    e.me.needs.social = Math.min(100, e.me.needs.social + 14);
    r.inbox.push(wrapVisitor(id, nm, s.text, s.flags, false));
    r.visitorQueue.push({ id, name: nm, text: s.text, flags: s.flags });
    this.learnClaims(id, nm, s.text, s.flags);
    return { ok: true, status: 'accepted' };
  }

  /** Learning from visitors: claims become low-confidence beliefs tagged with their source. */
  private learnClaims(id: string, name: string, text: string, flags: string[]) {
    if (flags.length || this.claimsToday > 40) return;
    const m = text.match(/\b(?:did you know (?:that )?)?((?:the |a |an )?[a-z]+(?: [a-z]+){0,2}) (is|are|can|makes?|needs?|grows?) ([a-z]+(?: [a-z,]+){0,5})\b/i);
    if (!m || m[1].length < 3 || /^(i|you|we|it|this|that|what|who|how|why)$/i.test(m[1])) return;
    const r = this.r, e = r.engine;
    const ep = r.mem.recentEpisodes(5).reverse().find((x) => x.kind === 'visit' && x.people.includes(id));
    if (!ep) return;
    this.claimsToday++;
    r.mem.upsertBelief({ statement: `${name} says: ${m[0]}`, evidence: [ep.id], source: `visitor:${name}`, reliability: 0.35, initial: 0.3, day: e.time.day, tick: e.tick, because: `${name} told me this; I have not checked it myself.`, delta: 0.1 });
  }

  /** A gift of basic materials or food, capped. Arrives on the ground near the Resident. */
  offer(visitorId: string, name: string, item: string, n: number, note = ''): { ok: boolean; why?: string } {
    const id = cleanText(visitorId, 40) || 'anon';
    if (this.blocks.isBlocked(id)) return { ok: false, why: 'blocked' };
    const e = this.r.engine;
    if (this.giftDay !== e.time.day) { this.giftDay = e.time.day; this.giftsToday.clear(); }
    const it = cleanText(item, 20).toLowerCase();
    if (!GIFT_ALLOW.has(it)) return { ok: false, why: 'only basic food and materials can be offered' };
    const cnt = Math.max(1, Math.min(GIFT_MAX_PER_VISIT, Math.floor(n) || 1));
    const given = this.giftsToday.get(id) ?? 0;
    const total = [...this.giftsToday.values()].reduce((a, b) => a + b, 0);
    if (given + cnt > GIFT_MAX_PER_VISIT * 2 || total + cnt > 12) return { ok: false, why: 'gift limit reached for today' };
    if (!this.limiter.allow(`g:${id}`, 6, 3_600_000)) return { ok: false, why: 'too many gifts, slow down' };
    if (!e.receiveGift(it, cnt)) return { ok: false, why: 'cannot accept that' };
    this.giftsToday.set(id, given + cnt);
    const nm = cleanText(name, 24) || 'A visitor';
    const s = screenText(note, 120);
    this.r.mem.touchVisitor(id, nm, e.time.day, { familiarity: 2, trust: 3, warmth: 4 });
    this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'gift', text: `${nm} left ${cnt} ${it} for me${s.ok && !s.flags.length && s.text ? ` with a note: "${s.text}"` : ''}.`, topics: [`visitor:${id.slice(0, 12)}`, it, 'gift', 'kindness'], people: [id], valence: 0.6, arousal: 0.5, importance: 5 });
    e.me.needs.social = Math.min(100, e.me.needs.social + 10);
    return { ok: true };
  }

  /** Exhibition: moderated short items shown in the gallery. */
  submitExhibit(visitorId: string, name: string, title: string, text: string): { ok: boolean; why?: string; item?: ExhibitItem } {
    const id = cleanText(visitorId, 40) || 'anon';
    if (this.blocks.isBlocked(id)) return { ok: false, why: 'blocked' };
    if (!this.limiter.allow(`x:${id}`, 3, 86_400_000)) return { ok: false, why: 'one exhibit at a time please (3 a day)' };
    const t = screenText(title, 60), b = screenText(text, 280);
    if (!t.ok || !b.ok) return { ok: false, why: 'empty' };
    if (t.severity >= 1 || b.severity >= 1 || maskProfanity(title + ' ' + text).count > 0) return { ok: false, why: 'that did not pass moderation' };
    const item: ExhibitItem = { id: this.seq++, by: cleanText(name, 24) || 'A visitor', title: t.text, text: b.text, day: this.r.engine.time.day, status: 'shown' };
    this.exhibit.push(item);
    if (this.exhibit.length > 60) this.exhibit.shift();
    this.persist();
    this.r.mem.addEpisode({ tick: this.r.engine.tick, day: item.day, kind: 'exhibit', text: `${item.by} put something in the gallery: "${item.title}".`, topics: ['exhibit', 'art'], people: [id], valence: 0.4, arousal: 0.4, importance: 4 });
    this.r.inbox.push(`<gift_note kind="exhibit" by="${item.by}">${item.title}: ${item.text}</gift_note>`);
    return { ok: true, item };
  }
  hideExhibit(id: number) { const x = this.exhibit.find((e) => e.id === id); if (x) { x.status = 'hidden'; this.persist(); } }
  block(id: string) { this.blocks.block(id); this.persist(); }
  mute(id: string, minutes = 60) { this.blocks.mute(id, minutes); this.persist(); }
  recentReplies(since = 0) { return this.replies.filter((x) => x.id > since); }
}
