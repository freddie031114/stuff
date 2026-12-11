import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.resolve(__dirname, '../../ops/offbox/uptime-check.sh');
function box() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'uptime-')); fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin/curl'), `#!/bin/sh\necho "$@" >> ${d}/curl.log\nprintf 200\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'public-url'), 'https://x.test\n'); fs.writeFileSync(path.join(d, 'env'), 'RESIDENT_NTFY_TOPIC=testtopic\n');
  const run = () => spawnSync('bash', [script], { env: { ...process.env, UPTIME_DIR: d, UPTIME_ENV: path.join(d, 'env'), PATH: `${d}/bin:${process.env.PATH}` } });
  const sent = (t: string) => (fs.existsSync(path.join(d, 'curl.log')) ? fs.readFileSync(path.join(d, 'curl.log'), 'utf8') : '').split('\n').filter((l) => l.includes(t)).length;
  return { d, run, sent };
}
describe('off-box check: offsite backup freshness', () => {
  it('alerts once when the newest offsite copy is older than 26 h, not again within a day, and says when it is fresh again', () => {
    const b = box();
    try {
      const f = path.join(b.d, 'resident-20260101-000000.db.gz'); fs.writeFileSync(f, 'x'); const old = new Date(Date.now() - 30 * 3600_000); fs.utimesSync(f, old, old);
      b.run(); expect(b.sent('Offsite backup is old')).toBe(1);
      b.run(); expect(b.sent('Offsite backup is old')).toBe(1);
      const now = new Date(); fs.utimesSync(f, now, now);
      b.run(); expect(b.sent('Offsite backup is fresh again')).toBe(1);
      b.run(); expect(b.sent('Offsite backup is old')).toBe(1);
    } finally { fs.rmSync(b.d, { recursive: true, force: true }); }
  });
  it('alerts when there is no offsite copy at all, and stays quiet when the copy is fresh', () => {
    const none = box(); try { none.run(); expect(none.sent('Offsite backup is old')).toBe(1); } finally { fs.rmSync(none.d, { recursive: true, force: true }); }
    const ok = box(); try { fs.writeFileSync(path.join(ok.d, 'resident-20260101-000000.db.gz'), 'x'); ok.run(); expect(ok.sent('Offsite backup')).toBe(0); } finally { fs.rmSync(ok.d, { recursive: true, force: true }); }
  });
});
