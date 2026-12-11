// Movement check: frames of the 3D world at 390 px wide over ~10 s plus a trail of body positions.
// Usage: node scripts/filmstrip.mjs [url] [outDir]. On the ops box prefix: LD_LIBRARY_PATH=$HOME/libs/root/usr/lib/x86_64-linux-gnu FONTCONFIG_FILE=$HOME/libs/fonts.conf PW_DIR=$HOME/pw
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8787';
const out = process.argv[3] || 'docs/screenshots';
fs.mkdirSync(out, { recursive: true });
const errs = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);
const frames = [], trail = [];
const t0 = Date.now();
for (let i = 0; i < 6; i++) {
  frames.push((await page.screenshot()).toString('base64'));
  trail.push(await page.evaluate(() => { const s = window.__scene; const b = s && s.body; return b ? { x: +b.position.x.toFixed(2), z: +b.position.z.toFixed(2), ry: +b.rotation.y.toFixed(2), y: +b.position.y.toFixed(3) } : null; }));
  await page.waitForTimeout(Math.max(0, (i + 1) * 2000 - (Date.now() - t0)));
}
const sheet = await browser.newPage({ viewport: { width: 390 * 6, height: 780 } });
await sheet.setContent(`<body style="margin:0;display:flex">${frames.map((f) => `<img src="data:image/png;base64,${f}" width="390" height="780" style="object-fit:cover;object-position:top">`).join('')}</body>`);
await sheet.screenshot({ path: `${out}/movement-filmstrip.png` });
fs.writeFileSync(`${out}/movement-trail.json`, JSON.stringify({ trail, errs }, null, 1));
console.log(errs.length ? errs.join('\n') : 'no console errors', JSON.stringify(trail));
await browser.close();
