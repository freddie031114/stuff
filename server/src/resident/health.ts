import fs from 'node:fs';
import path from 'node:path';
import type { Resident } from './resident.js';
import type { ResidentRunner } from './runner.js';

/** Host-side facts written every 5 minutes by ops/resident/health-snapshot.sh into the data folder (the app is sandboxed and cannot look at the host itself). */
export interface HostSnapshot {
  at: number; diskUsedPct: number; diskFreeBytes: number;
  backup: { newest: string; ageSeconds: number | null; offsiteAgeSeconds?: number | null };
  services: Record<string, string>;
  watcher: { inboxCron: boolean; autopilotCron: boolean; stopFileSet: boolean; lastRunLogAgeSeconds: number | null };
  computerFrozen: boolean;
}

export function readHostSnapshot(dbPath: string, now = Date.now()): { snapshot: HostSnapshot | null; ageSeconds: number | null } {
  try {
    if (dbPath === ':memory:') return { snapshot: null, ageSeconds: null };
    const f = path.join(path.dirname(dbPath), 'host-health.json');
    const s = JSON.parse(fs.readFileSync(f, 'utf8')) as HostSnapshot;
    if (typeof s?.at !== 'number') return { snapshot: null, ageSeconds: null };
    return { snapshot: s, ageSeconds: Math.max(0, Math.round((now - s.at) / 1000)) };
  } catch { return { snapshot: null, ageSeconds: null }; }
}

/** Plain-language verdict for one line: ok | warn | bad. */
export type Level = 'ok' | 'warn' | 'bad';
export interface HealthLine { label: string; value: string; level: Level }

const hours = (s: number) => (s < 5400 ? `${Math.round(s / 60)} min` : `${Math.round(s / 360) / 10} h`);

/** Builds the host lines from a snapshot (pure, so it can be tested). */
export function hostLines(host: HostSnapshot | null, ageSeconds: number | null): HealthLine[] {
  const lines: HealthLine[] = [];
  if (!host) { lines.push({ label: 'Host facts', value: 'not available yet (run ops/resident/run.sh install, then wait 5 minutes)', level: 'warn' }); return lines; }
  const b = host.backup.ageSeconds;
  lines.push({ label: 'Last backup', value: b === null ? 'none found' : `${hours(b)} ago (${host.backup.newest})`, level: b === null || b > 26 * 3600 ? 'bad' : b > 25 * 3600 ? 'warn' : 'ok' });
  const o = host.backup.offsiteAgeSeconds;
  if (o !== undefined) lines.push({ label: 'Copy on the other server', value: o === null ? 'no successful push recorded yet' : `${hours(o)} ago`, level: o === null ? 'warn' : o > 27 * 3600 ? 'bad' : o > 26 * 3600 ? 'warn' : 'ok' });
  lines.push({ label: 'Disk', value: `${host.diskUsedPct}% used, ${(host.diskFreeBytes / 1e9).toFixed(0)} GB free`, level: host.diskUsedPct >= 90 ? 'bad' : host.diskUsedPct >= 80 ? 'warn' : 'ok' });
  const names: Record<string, string> = { app: 'The Resident', tunnel: 'Public address (tunnel)', computer: 'Its computer', computerTunnel: 'Computer link', addressWatch: 'Address watcher', backupTimer: 'Nightly backup timer' };
  for (const [k, label] of Object.entries(names)) { const v = host.services[k]; if (v !== undefined) lines.push({ label, value: v, level: v === 'active' ? 'ok' : 'bad' }); }
  lines.push({ label: 'Inbox watcher (cron)', value: host.watcher.inboxCron ? 'installed' : 'MISSING', level: host.watcher.inboxCron ? 'ok' : 'bad' });
  lines.push({ label: 'Hourly autopilot (cron)', value: host.watcher.autopilotCron ? 'installed' : 'MISSING', level: host.watcher.autopilotCron ? 'ok' : 'warn' });
  if (host.watcher.stopFileSet) lines.push({ label: 'Autopilot kill switch', value: 'ON (no unattended sessions will start)', level: 'warn' });
  if (host.computerFrozen) lines.push({ label: 'Its computer', value: 'frozen by the STOP switch', level: 'warn' });
  if (ageSeconds !== null && ageSeconds > 900) lines.push({ label: 'Host snapshot', value: `stale (${hours(ageSeconds)} old): is the health timer running?`, level: 'warn' });
  return lines;
}

/** One read-only screen for the owner: model quota, spend, backup age, disk, watchers, last errors. Nothing here changes anything, and nothing secret is included. */
export function healthView(r: Resident, runner: ResidentRunner, now = Date.now()) {
  const llm = r.llm.stats;
  const rt = r.llm.router?.status();
  const { snapshot: host, ageSeconds } = readHostSnapshot(r.cfg.dbPath, now);
  const lines: HealthLine[] = [];

  lines.push({ label: 'Mind', value: r.llm.live ? `${r.llm.name} (live)${r.llm.resting ? ', resting: ' + llm.restReason : ''}` : 'mock (free)', level: r.llm.resting ? 'warn' : 'ok' });
  const spendPct = r.cfg.dailyBudgetUsd > 0 ? llm.costTodayUsd / r.cfg.dailyBudgetUsd : 0;
  lines.push({ label: 'Spent today', value: `US$${(Math.round(llm.costTodayUsd * 10000) / 10000).toFixed(4)} of US$${r.cfg.dailyBudgetUsd}`, level: spendPct >= 1 ? 'bad' : spendPct >= 0.8 ? 'warn' : 'ok' });
  lines.push(...hostLines(host, ageSeconds));

  const errors: Array<{ ts: number; where: string; message: string }> = [];
  for (const m of rt?.models ?? []) for (const e of m.recentErrors) errors.push({ ts: e.ts, where: m.model, message: `${e.status || 'network'} ${e.message}`.slice(0, 200) });
  errors.sort((a, b) => b.ts - a.ts);
  if (runner.lastError) errors.unshift({ ts: now, where: 'life loop', message: String(runner.lastError).slice(0, 200) });

  return {
    at: now, lines, errors: errors.slice(0, 5),
    models: (rt?.models ?? []).map((m) => ({ model: m.model, state: m.state, callsToday: m.callsToday, dayLimit: m.dayLimit, quotaLeft: m.quotaLeft, tokensToday: m.tokensToday, errorsToday: m.errorsToday, rateLimitedToday: m.rateLimitedToday })),
    router: !!rt, resetsAt: rt?.resetsAt ?? null,
    worst: (lines.some((l) => l.level === 'bad') ? 'bad' : lines.some((l) => l.level === 'warn') ? 'warn' : 'ok') as Level,
  };
}
