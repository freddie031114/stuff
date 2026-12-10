import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import type { Memory } from '../memory.js';

interface Item { id: number; site: string; label: string; iv: string; tag: string; ct: string; createdAt: number }

/**
 * Encrypted credential vault (AES-256-GCM, key from RESIDENT_VAULT_KEY via scrypt). Secrets never appear in prompts, logs,
 * the API or git; only `reveal` (called by the computer worker bridge) can read one. No key set -> the vault is off.
 */
export class Vault {
  enabled: boolean;
  private key: Buffer | null = null;
  private items: Item[] = [];
  private salt: string;
  private seq = 1;
  constructor(private mem: Memory, passphrase: string | undefined, private now: () => number = Date.now) {
    const j = mem.loadState<{ salt: string; items: Item[]; seq: number }>('vault');
    this.salt = j?.salt ?? randomBytes(16).toString('hex');
    this.items = j?.items ?? []; this.seq = j?.seq ?? 1;
    this.enabled = !!passphrase && passphrase.length >= 12;
    if (this.enabled) this.key = scryptSync(passphrase!, Buffer.from(this.salt, 'hex'), 32);
  }
  private save() { this.mem.saveState('vault', { salt: this.salt, items: this.items, seq: this.seq }, 0); }
  put(site: string, label: string, secret: string): number {
    if (!this.key) throw new Error('vault disabled: set RESIDENT_VAULT_KEY (12+ characters)');
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([c.update(secret, 'utf8'), c.final()]);
    const it: Item = { id: this.seq++, site: site.slice(0, 80), label: label.slice(0, 60), iv: iv.toString('hex'), tag: c.getAuthTag().toString('hex'), ct: ct.toString('hex'), createdAt: this.now() };
    this.items.push(it); this.save();
    return it.id;
  }
  reveal(id: number): string | null {
    if (!this.key) return null;
    const it = this.items.find((x) => x.id === id);
    if (!it) return null;
    try {
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(it.iv, 'hex'));
      d.setAuthTag(Buffer.from(it.tag, 'hex'));
      return Buffer.concat([d.update(Buffer.from(it.ct, 'hex')), d.final()]).toString('utf8');
    } catch { return null; }
  }
  /** Metadata only. */
  list() { return this.items.map((i) => ({ id: i.id, site: i.site, label: i.label, createdAt: i.createdAt })); }
  remove(id: number) { this.items = this.items.filter((i) => i.id !== id); this.save(); }
}
