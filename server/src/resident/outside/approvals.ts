import type { Memory } from '../memory.js';

export type ApprovalKind = 'create_account' | 'spend' | 'bot_identity' | 'listing' | 'computer_task' | 'workstation' | 'draft' | 'other';
export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';
export interface Approval {
  id: number; kind: ApprovalKind; title: string; detail: string; /** key used by "always allow", e.g. the site name */ scope: string;
  cents?: number; payload: Record<string, unknown>;
  status: ApprovalStatus; createdAt: number; expiresAt: number; decidedAt?: number; decidedBy?: string; viaRule?: boolean;
}
export interface Rule { kind: ApprovalKind; scope: string; maxCents?: number; createdAt: number; by: string }

export const APPROVAL_TTL_MS = 24 * 3_600_000;
/** Kinds that can never be pre-approved by an "Always allow" rule: a person must look at each one. */
export const NEVER_ALWAYS: ApprovalKind[] = ['spend'];

/**
 * The approval gate: the Resident asks, a person decides (one tap). Requests expire after 24h.
 * "Always allow" rules cover a kind + scope (for example account creation on one named site); money is never auto-approved
 * unless the rule carries an explicit small cap.
 */
export class ApprovalGate {
  items: Approval[] = [];
  rules: Rule[] = [];
  private seq = 1;
  private subs: Array<(a: Approval, change: 'new' | 'decided') => void> = [];
  /** the owner's tool policy: 'approve' = the owner allowed this kind to happen on its own, 'deny' = switched off, null = ask a person */
  autoPolicy: ((kind: ApprovalKind) => 'approve' | 'deny' | null) | null = null;
  constructor(private mem: Memory, private now: () => number = Date.now, private ttl = APPROVAL_TTL_MS) {
    const j = mem.loadState<{ items: Approval[]; rules: Rule[]; seq: number }>('approvals');
    if (j) { this.items = j.items ?? []; this.rules = j.rules ?? []; this.seq = j.seq ?? 1; }
  }
  private save() { this.mem.saveState('approvals', { items: this.items.slice(-300), rules: this.rules, seq: this.seq }, 0); }
  subscribe(fn: (a: Approval, change: 'new' | 'decided') => void) { this.subs.push(fn); }
  private fire(a: Approval, change: 'new' | 'decided') { for (const s of this.subs) { try { s(a, change); } catch { /* ignore */ } } }

  /** Ask for approval. Returns immediately; if a standing rule covers it, the request is approved on the spot. */
  request(i: { kind: ApprovalKind; title: string; detail: string; scope?: string; cents?: number; payload?: Record<string, unknown> }): Approval {
    this.expire();
    const scope = (i.scope ?? '').toLowerCase().slice(0, 80);
    const dupe = this.items.find((x) => x.status === 'pending' && x.kind === i.kind && x.scope === scope && x.title === i.title);
    if (dupe) return dupe;
    const t = this.now();
    const a: Approval = { id: this.seq++, kind: i.kind, title: i.title.slice(0, 140), detail: i.detail.slice(0, 600), scope, cents: i.cents, payload: i.payload ?? {}, status: 'pending', createdAt: t, expiresAt: t + this.ttl };
    const rule = this.rules.find((r) => r.kind === a.kind && r.scope === a.scope && (a.cents === undefined || (r.maxCents !== undefined && a.cents <= r.maxCents)));
    this.items.push(a);
    this.fire(a, 'new');
    const pol = rule ? null : this.autoPolicy?.(a.kind) ?? null;
    if (rule) { a.status = 'approved'; a.decidedAt = t; a.decidedBy = 'always-allow rule'; a.viaRule = true; this.fire(a, 'decided'); }
    else if (pol) { a.status = pol === 'approve' ? 'approved' : 'denied'; a.decidedAt = t; a.decidedBy = pol === 'approve' ? 'auto (owner policy)' : 'switched off (owner policy)'; a.viaRule = true; this.fire(a, 'decided'); }
    this.save();
    return a;
  }
  get(id: number): Approval | undefined { this.expire(); return this.items.find((x) => x.id === id); }
  pending(): Approval[] { this.expire(); return this.items.filter((x) => x.status === 'pending'); }
  recent(n = 40): Approval[] { this.expire(); return this.items.slice(-n).reverse(); }

  expire() {
    const t = this.now(); let changed = false;
    for (const a of this.items) if (a.status === 'pending' && a.expiresAt <= t) { a.status = 'expired'; a.decidedAt = t; changed = true; this.fire(a, 'decided'); }
    if (changed) this.save();
  }

  decide(id: number, approve: boolean, by: string, always = false, maxCents?: number): Approval | { error: string } {
    this.expire();
    const a = this.items.find((x) => x.id === id);
    if (!a) return { error: 'unknown request' };
    if (a.status !== 'pending') return { error: `already ${a.status}` };
    a.status = approve ? 'approved' : 'denied'; a.decidedAt = this.now(); a.decidedBy = by.slice(0, 40);
    // an action on the Resident's computer is approved one at a time: there are no standing rules for it
    if (approve && always && a.scope && a.kind !== 'workstation' && a.kind !== 'draft') {
      if (NEVER_ALWAYS.includes(a.kind) && !(maxCents && maxCents > 0)) { /* money needs an explicit cap; otherwise the rule is not made */ }
      else if (!this.rules.some((r) => r.kind === a.kind && r.scope === a.scope)) this.rules.push({ kind: a.kind, scope: a.scope, maxCents: NEVER_ALWAYS.includes(a.kind) ? maxCents : undefined, createdAt: this.now(), by: a.decidedBy });
    }
    this.save();
    this.fire(a, 'decided');
    return a;
  }
  removeRule(kind: ApprovalKind, scope: string) { this.rules = this.rules.filter((r) => !(r.kind === kind && r.scope === scope)); this.save(); }
}
