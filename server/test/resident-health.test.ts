import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { Outside } from '../src/resident/outside/index';
import { registerPanel } from '../src/resident/panel';
import { hostLines, readHostSnapshot, healthView, type HostSnapshot } from '../src/resident/health';

const snap = (over: Partial<HostSnapshot> = {}): HostSnapshot => ({
  at: Date.now(), diskUsedPct: 7, diskFreeBytes: 96e9, backup: { newest: 'resident-x.db.gz', ageSeconds: 3600 },
  services: { app: 'active', tunnel: 'active', computer: 'active' }, watcher: { inboxCron: true, autopilotCron: true, stopFileSet: false, lastRunLogAgeSeconds: 60 }, computerFrozen: false, ...over,
});

describe('owner Health view', () => {
  it('is all green for a healthy host snapshot', () => {
    const l = hostLines(snap(), 30);
    expect(l.every((x) => x.level === 'ok')).toBe(true);
    expect(l.find((x) => x.label === 'Last backup')?.value).toMatch(/1\.0 h|60 min/);
  });
  it('shows the age of the copy on the other server and flags a stale or missing one', () => {
    const by = (l: ReturnType<typeof hostLines>, n: string) => l.find((x) => x.label === n)!;
    expect(by(hostLines(snap({ backup: { newest: 'a', ageSeconds: 60, offsiteAgeSeconds: 7200 } }), 30), 'Copy on the other server').level).toBe('ok');
    expect(by(hostLines(snap({ backup: { newest: 'a', ageSeconds: 60, offsiteAgeSeconds: 30 * 3600 } }), 30), 'Copy on the other server').level).toBe('bad');
    expect(by(hostLines(snap({ backup: { newest: 'a', ageSeconds: 60, offsiteAgeSeconds: null } }), 30), 'Copy on the other server').level).toBe('warn');
    expect(hostLines(snap(), 30).find((x) => x.label === 'Copy on the other server')).toBeUndefined();
  });
  it('flags an old backup, a full disk, a stopped service and a missing watcher', () => {
    const l = hostLines(snap({ backup: { newest: 'a', ageSeconds: 30 * 3600 }, diskUsedPct: 93, services: { app: 'active', tunnel: 'failed' }, watcher: { inboxCron: false, autopilotCron: true, stopFileSet: true, lastRunLogAgeSeconds: null } }), 30);
    const by = (k: string) => l.find((x) => x.label === k)!;
    expect(by('Last backup').level).toBe('bad');
    expect(by('Disk').level).toBe('bad');
    expect(by('Public address (tunnel)').level).toBe('bad');
    expect(by('Inbox watcher (cron)').level).toBe('bad');
    expect(by('Autopilot kill switch').level).toBe('warn');
  });
  it('warns when the snapshot is stale or missing', () => {
    expect(hostLines(snap(), 3600).some((x) => x.label === 'Host snapshot' && x.level === 'warn')).toBe(true);
    expect(hostLines(null, null)[0].level).toBe('warn');
  });
  it('reads host-health.json beside the database and survives garbage', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-'));
    const db = path.join(dir, 'resident.db');
    expect(readHostSnapshot(db).snapshot).toBeNull();
    fs.writeFileSync(path.join(dir, 'host-health.json'), 'not json');
    expect(readHostSnapshot(db).snapshot).toBeNull();
    fs.writeFileSync(path.join(dir, 'host-health.json'), JSON.stringify(snap({ at: 1000 })));
    const got = readHostSnapshot(db, 61_000);
    expect(got.snapshot?.diskUsedPct).toBe(7); expect(got.ageSeconds).toBe(60);
  });
  it('the panel serves it behind the password, read-only, with no secrets', async () => {
    const env: any = { RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_PANEL_PASSWORD: 'correct-horse', RESIDENT_PAYMENTS: 'fake' };
    const r = new Resident(loadResidentConfig(env)); const runner = new ResidentRunner(r); const desk = new VisitorDesk(r);
    const outside = new Outside(r, desk, env, () => {});
    const app = await buildResidentApp({ r, runner, desk, extra: (a) => { registerPanel(a, { r, runner, desk, outside, log: () => {} }); } });
    expect((await app.inject({ url: '/panel/api/health' })).statusCode).toBe(401);
    const login = await app.inject({ method: 'POST', url: '/panel/login', payload: { password: 'correct-horse' } });
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const res = await app.inject({ url: '/panel/api/health', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.lines.some((l: any) => l.label === 'Spent today')).toBe(true);
    expect(Array.isArray(body.errors)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/correct-horse/);
    expect(healthView(r, runner).worst).toMatch(/ok|warn|bad/);
  });
});
