// Watch-page quality audit at 390 px: samples the page for ~60 s and reports small text (<12 px), small tap targets (<44 px),
// the bubble overlapping the bottom nav, thoughts that repeat, and saves screenshots.
// Usage (ops box): LD_LIBRARY_PATH=$HOME/libs/root/usr/lib/x86_64-linux-gnu FONTCONFIG_FILE=$HOME/libs/fonts.conf PW_DIR=$HOME/pw node scripts/watch-audit.mjs <url> <outDir> <prefix> [seconds]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8787';
const out = process.argv[3] || 'docs/screenshots';
const prefix = process.argv[4] || 'watch';
const secs = Number(process.argv[5] || 60);
fs.mkdirSync(out, { recursive: true });
const errs = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { try { localStorage.setItem('toured', '1'); localStorage.setItem('tour', 'done'); } catch {} });
const page = await ctx.newPage();
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/${prefix}-0s.png` });
const audit = () => page.evaluate(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.top < innerHeight; };
  const small = [], taps = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim().length > 1).map((n) => n.textContent.trim()).join(' ');
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (own && fs < 12) small.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)} ${fs}px "${own.slice(0, 30)}"`);
    if (el.matches('button, a[href], input, select, textarea, [role=button], [role=tab]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) taps.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    }
  }
  const rect = (sel) => { const e = document.querySelector(sel); if (!e || !vis(e)) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const nav = rect('nav'), bub = rect('.bubble, .thought, [class*=bubble]');
  const overlap = nav && bub ? Math.max(0, Math.min(nav.bottom, bub.bottom) - Math.max(nav.top, bub.top)) : 0;
  const thought = (document.querySelector('.bubble, .thought, [class*=bubble]')?.textContent || '').trim();
  return { small: [...new Set(small)], taps: [...new Set(taps)], overlap, thought, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
});
const thoughts = []; let first = await audit(); const seen = new Set();
const t0 = Date.now();
while ((Date.now() - t0) / 1000 < secs) {
  const a = await audit(); if (a.thought && thoughts[thoughts.length - 1] !== a.thought) thoughts.push(a.thought);
  for (const k of ['small', 'taps']) for (const x of a[k]) seen.add(k + ': ' + x);
  if (a.overlap > 0) seen.add(`overlap: bubble/nav ${a.overlap}px`);
  if (a.hscroll) seen.add('horizontal scroll');
  await page.waitForTimeout(4000);
}
await page.screenshot({ path: `${out}/${prefix}-end.png` });
const dup = thoughts.filter((t, i) => thoughts.indexOf(t) !== i);
const report = { thoughts, repeatedThoughts: dup, issues: [...seen], errs };
fs.writeFileSync(`${out}/${prefix}-audit.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
await browser.close();
