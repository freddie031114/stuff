import type { ComputerGateway, ComputerResult } from './computer.js';
import { checkPageText, checkTask, type ComputerTask } from './hardno.js';
import type { WsAction, WsResult } from '../workstation/types.js';

/**
 * The account-making "computer" on top of the Resident's own browser (the workstation). It only ever runs a task that already passed
 * `checkTask` AND was approved by the owner as an account proposal (site, purpose and the AI-disclosing handle are in the approval).
 * It never solves a CAPTCHA, phone check, payment or "prove you are human" page: it stops and reports needsHuman.
 * Passwords arrive from the encrypted vault only for the `type` step and are never logged or returned.
 */
export class WorkstationComputer implements ComputerGateway {
  name = 'workstation';
  constructor(private gw: { act(a: WsAction): Promise<WsResult> }, private allowed: () => boolean = () => true) {}
  get enabled() { return this.allowed(); }

  async run(task: ComputerTask, secrets: (id: number) => string | null): Promise<ComputerResult> {
    const v = checkTask(task);
    if (!v.ok) return { ok: false, reason: v.reason, needsHuman: v.needsHuman, steps: 0 };
    if (!this.allowed()) return { ok: false, reason: 'my computer is switched off', steps: 0 };
    let n = 0, handle = '', last = '';
    const stop = (res: WsResult): ComputerResult | null => {
      const text = res.view?.text ?? '';
      if (text) { last = text; const pv = checkPageText(text); if (!pv.ok) return { ok: false, reason: pv.reason, needsHuman: true, steps: n, pageText: text.slice(0, 400) }; }
      if (!res.ok && !res.needsApproval) return { ok: false, reason: res.error ?? 'the page did not respond', steps: n };
      return null;
    };
    for (const s of task.steps) {
      n++;
      let a: WsAction | null = null;
      if (s.do === 'goto') a = { do: 'open', url: s.url ?? '' };
      else if (s.do === 'type') { const text = s.secretId !== undefined ? secrets(s.secretId) ?? '' : s.text ?? ''; if (/user|handle/i.test(s.target ?? '') && s.secretId === undefined) handle = text; a = { do: 'type', field: s.target ?? '', text, ...(s.secretId !== undefined ? { vault: true } : {}) }; }
      else if (s.do === 'click') a = { do: 'click', text: s.target ?? '' };
      else if (s.do === 'read') a = { do: 'read' };
      else if (s.do === 'wait') continue;
      if (!a) continue;
      let res = await this.gw.act(a);
      // the owner already approved this exact account proposal, so the browser's own "are you sure?" for the final click is answered with its token
      if (res.needsApproval && a.do === 'click' && task.purpose.startsWith('create account')) res = await this.gw.act({ ...a, confirm: res.needsApproval.token });
      const bad = stop(res); if (bad) return bad;
    }
    if (!task.purpose.startsWith('create account')) return { ok: true, steps: n, pageText: last.slice(0, 400) };
    if (/verify your e-?mail|confirm your e-?mail|check your e-?mail|phone number|sms|text message/i.test(last)) return { ok: false, needsHuman: true, reason: 'the site wants an email or phone I do not have', steps: n, pageText: last.slice(0, 400) };
    if (/already (taken|exists|in use)|invalid|is required|error|try again|failed/i.test(last)) return { ok: false, reason: 'the site did not accept it', steps: n, pageText: last.slice(0, 400) };
    return { ok: true, steps: n, pageText: last.slice(0, 400), created: { handle } };
  }
}
