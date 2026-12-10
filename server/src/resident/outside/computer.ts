import { checkTask, checkPageText, type ComputerTask, type Verdict } from './hardno.js';
import type { Vault } from './vault.js';

export interface ComputerResult { ok: boolean; needsHuman?: boolean; reason?: string; pageText?: string; steps: number; created?: { handle: string; secretId?: number } }

/**
 * The "computer": a sandboxed browser on a SEPARATE machine, reached over HTTP. The Resident never gets a shell.
 * Every task is screened by the hard no's before it is sent, and again by the worker.
 */
export interface ComputerGateway {
  name: string;
  enabled: boolean;
  run(task: ComputerTask, secrets: (id: number) => string | null): Promise<ComputerResult>;
}

/** A pretend internet for tests. `forum.example.org` lets anyone sign up; `shield.example.org` shows a CAPTCHA. */
export class FakeComputer implements ComputerGateway {
  name = 'fake'; enabled = true;
  log: string[] = [];
  accounts: Array<{ site: string; handle: string; password: string }> = [];
  async run(task: ComputerTask, secrets: (id: number) => string | null): Promise<ComputerResult> {
    const v: Verdict = checkTask(task);
    if (!v.ok) return { ok: false, reason: v.reason, needsHuman: v.needsHuman, steps: 0 };
    let n = 0, handle = '', password = '';
    for (const s of task.steps) {
      n++; this.log.push(`${s.do} ${s.url ?? s.target ?? ''}`);
      if (s.do === 'goto' && /shield\.example\.org/.test(s.url ?? '')) { const pv = checkPageText('Please complete the reCAPTCHA to continue'); return { ok: false, reason: pv.reason, needsHuman: true, steps: n }; }
      if (s.do === 'type' && /user|handle|name/i.test(s.target ?? '')) handle = s.text ?? '';
      if (s.do === 'type' && s.secretId !== undefined) password = secrets(s.secretId) ?? '';
    }
    if (task.purpose.startsWith('create account') && handle && password) { this.accounts.push({ site: task.site, handle, password }); return { ok: true, steps: n, pageText: 'Welcome! Your account is ready.', created: { handle } }; }
    return { ok: true, steps: n, pageText: 'Page loaded.' };
  }
}

/** Talks to the worker (server/src/resident/computer-worker.ts) over HTTP with a shared token. Off unless RESIDENT_COMPUTER_URL is set. */
export class RemoteComputer implements ComputerGateway {
  name = 'remote'; enabled = true;
  constructor(private url: string, private token: string, private fetchImpl: typeof fetch = fetch) {}
  async run(task: ComputerTask, secrets: (id: number) => string | null): Promise<ComputerResult> {
    const v = checkTask(task);
    if (!v.ok) return { ok: false, reason: v.reason, needsHuman: v.needsHuman, steps: 0 };
    // secrets are resolved here and sent only to the worker, never logged or shown
    const steps = task.steps.map((s) => (s.secretId !== undefined ? { ...s, text: secrets(s.secretId) ?? '', secretId: undefined } : s));
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 90_000);
    try {
      const res = await this.fetchImpl(this.url.replace(/\/$/, '') + '/run', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${this.token}` }, body: JSON.stringify({ ...task, steps }) });
      if (!res.ok) return { ok: false, reason: `the computer answered ${res.status}`, steps: 0 };
      return (await res.json()) as ComputerResult;
    } catch (e) { return { ok: false, reason: `could not reach the computer (${(e as Error).message})`, steps: 0 }; }
    finally { clearTimeout(timer); }
  }
}

export function makeComputer(env: NodeJS.ProcessEnv, log: (s: string) => void = console.log): ComputerGateway | null {
  if (env.RESIDENT_COMPUTER === 'fake') return new FakeComputer();
  if (env.RESIDENT_COMPUTER_URL) {
    if (!env.RESIDENT_COMPUTER_TOKEN) { log('[resident] the computer is off: RESIDENT_COMPUTER_URL is set but RESIDENT_COMPUTER_TOKEN is missing.'); return null; }
    return new RemoteComputer(env.RESIDENT_COMPUTER_URL, env.RESIDENT_COMPUTER_TOKEN);
  }
  return null;
}
void (null as unknown as Vault);
