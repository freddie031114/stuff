import { describe, it, expect } from 'vitest';
import { WorkstationComputer } from '../src/resident/outside/wscomputer';
import { aiHandle } from '../src/resident/outside/accounts';
import { FakeBrowser } from '../src/resident/workstation/browser';
import { isAction } from '../src/resident/workstation/types';
import type { WsAction, WsResult } from '../src/resident/workstation/types';

const view = (text: string) => ({ url: 'https://forum.example.org/signup', title: 't', text, links: [], page: 0, pages: 1, forms: 1 });
const task = (secretId = 7) => ({ purpose: 'create account: read the forum', site: 'forum.example.org', steps: [
  { do: 'goto' as const, url: 'https://forum.example.org/signup' },
  { do: 'type' as const, target: 'username', text: 'wren_ai' },
  { do: 'type' as const, target: 'password', secretId },
  { do: 'click' as const, target: 'sign up' },
] });

describe('account sign-up through the Resident\'s own browser', () => {
  it('handles always say what they are', () => {
    expect(aiHandle('wren')).toBe('wren_ai'); expect(aiHandle('kami_bot')).toBe('kami_bot'); expect(aiHandle('Main')).toBe('Main_ai'); expect(aiHandle('!!')).toBe('resident_ai');
  });
  it('types the vault password only into the form, answers the final approval with its own token because the owner approved the proposal, and never returns the password', async () => {
    const sent: WsAction[] = [];
    const gw = { act: async (a: WsAction): Promise<WsResult> => {
      sent.push(a);
      if (a.do === 'click' && !('confirm' in a && a.confirm)) return { ok: false, needsApproval: { token: 'tok1', kind: 'click', description: 'x', url: 'u' } };
      return { ok: true, view: view(a.do === 'click' ? 'Welcome! Your account has been created.' : 'Sign up form') };
    } };
    const c = new WorkstationComputer(gw);
    const res = await c.run(task(), () => 'S3cret-pass');
    expect(res.ok).toBe(true); expect(res.created?.handle).toBe('wren_ai');
    expect(JSON.stringify(res)).not.toContain('S3cret-pass');
    expect(sent.filter((a) => a.do === 'type' && (a as any).text === 'S3cret-pass')).toHaveLength(1);
    expect(sent.some((a) => a.do === 'click' && (a as any).confirm === 'tok1')).toBe(true);
  });
  it('stops at a CAPTCHA, a phone check or an email wall and creates nothing', async () => {
    for (const wall of ['Please complete the reCAPTCHA to continue', 'Enter your phone number to receive a text message code']) {
      const gw = { act: async (): Promise<WsResult> => ({ ok: true, view: view(wall) }) };
      const res = await new WorkstationComputer(gw).run(task(), () => 'pw');
      expect(res.ok).toBe(false); expect(res.created).toBeUndefined();
    }
    const verify = { act: async (): Promise<WsResult> => ({ ok: true, view: view('Thanks! Please verify your email to finish.') }) };
    const r2 = await new WorkstationComputer(verify).run(task(), () => 'pw');
    expect(r2.ok).toBe(false); expect(r2.needsHuman).toBe(true);
  });
  it('refuses card details and does nothing while the computer is switched off', async () => {
    let calls = 0; const gw = { act: async (): Promise<WsResult> => { calls++; return { ok: true }; } };
    const off = await new WorkstationComputer(gw, () => false).run(task(), () => 'pw');
    expect(off.ok).toBe(false); expect(calls).toBe(0);
    const card = { purpose: 'create account: x', site: 'forum.example.org', steps: [{ do: 'type' as const, target: 'card number', text: '4111 1111 1111 1111' }] };
    expect((await new WorkstationComputer(gw).run(card, () => 'pw')).ok).toBe(false); expect(calls).toBe(0);
  });
  it('the browser refuses to type into a password field unless the vault bridge says so, and the model cannot set that flag', async () => {
    const b = new FakeBrowser();
    await expect(b.type('password', 'x')).rejects.toThrow(/never typed/);
    await expect(b.type('password', 'x', true)).resolves.toBeTruthy();
    expect(isAction({ do: 'type', field: 'password', text: 'x', vault: true })).toBe(true);
    // the model's own action is built field by field in resident.ts and never carries `vault`
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/resident/resident.ts'), 'utf8');
    expect(src).toMatch(/case 'type': return \{ do: 'type', field: a\.field \?\? '', text: a\.text \?\? '' \};/);
  });
});
