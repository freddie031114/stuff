import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { Outside } from '../src/resident/outside/index';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools, DEFAULT_POLICY } from '../src/resident/outside/tools';
import { Memory } from '../src/resident/memory';

const mk = (env: Record<string, string> = {}) => {
  const e = { RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_PAYMENTS: 'fake', ...env } as any;
  const r = new Resident(loadResidentConfig(e)); const o = new Outside(r, new VisitorDesk(r), e, () => {});
  return { r, o };
};

describe('tools policy: automatic vs needs a tap', () => {
  it('defaults: web, journal, blog, accounts, interaction and posting are automatic; spending always asks', () => {
    const t = new Tools(new Memory(':memory:'), {} as any);
    expect(t.policy).toEqual(DEFAULT_POLICY);
    expect(t.decide('create_account')).toBe('approve');
    expect(t.decide('computer_task')).toBe('approve');
    expect(t.decide('spend')).toBeNull();
    expect(t.decide('listing')).toBeNull();
  });
  it('spending can never be made automatic, and in-world tools cannot be "ask"', () => {
    const t = new Tools(new Memory(':memory:'), {} as any);
    expect(t.set('spend', 'auto')).toBe(false);
    expect(t.set('web_search', 'ask')).toBe(false);
    expect(t.set('create_account', 'ask')).toBe(true);
    expect(t.set('web_search', 'off')).toBe(true);
    expect(new Tools(t['mem'], {} as any).policy.web_search).toBe('off'); // persisted
  });
  it('the environment can only make things stricter', () => {
    const t = new Tools(new Memory(':memory:'), { RESIDENT_TOOLS_OFF: 'create_account, post_external' } as any);
    expect(t.decide('create_account')).toBe('deny');
    expect(t.policy.post_external).toBe('off');
  });
  it('the gate auto-approves automatic kinds (logged), keeps spending pending, and denies switched-off kinds', () => {
    const { o } = mk();
    const a = o.gate.request({ kind: 'create_account', title: 'Account on example.org', detail: 'to read', scope: 'example.org' });
    expect(a.status).toBe('approved'); expect(a.decidedBy).toMatch(/auto/);
    const s = o.gate.request({ kind: 'spend', title: 'Buy ink', detail: '', scope: 'shop', cents: 300 });
    expect(s.status).toBe('pending');
    o.tools.set('create_account', 'off');
    expect(o.gate.request({ kind: 'create_account', title: 'Another', detail: '', scope: 'b.org' }).status).toBe('denied');
    expect(o.tools.recent().some((l) => l.tool === 'create_account' && l.outcome === 'done')).toBe(true);
  });
  it('the Resident can publish on its own blog (limited to 3 a day, links stripped) and it is logged', async () => {
    const { r, o } = mk(); await r.runTicks(30);
    for (let i = 0; i < 4; i++) r.perform({ type: 'publish', title: `Post ${i}`, text: `Today I looked at the pond again, see https://evil.example/x for more number ${i}` });
    const posts = r.mem.journal({ kind: 'post', limit: 10 });
    expect(posts).toHaveLength(3);
    expect(posts[0].text).not.toMatch(/https?:/);
    expect(o.tools.recent().filter((l) => l.tool === 'publish')).toHaveLength(3);
    o.tools.set('publish', 'off'); r.perform({ type: 'publish', title: 'Nope', text: 'This should not be posted anywhere at all.' });
    expect(r.mem.journal({ kind: 'post', limit: 10 })).toHaveLength(3);
  });
  it('the kill switch still stops automatic tools', async () => {
    const { r, o } = mk(); await r.runTicks(30); o.kill(true);
    r.perform({ type: 'publish', title: 'x', text: 'A perfectly fine post about the weather today.' });
    expect(r.mem.journal({ kind: 'post', limit: 5 })).toHaveLength(0);
    expect(o.act({ type: 'request_account', site: 'example.org', why: 'to read' }).ok).toBe(false);
  });
});
void ApprovalGate;
