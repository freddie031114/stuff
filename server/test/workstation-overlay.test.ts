import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { HIDE_SCRIPT, RESTORE_SCRIPT } from '../src/resident/workstation/overlay';

const FIXTURE = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<article style="padding:20px"><h1>The maggot makes the Malbec</h1>${'<p>Wine yeasts travel on the bodies of insects through the autumn vineyards, and researchers have traced them.</p>'.repeat(20)}</article>
<div id="cb" style="position:fixed;left:0;right:0;bottom:0;height:200px;background:#111;color:#fff;z-index:99"><h2>Your privacy, your choice</h2><p>We use essential cookies to make our site work.</p><button id="accept">Accept all cookies</button><button id="reject">Reject</button></div>
<div id="nav" style="position:sticky;top:0;height:30px;background:#eee">Home Science Sea</div>
</body></html>`;

async function launch(): Promise<any | null> {
  try {
    const req = createRequire(path.join(process.env.WS_PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'pw'), 'x.js'));
    const pw = req('playwright');
    return await pw.chromium.launch({ headless: true, args: ['--no-sandbox'] });
  } catch { return null; }
}

describe('consent overlays are hidden for the picture, never clicked', () => {
  it('hides a cookie banner, leaves the article text unchanged, restores the banner and clicks nothing', async () => {
    const b = await launch();
    if (!b) { console.warn('no chromium here: skipped'); return; }
    try {
      const page = await b.newPage({ viewport: { width: 390, height: 780 } });
      await page.setContent(FIXTURE);
      await page.evaluate(`window.__clicks = 0; document.getElementById('accept').onclick = () => window.__clicks++; document.getElementById('reject').onclick = () => window.__clicks++;`);
      const before = await page.evaluate('document.body.innerText');
      const r: any = await page.evaluate(HIDE_SCRIPT);
      expect(r.hidden).toBeGreaterThan(0); expect(r.left).toBe(0);
      expect(await page.evaluate(`getComputedStyle(document.getElementById('cb')).display`)).toBe('none');
      expect(await page.evaluate(`getComputedStyle(document.getElementById('nav')).display`)).not.toBe('none'); // a plain sticky nav is left alone
      // the area where the banner was now holds the article, not a dark banner
      const hit = await page.evaluate(`document.elementFromPoint(195, 740) && document.elementFromPoint(195, 740).closest('#cb') ? 'banner' : 'page'`);
      expect(hit).toBe('page');
      await page.evaluate(RESTORE_SCRIPT);
      expect(await page.evaluate(`getComputedStyle(document.getElementById('cb')).display`)).not.toBe('none');
      expect(await page.evaluate('document.body.innerText')).toBe(before);
      expect(await page.evaluate('window.__clicks')).toBe(0);
    } finally { await b.close(); }
  }, 60_000);
});
