// Screenshots of the watching experience. Usage: node scripts/watch-shots.mjs [url] [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8787';
const out = process.argv[3] || 'docs/screenshots';
fs.mkdirSync(out, { recursive: true });
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const mobile = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
mobile.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
mobile.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await mobile.goto(url, { waitUntil: 'networkidle' });
await mobile.waitForTimeout(6000);
await mobile.screenshot({ path: `${out}/watch-mobile-stage.png` });
for (const [key, label] of [['feed', 'Story feed'], ['highlights', 'Highlights'], ['think', 'Watch it think'], ['inner', 'Inner life'], ['cheer', 'Cheer & vote'], ['world', 'Wonders']]) {
  await mobile.getByRole('button', { name: label, exact: true }).click();
  await mobile.waitForTimeout(1200);
  await mobile.screenshot({ path: `${out}/watch-mobile-${key}.png` });
}
await mobile.getByRole('button', { name: 'Highlights', exact: true }).click();
await mobile.waitForTimeout(600);
const replay = mobile.getByRole('button', { name: /Replay/ }).first();
if (await replay.count()) { await replay.click(); await mobile.waitForTimeout(3500); await mobile.screenshot({ path: `${out}/watch-mobile-replay.png` }); }
const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
desk.on('pageerror', (e) => errors.push('desk pageerror: ' + e.message));
await desk.goto(url, { waitUntil: 'networkidle' }); await desk.waitForTimeout(5000);
await desk.getByRole('button', { name: 'Story feed', exact: true }).click(); await desk.waitForTimeout(1000);
await desk.screenshot({ path: `${out}/watch-desktop.png` });
const blog = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
await blog.goto(url + '/blog'); await blog.screenshot({ path: `${out}/watch-blog.png` });
console.log(errors.length ? errors.join('\n') : 'no console errors');
await browser.close();
