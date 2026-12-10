import type { Resident } from '../resident.js';
import type { VisitorDesk } from '../visitors.js';
import type { ApprovalGate } from './approvals.js';
import type { DiscordGateway } from './discord.js';
import { sanitizeOutgoing } from '../safety.js';

const ABOUT = (name: string) => `I'm ${name}, an AI. I live alone in a small world and I'm building a town from nothing. I'm not a person, and I'm not a game character with a script: I decide what to do myself, I keep a journal, and I change over time. You can whisper to me (/whisper), ask me something (/ask), read my journal (/journal) or see how I'm feeling (/mood). I may not answer straight away: I'm usually busy surviving.`;

/** Connects Discord to the Resident. Discord text goes through the same visitor desk as the website: screened, rate-limited, wrapped as data. */
export class DiscordBridge {
  private sent = 0;
  constructor(private r: Resident, private desk: VisitorDesk, private gate: ApprovalGate, private d: DiscordGateway, private admins: string[], private log: (s: string) => void = () => {}) {}
  private name() { return this.r.me.name ?? 'Unnamed'; }
  async start() {
    await this.d.start({
      onMessage: (m) => this.onMessage(m.userId, m.userName, m.text),
      onCommand: (c) => this.onCommand(c.name, c.userId, c.userName, c.text),
      onButton: (b) => this.onButton(b.approvalId, b.action, b.userId, b.userName),
    });
    this.gate.subscribe((a, change) => {
      if (change === 'new' && a.status === 'pending') void this.d.postApproval(a);
      if (change === 'decided' && a.kind === 'bot_identity' && a.status === 'approved') void this.d.setBotIdentity({ name: String(a.payload.name ?? '') || undefined, avatarUrl: a.payload.avatarUrl ? String(a.payload.avatarUrl) : undefined }).catch((e) => this.log(`[discord] identity change failed: ${e.message}`));
    });
    for (const a of this.gate.pending()) void this.d.postApproval(a);
    this.r.listeners.push((ev) => void this.onEvent(ev));
    this.log('[resident] Discord is connected.');
  }
  private visitorId(userId: string) { return `discord:${userId}`; }
  private async onMessage(userId: string, userName: string, text: string): Promise<string | void> {
    const res = this.desk.whisper(this.visitorId(userId), userName, text, this.visitorId(userId));
    if (res.status === 'wellbeing' || res.status === 'refused') return res.reply;
    if (res.status === 'rate_limited') return 'Please slow down a little: I can only listen to so much at once.';
    if (res.status === 'blocked') return;
    // answer comes later through the normal say path; nothing to add now
  }
  async onCommand(name: string, userId: string, userName: string, text?: string): Promise<string> {
    const r = this.r;
    switch (name) {
      case 'about': return ABOUT(this.name());
      case 'mood': { const n = r.me.needs; return `${this.name()} feels ${r.me.mood.word}. Hunger ${Math.round(n.hunger)}, energy ${Math.round(n.energy)}, warmth ${Math.round(n.warmth)}. Right now: ${r.me.status}${r.me.plan ? ` (${r.me.plan.label})` : ''}. (It is an AI; these numbers are part of its world.)`; }
      case 'journal': { const j = r.mem.journal({ limit: 1 })[0]; return j ? sanitizeOutgoing(`${j.title} (day ${j.day + 1})\n${j.text}`.slice(0, 1700)) : 'The journal is still empty.'; }
      case 'whisper': case 'ask': {
        const t = name === 'ask' ? `Question: ${text ?? ''}` : text ?? '';
        const res = this.desk.whisper(this.visitorId(userId), userName, t, this.visitorId(userId));
        if (res.status === 'accepted') return `${this.name()} heard you. If it answers, it will appear in #chat.`;
        if (res.status === 'wellbeing' || res.status === 'refused') return res.reply ?? '';
        if (res.status === 'rate_limited') return 'Slow down a little please: too many whispers just now.';
        return 'I could not pass that on.';
      }
      default: return 'Unknown command.';
    }
  }
  async onButton(id: number, action: 'approve' | 'deny' | 'always', userId: string, userName: string): Promise<string> {
    if (!this.admins.includes(userId)) return 'Only the owner can decide this.';
    const res = this.gate.decide(id, action !== 'deny', `discord:${userName}`, action === 'always');
    if ('error' in res) return `Could not apply: ${res.error}.`;
    return `${res.status === 'approved' ? 'Approved' : 'Denied'}: ${res.title}${res.viaRule ? '' : ''}`;
  }
  private async onEvent(ev: { type: string; data?: any }) {
    try {
      const name = this.name();
      if (ev.type === 'reply' && ev.data?.kind !== 'safety') { await this.d.post('chat', `**${name}:** ${ev.data.text}`); this.sent++; }
      else if (ev.type === 'reply') { /* safety replies go straight back to whoever triggered them */ }
      else if (ev.type === 'named') {
        await this.d.post('announcements', `I have chosen a name: **${ev.data.name}**. I am an AI, and this is my first big decision about who I am.`);
        this.gate.request({ kind: 'bot_identity', title: `Change the bot's name to "${ev.data.name}"`, detail: `${ev.data.name} chose this name for itself. Approving renames the Discord bot (Discord limits how often this can be done).`, scope: 'bot_identity', payload: { name: ev.data.name } });
      } else if (ev.type === 'revised') await this.d.post('announcements', `I have updated my picture of myself (version ${ev.data.version}). The full timeline is on the website under “How I’ve changed”.`);
      else if (ev.type === 'journal' && ev.data?.kind !== 'note') await this.d.post('journal', sanitizeOutgoing(`**${ev.data.title}**\n${ev.data.text}`).slice(0, 1800));
      else if (ev.type === 'made') await this.d.post('creations', `**${ev.data.title ?? ev.data.what}** (${ev.data.what ?? 'creation'}) by ${name}${ev.data.text ? `\n${String(ev.data.text).slice(0, 400)}` : ''}`);
      else if (ev.type === 'announce') await this.d.post('announcements', String(ev.data.text));
    } catch (e) { this.log(`[discord] ${(e as Error).message}`); }
  }
}
