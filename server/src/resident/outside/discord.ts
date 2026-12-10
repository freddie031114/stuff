import type { Approval } from './approvals.js';

export type ChannelName = 'chat' | 'journal' | 'creations' | 'announcements' | 'admin-approvals';
export const CHANNELS: ChannelName[] = ['chat', 'journal', 'creations', 'announcements', 'admin-approvals'];

export interface IncomingMessage { channel: ChannelName; userId: string; userName: string; text: string; isBot?: boolean }
export interface IncomingCommand { name: 'about' | 'whisper' | 'ask' | 'journal' | 'mood'; userId: string; userName: string; text?: string }
export interface IncomingButton { approvalId: number; action: 'approve' | 'deny' | 'always'; userId: string; userName: string }
export interface DiscordHandlers {
  onMessage(m: IncomingMessage): Promise<string | void> | string | void;
  onCommand(c: IncomingCommand): Promise<string> | string;
  onButton(b: IncomingButton): Promise<string> | string;
}

/** Everything the Resident needs from Discord, and nothing else. The real thing (discord.js) and the fake share this. */
export interface DiscordGateway {
  name: string;
  enabled: boolean;
  start(h: DiscordHandlers): Promise<void>;
  stop(): Promise<void>;
  post(channel: ChannelName, text: string): Promise<void>;
  /** Post an approval card with one-tap Approve / Deny / Always allow buttons. */
  postApproval(a: Approval): Promise<void>;
  setBotIdentity(i: { name?: string; avatarUrl?: string }): Promise<string>;
}

export class FakeDiscord implements DiscordGateway {
  name = 'fake'; enabled = true;
  posts: Array<{ channel: ChannelName; text: string }> = [];
  cards: Approval[] = [];
  identity: { name?: string; avatarUrl?: string } = {};
  private h!: DiscordHandlers;
  async start(h: DiscordHandlers) { this.h = h; }
  async stop() { /* nothing */ }
  async post(channel: ChannelName, text: string) { this.posts.push({ channel, text }); }
  async postApproval(a: Approval) { this.cards.push(a); this.posts.push({ channel: 'admin-approvals', text: `${a.title}\n${a.detail}` }); }
  async setBotIdentity(i: { name?: string; avatarUrl?: string }) { this.identity = { ...this.identity, ...i }; return 'ok'; }
  // test helpers
  say(channel: ChannelName, userId: string, userName: string, text: string) { return this.h.onMessage({ channel, userId, userName, text }); }
  command(name: IncomingCommand['name'], userId: string, userName: string, text?: string) { return this.h.onCommand({ name, userId, userName, text }); }
  tap(approvalId: number, action: IncomingButton['action'], userId: string, userName = 'owner') { return this.h.onButton({ approvalId, action, userId, userName }); }
  last(channel: ChannelName) { return [...this.posts].reverse().find((p) => p.channel === channel)?.text; }
}

/** The real gateway, using discord.js. Loaded only when a token exists, so a missing package or token never crashes the Resident. */
export class DiscordJsGateway implements DiscordGateway {
  name = 'discord.js'; enabled = true;
  private client: any; private guild: any; private chans = new Map<ChannelName, any>();
  constructor(private token: string, private guildId: string, private log: (s: string) => void = console.log) {}
  async start(h: DiscordHandlers) {
    const D: any = await import('discord.js');
    const { Client, GatewayIntentBits, Events, ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, ChannelType } = D;
    this.client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
    await this.client.login(this.token);
    this.guild = await this.client.guilds.fetch(this.guildId);
    const all = await this.guild.channels.fetch();
    for (const n of CHANNELS) {
      let c = all.find((x: any) => x?.name === n);
      if (!c) { try { c = await this.guild.channels.create({ name: n, type: ChannelType.GuildText, permissionOverwrites: n === 'admin-approvals' ? [{ id: this.guild.roles.everyone.id, deny: ['ViewChannel'] }] : undefined }); } catch { this.log(`[discord] could not create #${n}; create it by hand (see SETUP_FOR_HUMAN.md)`); } }
      if (c) this.chans.set(n, c);
    }
    const cmds = [
      new SlashCommandBuilder().setName('about').setDescription('Who is the Resident?'),
      new SlashCommandBuilder().setName('whisper').setDescription('Whisper something to the Resident').addStringOption((o: any) => o.setName('text').setDescription('What to whisper').setRequired(true).setMaxLength(400)),
      new SlashCommandBuilder().setName('ask').setDescription('Ask the Resident a question').addStringOption((o: any) => o.setName('question').setDescription('Your question').setRequired(true).setMaxLength(300)),
      new SlashCommandBuilder().setName('journal').setDescription('Read the latest journal entry'),
      new SlashCommandBuilder().setName('mood').setDescription('How is the Resident feeling?'),
    ].map((c: any) => c.toJSON());
    await this.guild.commands.set(cmds);
    this.client.on(Events.MessageCreate, async (m: any) => {
      if (m.author?.bot || m.guildId !== this.guildId) return;
      const ch = [...this.chans.entries()].find(([, c]) => c.id === m.channelId)?.[0];
      if (ch !== 'chat') return;
      const reply = await h.onMessage({ channel: ch, userId: m.author.id, userName: m.member?.displayName ?? m.author.username, text: String(m.content ?? '') });
      if (reply) await m.reply({ content: String(reply).slice(0, 1900), allowedMentions: { parse: [] } }).catch(() => {});
    });
    this.client.on(Events.InteractionCreate, async (i: any) => {
      try {
        if (i.isChatInputCommand?.()) {
          const text = i.options.getString('text') ?? i.options.getString('question') ?? undefined;
          await i.deferReply();
          const out = await h.onCommand({ name: i.commandName, userId: i.user.id, userName: i.member?.displayName ?? i.user.username, text });
          await i.editReply({ content: String(out).slice(0, 1900), allowedMentions: { parse: [] } });
        } else if (i.isButton?.()) {
          const [kind, id, action] = String(i.customId).split(':');
          if (kind !== 'appr') return;
          const out = await h.onButton({ approvalId: Number(id), action: action as any, userId: i.user.id, userName: i.user.username });
          await i.update({ content: String(out).slice(0, 1900), components: [] });
        }
      } catch (e) { this.log(`[discord] interaction error: ${(e as Error).message}`); }
    });
    this.log(`[discord] connected as ${this.client.user?.tag}`);
    void ActionRowBuilder; void ButtonBuilder; void ButtonStyle;
  }
  async stop() { try { await this.client?.destroy(); } catch { /* ignore */ } }
  async post(channel: ChannelName, text: string) { const c = this.chans.get(channel); if (c) await c.send({ content: text.slice(0, 1900), allowedMentions: { parse: [] } }).catch((e: Error) => this.log(`[discord] post failed: ${e.message}`)); }
  async postApproval(a: Approval) {
    const c = this.chans.get('admin-approvals'); if (!c) return;
    const D: any = await import('discord.js');
    const row = new D.ActionRowBuilder().addComponents(
      new D.ButtonBuilder().setCustomId(`appr:${a.id}:approve`).setLabel('Approve').setStyle(D.ButtonStyle.Success),
      new D.ButtonBuilder().setCustomId(`appr:${a.id}:deny`).setLabel('Deny').setStyle(D.ButtonStyle.Danger),
      ...(a.scope && a.kind !== 'spend' ? [new D.ButtonBuilder().setCustomId(`appr:${a.id}:always`).setLabel('Always allow').setStyle(D.ButtonStyle.Secondary)] : []),
    );
    await c.send({ content: `**${a.title}**\n${a.detail}\n_Expires in 24 hours._`.slice(0, 1900), components: [row], allowedMentions: { parse: [] } }).catch(() => {});
  }
  async setBotIdentity(i: { name?: string; avatarUrl?: string }) {
    if (i.name) await this.client.user.setUsername(i.name.slice(0, 32));
    if (i.avatarUrl) await this.client.user.setAvatar(i.avatarUrl);
    return 'ok';
  }
}

export function makeDiscord(env: NodeJS.ProcessEnv, log: (s: string) => void = console.log): DiscordGateway | null {
  if (env.RESIDENT_DISCORD === 'fake') return new FakeDiscord();
  if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) { if (env.DISCORD_BOT_TOKEN || env.DISCORD_GUILD_ID) log('[resident] Discord is off: both DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are needed.'); return null; }
  return new DiscordJsGateway(env.DISCORD_BOT_TOKEN, env.DISCORD_GUILD_ID, log);
}
