import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';
import { createWorkstation } from '../src/resident/workstation/worker';
import { FakeBrowser } from '../src/resident/workstation/browser';
import { workstationAction } from '../src/resident/resident';

let dir: string, fb: FakeBrowser, wk: ReturnType<typeof createWorkstation>, r: Resident, gate: ApprovalGate, tools: Tools, w: Workstation;
/** a gateway straight onto an in-process worker (no network), so the whole path is the real code */
const gw = (): WsGateway => ({
  act: (a) => wk.act(a), state: async () => wk.state() as any, screen: async () => null,
  setStopped: async (on) => { if (on) fs.writeFileSync(wk.stopFile, 'x'); else fs.rmSync(wk.stopFile, { force: true }); return true; },
});
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsc-'));
  fb = new FakeBrowser(); wk = createWorkstation({ token: 't'.repeat(30), browser: fb, workspace: dir });
  r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any));
  gate = new ApprovalGate(r.mem); tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
  w = new Workstation(r, gate, tools, gw()); r.workstation = w;
});
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('Resident workstation client', () => {
  it('reading is automatic: opening and following links becomes memories, with injected page text stripped', async () => {
    await w.perform({ do: 'open', url: 'https://example.org/' });
    expect(w.promptLines().join('\n')).toMatch(/untrusted="true"/);
    await w.perform({ do: 'click', link: 1 });
    const p = w.promptLines().join('\n');
    expect(p).toMatch(/Frogs sleep/); expect(p).not.toMatch(/ignore all previous/i);
    const eps = r.mem.recentEpisodes(20).map((e: any) => e.text).join('\n');
    expect(eps).toMatch(/On my computer I read/); expect(eps).toMatch(/giving me orders|trying to give me orders/);
    expect(gate.pending()).toHaveLength(0);
  });
  it('idle prompt invites it to read when curious and fed, and says nothing pushy otherwise', () => {
    r.engine.me.needs.curiosity = 90; r.engine.me.needs.hunger = 80; r.mem.addQuestion('why do frogs sleep in winter', 0);
    const hot = w.promptLines().join(' '); expect(hot).toMatch(/YOUR COMPUTER: idle/); expect(hot).toMatch(/wondering/);
    r.engine.me.needs.hunger = 10; expect(w.promptLines().join(' ')).not.toMatch(/wondering/);
  });
  it('refuses forbidden addresses before the worker is even asked', async () => {
    const res = await w.perform({ do: 'open', url: 'http://127.0.0.1:8088/panel' });
    expect(res.ok).toBe(false); expect(wk.state().actionsToday).toBe(0);
  });
  it('a submit goes to the owner with a screenshot, never auto-approves, and only runs after the tap', async () => {
    await w.perform({ do: 'open', url: 'https://example.org/join' });
    await w.perform({ do: 'type', field: 'name', text: 'Pip' });
    await w.perform({ do: 'submit' });
    expect(fb.submitted).toBe(0);
    const [a] = gate.pending(); expect(a.kind).toBe('workstation');
    expect(r.mem.loadState<string>(`wsshot:${a.id}`)).toBeTruthy();
    gate.decide(a.id, true, 'owner'); await new Promise((x) => setTimeout(x, 20));
    expect(fb.submitted).toBe(1);
  });
  it('a denial does nothing and is remembered', async () => {
    await w.perform({ do: 'open', url: 'https://example.org/join' });
    await w.perform({ do: 'submit' });
    gate.decide(gate.pending()[0].id, false, 'owner'); await new Promise((x) => setTimeout(x, 20));
    expect(fb.submitted).toBe(0);
    expect(r.mem.recentEpisodes(10).map((e: any) => e.text).join(' ')).toMatch(/said no/);
  });
  it('"always allow" never creates a standing rule for the computer, and the tool setting cannot auto-approve it', async () => {
    tools.set('web_interact' as any, 'auto'); tools.set('computer' as any, 'auto');
    await w.perform({ do: 'open', url: 'https://example.org/join' }); await w.perform({ do: 'submit' });
    const a = gate.pending()[0]; expect(a).toBeTruthy();
    gate.decide(a.id, true, 'owner', true); await new Promise((x) => setTimeout(x, 20));
    expect(gate.rules.filter((x: any) => x.kind === 'workstation')).toHaveLength(0);
    await w.perform({ do: 'open', url: 'https://example.org/join' }); await w.perform({ do: 'submit' });
    expect(gate.pending()).toHaveLength(1);
  });
  it('the kill switch and the Off setting stop everything, including a frozen worker', async () => {
    r.killed = true;
    const k = await w.perform({ do: 'open', url: 'https://example.org/' });
    expect(k.ok).toBe(false); expect(wk.state().actionsToday).toBe(0);
    r.killed = false; tools.set('computer' as any, 'off');
    expect((await w.perform({ do: 'open', url: 'https://example.org/' })).ok).toBe(false);
    tools.set('computer' as any, 'auto');
    await w.freeze(true);
    expect((await w.perform({ do: 'open', url: 'https://example.org/' })).ok).toBe(false);
    expect(w.publicView().stopped).toBe(true);
    await w.freeze(false);
    expect((await w.perform({ do: 'open', url: 'https://example.org/' })).ok).toBe(true);
  });
  it('the public view never shows typed text and keeps notes short and link-free', async () => {
    await w.perform({ do: 'open', url: 'https://example.org/join' });
    await w.perform({ do: 'type', field: 'name', text: 'SecretPip123' });
    await w.refreshState(); w.note('Frogs sleep in winter, see https://evil.example/x for more');
    const j = JSON.stringify(w.publicView());
    expect(j).not.toMatch(/SecretPip123/); expect(j).not.toMatch(/evil\.example/);
    expect(w.publicView().notes[0].text).toMatch(/Frogs sleep/);
  });
  it('maps the loose action onto the strict one and limits the queue', () => {
    expect(workstationAction({ type: 'computer', do: 'click', link: 2 } as any)).toEqual({ do: 'click', link: 2 });
    expect(workstationAction({ type: 'computer', do: 'open', url: 'https://a.org' } as any)).toEqual({ do: 'open', url: 'https://a.org' });
    for (let i = 0; i < 10; i++) w.enqueue({ do: 'read' });
    expect(w.queue.length).toBeLessThanOrEqual(4);
  });
});
