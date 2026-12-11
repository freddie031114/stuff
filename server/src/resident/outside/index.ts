import type { Resident } from '../resident.js';
import type { VisitorDesk } from '../visitors.js';
import type { Action } from '../actions.js';
import { ApprovalGate } from './approvals.js';
import { Vault } from './vault.js';
import { makeWeb } from './web.js';
import { Learner } from './learn.js';
import { makeComputer, type ComputerGateway } from './computer.js';
import { makeMail, type MailGateway } from './mail.js';
import { Accounts } from './accounts.js';
import { WorkstationComputer } from './wscomputer.js';
import { Wallet } from './wallet.js';
import { makePayments, type PaymentGateway } from './payments.js';
import { Shop } from './shop.js';
import { Spending } from './spending.js';
import { makeDiscord, type DiscordGateway } from './discord.js';
import { DiscordBridge } from './discordBridge.js';
import { Tools } from './tools.js';
import { makeRealWeather, type RealWeather } from './weather.js';
import { Workstation, RemoteWorkstation, WorkstationWeb } from '../workstation/client.js';

export interface OutsideHints { sell?: string; account?: string; spend?: { item: string; aud: number; why: string } }

/**
 * Everything outside the world, behind interfaces, each one OFF unless its configuration exists and each one gated by a
 * person's approval where it matters. One kill switch turns the whole thing off at once.
 */
export class Outside {
  gate: ApprovalGate; vault: Vault; wallet: Wallet; accounts: Accounts; shop: Shop; spending: Spending;
  computer: ComputerGateway | null; mail: MailGateway | null; payments: PaymentGateway | null; discord: DiscordGateway | null; bridge: DiscordBridge | null = null;
  learner: Learner | null = null;
  workstation: Workstation | null = null;
  private wsTimer: NodeJS.Timeout | null = null;
  weather: RealWeather | null = null;
  notes: string[] = [];
  tools: Tools;
  constructor(public r: Resident, public desk: VisitorDesk, public env: NodeJS.ProcessEnv = process.env, private log: (s: string) => void = console.log) {
    this.gate = new ApprovalGate(r.mem);
    this.tools = new Tools(r.mem, env);
    this.gate.autoPolicy = (k) => this.tools.decide(k);
    this.gate.subscribe((a, change) => {
      if (change === 'new' && a.status === 'pending') void r.alerts?.approval(a.title, a.id);
      if (change === 'decided' && a.viaRule) this.tools.log(({ create_account: 'create_account', bot_identity: 'create_account', computer_task: 'web_interact', workstation: 'computer', draft: 'computer', listing: 'post_external', spend: 'spend', other: 'web_interact' } as const)[a.kind], a.title, a.status === 'approved' ? 'done' : 'blocked');
    });
    this.vault = new Vault(r.mem, env.RESIDENT_VAULT_KEY);
    this.wallet = new Wallet(r.mem, r.cfg.allowBonus);
    this.computer = makeComputer(env, log);
    this.mail = makeMail(env);
    this.payments = makePayments(env, log);
    this.discord = makeDiscord(env, log);
    const web = makeWeb(r.cfg.webMode, env, log);
    if (web) { this.learner = new Learner(r, web, (s) => this.notes.push(s)); r.learner = this.learner; }
    if (this.computer && !this.vault.enabled) log('[resident] the computer is on but RESIDENT_VAULT_KEY (12+ characters) is missing: it cannot make accounts.');
    this.accounts = new Accounts(r, this.gate, this.computer, this.vault, this.mail);
    this.shop = new Shop(r, this.gate, this.wallet, this.payments);
    this.spending = new Spending(r, this.gate, this.wallet);
    this.weather = makeRealWeather(r, env, log);
    const wsUrl = env.RESIDENT_WORKSTATION_URL, wsToken = env.RESIDENT_WORKSTATION_TOKEN;
    if (wsUrl && wsToken && wsToken.length >= 16) { this.workstation = new Workstation(r, this.gate, this.tools, new RemoteWorkstation(wsUrl, wsToken)); r.workstation = this.workstation; delete env.RESIDENT_WORKSTATION_TOKEN; if (!this.computer) { this.computer = new WorkstationComputer(this.workstation.gateway, () => !!this.workstation && !this.workstation.frozen && !r.killed); this.accounts.computer = this.computer; } this.learner = new Learner(r, new WorkstationWeb(this.workstation) as any, (s) => this.notes.push(s)); r.learner = this.learner; }
    r.killed = !!r.mem.loadState<boolean>('killed');
    r.outside = this;
    r.listeners.push((ev) => { if (ev.type === 'reflected') void this.nightly(); });
  }
  async start() {
    this.weather?.start();
    if (this.workstation) { const ws = this.workstation; void ws.refreshState(); this.wsTimer = setInterval(() => void ws.refreshState(), 20_000); this.wsTimer.unref?.(); if (this.killed) void ws.freeze(true); }
    if (this.discord) {
      this.bridge = new DiscordBridge(this.r, this.desk, this.gate, this.discord, (this.env.DISCORD_ADMIN_USER_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean), this.log);
      try { await this.bridge.start(); } catch (e) { this.log(`[resident] Discord failed to start and is off: ${(e as Error).message}`); this.bridge = null; }
    }
  }
  async stop() { if (this.wsTimer) clearInterval(this.wsTimer); this.weather?.stop(); await this.discord?.stop(); }

  /** The big red button. Nothing leaves the world until it is lifted from the panel. */
  kill(on: boolean, by = 'owner') {
    this.r.killed = on; this.r.mem.saveState('killed', on, this.r.engine.tick);
    this.r.mem.addJournal({ day: this.r.engine.time.day, tick: this.r.engine.tick, kind: 'note', title: on ? 'Outside switched off' : 'Outside switched back on', text: on ? `The owner (${by}) switched off everything outside the world: the web, the computer, accounts, selling and spending. I am on my own again.` : 'The owner switched the outside world back on.' });
    for (const a of this.gate.pending()) if (on) this.gate.decide(a.id, false, `kill switch (${by})`);
    if (this.workstation) { this.workstation.queue.length = 0; void this.workstation.freeze(on); }
  }
  get killed() { return this.r.killed; }

  hints(): OutsideHints {
    const h: OutsideHints = {}; const e = this.r.engine;
    if (this.killed) return h;
    if (this.shop.available && !this.shop.listings.some((l) => l.status === 'pending')) {
      const c = [...e.state.creations].reverse().find((x) => ['poem', 'song', 'drawing', 'story'].includes(x.kind) && x.quality >= 25 && !this.shop.listings.some((l) => l.creationId === x.id));
      if (c && e.time.day >= 6) h.sell = c.title;
    }
    if (this.accounts.available && this.computer?.name === 'fake' && e.time.day >= 5 && !this.accounts.items.length) h.account = 'forum.example.org';
    if (this.wallet.balance() >= 500 && !this.gate.pending().some((a) => a.kind === 'spend')) h.spend = { item: 'a set of better drawing inks', aud: 5, why: 'my drawings sell, and better materials would help me make better ones' };
    return h;
  }
  /** Handle the three outside actions. Always answers in plain words the Resident can learn from. */
  act(a: Action): { ok: boolean; why?: string } {
    if (this.killed) return { ok: false, why: 'everything outside is switched off right now.' };
    if (a.type === 'request_account') return this.accounts.request(a.site, a.why, a.handle ?? (this.r.me.name ?? 'resident').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20));
    if (a.type === 'list_for_sale') return this.shop.propose(a.title, a.price_aud);
    if (a.type === 'request_spend') return this.spending.request(a.item, a.aud, a.why);
    return { ok: false, why: 'unknown' };
  }
  async nightly() {
    try {
      await this.shop.poll();
      const rec = this.wallet.reconcile(this.payments ? await this.payments.sales() : null);
      if (!rec.ok) { this.r.mem.addJournal({ day: this.r.engine.time.day, tick: this.r.engine.tick, kind: 'admin', title: 'Wallet reconciliation FAILED', text: rec.problems.join('\n') }); this.log(`[resident] WALLET RECONCILIATION FAILED: ${rec.problems.join('; ')}`); }
      this.gate.expire();
    } catch (e) { this.log(`[resident] nightly outside tasks failed: ${(e as Error).message}`); }
  }
  status() {
    return {
      killed: this.killed, web: this.learner ? 'on' : 'off', workstation: this.workstation ? (this.workstation.last?.mode ?? 'connecting') : 'off', computer: this.computer?.name ?? 'off', vault: this.vault.enabled, mail: this.mail?.name ?? 'off', payments: this.payments?.name ?? 'off', discord: this.discord ? (this.bridge ? 'connected' : 'configured') : 'off',
      pendingApprovals: this.gate.pending().length, tools: Object.fromEntries(Object.entries(this.tools.policy)), balanceCents: this.wallet.balance(), rules: this.gate.rules.length,
    };
  }
}
