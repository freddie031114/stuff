/** A mailbox the Resident may read for sign-up confirmations. Read-only; real IMAP is not built yet (see PROGRESS.md). */
export interface MailMessage { from: string; subject: string; body: string; receivedAt: number }
export interface MailGateway {
  name: string; enabled: boolean; address: string;
  /** newest-first messages mentioning a site */
  find(site: string): Promise<MailMessage[]>;
}
export class FakeMail implements MailGateway {
  name = 'fake'; enabled = true; address = 'resident@mail.example.org';
  inbox: MailMessage[] = [];
  deliver(from: string, subject: string, body: string) { this.inbox.unshift({ from, subject, body, receivedAt: Date.now() }); }
  async find(site: string) { return this.inbox.filter((m) => (m.from + m.subject + m.body).toLowerCase().includes(site.toLowerCase())); }
}
/** Pull a confirmation link out of an email. Only https links on the same site are accepted. */
export function confirmationLink(msg: MailMessage, site: string): string | null {
  const m = msg.body.match(/https:\/\/[^\s<>"')]+/g) ?? [];
  const host = site.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
  return m.find((u) => { try { const h = new URL(u).hostname.toLowerCase(); return (h === host || h.endsWith('.' + host)) && /confirm|verify|activate/i.test(u); } catch { return false; } }) ?? null;
}
export function makeMail(env: NodeJS.ProcessEnv): MailGateway | null { return env.RESIDENT_MAIL === 'fake' ? new FakeMail() : null; }
