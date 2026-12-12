// First screen on a phone: 390 x 780, fresh visitor (the quick tour shows). Measures the tour card, speech bubble, HUD buttons, Today strip,
// and where the name label above Kami lands after 3 s; fails when the tour is over a quarter of the height, overlaps the bubble or HUD
// buttons, Kami is off screen, the page scrolls sideways or the console has errors. Saves docs/screenshots/watch-first-frame-m23.png.
// Usage: LD_LIBRARY_PATH=$HOME/libs/root/usr/lib/x86_64-linux-gnu FONTCONFIG_FILE=$HOME/libs/fonts.conf PW_DIR=$HOME/pw node scripts/first-screen.mjs [url]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://127.0.0.1:8088/';
const out = process.env.SHOT_DIR || 'docs/screenshots'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500);
const rects = await p.evaluate(() => {
  const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || b.width === 0) return null; return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  return { tour: r('.intro'), bubble: r('.bubble'), tools: r('.tools'), today: r('.today, .nowstrip, .tdy'), label: r('.namelabel'), nav: r('nav, .tabs'), scrollW: document.documentElement.scrollWidth, tourText: document.querySelector('.intro')?.textContent ?? null };
});
await p.screenshot({ path: `${out}/watch-first-frame-m23.png` });
const hit = (a, c) => a && c && a.x < c.r && a.r > c.x && a.y < c.b && a.b > c.y;
const fails = [];
if (!rects.tour) fails.push('no tour card on the first visit'); else {
  if (rects.tour.h > 780 * 0.25) fails.push(`tour card is ${Math.round(rects.tour.h)} px tall (max 195)`);
  if (hit(rects.tour, rects.bubble)) fails.push('tour overlaps the speech bubble');
  if (hit(rects.tour, rects.tools)) fails.push('tour overlaps the HUD buttons');
}
if (!rects.label) fails.push('Kami name label is not on screen'); else if (rects.label.x < 0 || rects.label.r > 390 || rects.label.y < 0 || rects.label.b > 780) fails.push('Kami name label is outside the viewport');
else { if (hit(rects.label, rects.tour)) fails.push('Kami label is covered by the tour'); if (hit(rects.label, rects.bubble)) fails.push('Kami label is covered by the bubble'); }
if (rects.scrollW > 391) fails.push(`horizontal scroll: ${rects.scrollW}`);
if (errs.length) fails.push('console errors: ' + errs.slice(0, 3).join(' | '));
// Skip makes it go for good
if (rects.tour) { await p.evaluate(() => [...document.querySelectorAll('.intro button')].find((x) => /skip/i.test(x.textContent))?.click()); await p.waitForTimeout(400); const gone = await p.evaluate(() => !document.querySelector('.intro')); if (!gone) fails.push('Skip did not close the tour'); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500); if (await p.evaluate(() => !!document.querySelector('.intro'))) fails.push('the tour came back after Skip'); }
console.log(JSON.stringify(rects, null, 1)); await b.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); } console.log('OK first screen');
