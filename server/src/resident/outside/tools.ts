import type { Memory } from '../memory.js';
import type { ApprovalKind } from './approvals.js';

/**
 * What the Resident may do on its own and what needs a person. The owner chose:
 *  - automatic: search and read the web, write its own journal, publish to its own blog, create accounts, interact with sites
 *  - needs a tap: spending money (only money it has earned), and anything the owner switches to "ask"
 * Each tool can be set to auto | ask | off from the owner panel. The hard no's (hardno.ts) and the kill switch apply to ALL of it, always.
 * Everything done automatically is written to an activity log so nothing happens out of sight.
 */
export type ToolId = 'web_search' | 'web_fetch' | 'journal' | 'publish' | 'create_account' | 'web_interact' | 'post_external' | 'spend' | 'computer';
export type ToolMode = 'auto' | 'ask' | 'off';
export const TOOL_INFO: Record<ToolId, { label: string; help: string; locked?: ToolMode }> = {
  web_search: { label: 'Search the web', help: 'Look things up (no login, text only).' },
  web_fetch: { label: 'Read web pages', help: 'Read a page it found. Text only; never downloads or runs anything.' },
  journal: { label: 'Write its own journal', help: 'Private notes and public entries on its own site.' },
  publish: { label: 'Publish to its own blog', help: 'Public posts on its blog, always labelled as written by an AI.' },
  create_account: { label: 'Create accounts', help: 'Sign up on sites as itself, an AI, never as a person. No CAPTCHA tricks, no fake verification.' },
  web_interact: { label: 'Interact with websites', help: 'Click and type in a sandboxed browser, within the hard no\'s.' },
  post_external: { label: 'Post on other sites', help: 'Post publicly as itself on sites it has an account on; always disclosed as an AI.' },
  computer: { label: 'Its own computer', help: 'Open and read web pages on its sandboxed computer (never your accounts). Submitting, posting and buying always wait for your tap.' },
  spend: { label: 'Spend money', help: 'Only money it earned from sales, and every purchase needs your tap.', locked: 'ask' },
};
/** tools that happen inside the Resident's own process: they can be on or off, not 'ask' */
export const INWORLD = new Set<ToolId>(['web_search', 'web_fetch', 'journal', 'publish', 'computer']);
export const DEFAULT_POLICY: Record<ToolId, ToolMode> = { web_search: 'auto', web_fetch: 'auto', journal: 'auto', publish: 'auto', create_account: 'auto', web_interact: 'auto', post_external: 'auto', spend: 'ask', computer: 'auto' };
/** which approval kinds belong to which tool */
export const KIND_TOOL: Record<ApprovalKind, ToolId | null> = { create_account: 'create_account', bot_identity: 'create_account', computer_task: 'web_interact', workstation: null, draft: null, listing: null, spend: 'spend', other: null };

export interface ToolLogEntry { at: number; tool: ToolId; what: string; outcome: 'done' | 'asked' | 'blocked' | 'failed'; }

export class Tools {
  policy: Record<ToolId, ToolMode>;
  logs: ToolLogEntry[];
  constructor(private mem: Memory, env: NodeJS.ProcessEnv = process.env, private now: () => number = Date.now) {
    const saved = mem.loadState<Partial<Record<ToolId, ToolMode>>>('toolpolicy') ?? {};
    this.policy = { ...DEFAULT_POLICY };
    for (const k of Object.keys(DEFAULT_POLICY) as ToolId[]) { const m = saved[k]; if (m === 'auto' || m === 'ask' || m === 'off') this.policy[k] = m; }
    // spending can never be automatic
    this.policy.spend = this.policy.spend === 'off' ? 'off' : 'ask';
    // an environment override can only make things stricter, e.g. RESIDENT_TOOLS_OFF=create_account,post_external
    for (const t of (env.RESIDENT_TOOLS_OFF ?? '').split(',').map((s) => s.trim())) if (t in DEFAULT_POLICY) this.policy[t as ToolId] = 'off';
    this.logs = mem.loadState<ToolLogEntry[]>('toollog') ?? [];
  }
  mode(t: ToolId): ToolMode { return this.policy[t]; }
  set(t: ToolId, m: ToolMode): boolean {
    if (!(t in DEFAULT_POLICY) || !['auto', 'ask', 'off'].includes(m)) return false;
    if (t === 'spend' && m === 'auto') return false;
    if (INWORLD.has(t) && m === 'ask') return false;
    this.policy[t] = m; this.mem.saveState('toolpolicy', this.policy, 0); return true;
  }
  log(tool: ToolId, what: string, outcome: ToolLogEntry['outcome'] = 'done') {
    this.logs.push({ at: this.now(), tool, what: what.replace(/\s+/g, ' ').slice(0, 160), outcome }); if (this.logs.length > 300) this.logs.splice(0, this.logs.length - 300);
    this.mem.saveState('toollog', this.logs, 0);
  }
  recent(n = 60) { return this.logs.slice(-n).reverse(); }
  view() { return (Object.keys(DEFAULT_POLICY) as ToolId[]).map((id) => ({ id, ...TOOL_INFO[id], mode: this.policy[id], modes: id === 'spend' ? ['ask', 'off'] : INWORLD.has(id) ? ['auto', 'off'] : ['auto', 'ask', 'off'] })); }
  /** the decision the approval gate should make for a new request of this kind, or null = leave it for a person */
  decide(kind: ApprovalKind): 'approve' | 'deny' | null {
    const t = KIND_TOOL[kind]; if (!t) return null;
    const m = this.policy[t];
    return m === 'off' ? 'deny' : m === 'auto' && t !== 'spend' ? 'approve' : null;
  }
}
