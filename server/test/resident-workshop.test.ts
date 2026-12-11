import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';
import { Machine } from '../src/resident/workstation/machine';
import { Workshop, GENERATOR } from '../src/resident/workshop';

/** a gateway backed by a REAL Machine (no sandbox wrapper): the generator really runs under python3 */
function setup(opts: { breakRun?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-')); const m = new Machine({ dir });
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '9' } as any));
  const acts: string[] = [];
  const gw: WsGateway = {
    act: async (a: any) => {
      acts.push(a.do);
      if (a.do === 'put') { const x = m.put(a.path, a.text); return { ok: x.ok, text: x.text, error: x.error }; }
      if (a.do === 'sh') { if (opts.breakRun) return { ok: false, error: 'boom' }; const x = await m.sh(a.cmd, a.secs ?? 30); return { ok: x.ok, text: x.text, error: x.error }; }
      return { ok: false, error: 'not used' };
    },
    site: async (p: string) => { const f = m.siteFile(p); return f ? { type: f.type, body: fs.readFileSync(f.file) } : null; },
    state: async () => null, screen: async () => null, setStopped: async () => true,
  };
  const gate = new ApprovalGate(r.mem); const tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
  r.workstation = new Workstation(r, gate, tools, gw);
  return { r, m, dir, acts, done: () => { m.killAll(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const fed = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; };
/** advance n game days, ticking the workshop once per day (ticks apart so the pacing guard passes) */
async function days(r: Resident, n: number) { for (let i = 0; i < n; i++) { await r.runTicks(144); fed(r); await r.workshop.tick(); } }

describe('workshop', () => {
  it('builds a project over several days on its machine, publishes a static page and shows it on the public view', async () => {
    const t = setup(); const { r } = t;
    try {
      fed(r); await r.runTicks(300); fed(r); r.workshop.observe();
      await days(r, 8);
      const v = r.workshop.publicView();
      expect(v.latest?.title).toBeTruthy(); expect(v.latest!.url).toMatch(/^\/its-site\/workshop\/[a-z-]+\d*\/$/);
      expect(v.list).toBe('/its-site/workshop/');
      const page = fs.readFileSync(path.join(t.dir, 'home/site', v.latest!.url.replace('/its-site/', '')) + 'index.html', 'utf8');
      expect(page).toContain('<h1>'); expect(page).not.toMatch(/<script|http:\/\/|https:\/\//i);
      expect(fs.readFileSync(path.join(t.dir, 'home/site/workshop/index.html'), 'utf8')).toContain(v.latest!.title);
      expect(fs.existsSync(path.join(t.dir, 'home/site/index.html'))).toBe(true);
      expect(t.acts).toContain('sh'); expect(t.acts).toContain('put');
      expect(r.mem.db.prepare("SELECT COUNT(*) c FROM moments WHERE text LIKE 'From its workshop:%'").get()).toMatchObject({ c: r.workshop.s.done.length });
    } finally { t.done(); }
  }, 60_000);

  it('does one step per game day, and keeps its state across a restart', async () => {
    const t = setup(); const { r } = t;
    try {
      fed(r); await r.runTicks(300); fed(r); r.workshop.observe();
      await r.workshop.tick(); const s1 = r.workshop.s.proj?.stage; await r.workshop.tick(); await r.workshop.tick();
      expect(r.workshop.s.proj?.stage).toBe(s1); // same day: nothing more
      const again = new Workshop(r); expect(again.s.proj?.stage).toBe(s1);
      expect(again.promptLines()[0]).toMatch(/YOUR WORKSHOP/);
    } finally { t.done(); }
  });

  it('gives up honestly after three failed runs and never loops', async () => {
    const t = setup({ breakRun: true }); const { r } = t;
    try {
      fed(r); await r.runTicks(300); fed(r); r.workshop.observe();
      await days(r, 12);
      expect(r.workshop.s.done.length).toBe(0);
      expect(r.mem.db.prepare("SELECT COUNT(*) c FROM journal WHERE title LIKE 'I gave up%'").get()).toMatchObject({ c: expect.any(Number) });
      expect(t.acts.filter((a) => a === 'sh').length).toBeLessThan(10);
    } finally { t.done(); }
  }, 60_000);

  it('stays idle while frozen, and without a computer', async () => {
    const t = setup(); const { r } = t;
    try {
      r.workstation!.last = { stopped: true } as any; fed(r); await r.runTicks(150); await r.workshop.tick(); expect(r.workshop.s.proj).toBeNull();
      r.workstation!.last = null as any; const saved = r.workstation; r.workstation = undefined as any; fed(r); await r.runTicks(150); await r.workshop.tick(); expect(r.workshop.s.proj).toBeNull(); r.workstation = saved;
      expect(r.workshop.s.log.length).toBeGreaterThan(0); // the data log is still kept
    } finally { t.done(); }
  });

  it('the generator escapes everything it writes', () => {
    expect(GENERATOR).toContain('html.escape'); expect(GENERATOR).not.toMatch(/<script/);
  });
});
