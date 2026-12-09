// Final screenshot gallery of every view: node scripts/gallery.mjs [baseUrl]  (needs a running town, e.g. npm run dev)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/screenshots');
const BASE = process.argv[2] ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const shot = (p, name) => p.screenshot({ path: path.join(OUT, `stage-14-${name}.png`) });
const open = async (p, label) => {
  const sel = `.nav-btn:has-text("${label}")`;
  if ((await p.getAttribute(sel, 'aria-pressed')) !== 'true') await p.click(sel);
  await p.waitForTimeout(700);
};
const close = async (p, label) => {
  const sel = `.nav-btn:has-text("${label}")`;
  if ((await p.getAttribute(sel, 'aria-pressed')) === 'true') await p.click(sel);
};
const ctx = await browser.newContext({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForSelector('.loading.done', { state: 'attached', timeout: 30000 });
await p.waitForTimeout(2500);
// wait (up to ~60 s) for the sim clock to reach daytime so the villagers are out and about
for (let i = 0; i < 60; i++) {
  const t = (await p.textContent('.clock b')) ?? '';
  const h = Number((/(\d\d):\d\d/.exec(t) ?? [])[1]);
  if (h >= 10 && h <= 15) break;
  await p.waitForTimeout(1000);
}
for (const [name, hour, weather] of [['noon', 12, 'clear'], ['dusk', 18.6, 'clear'], ['night', 23, 'clear'], ['rain', 15, 'rain']]) {
  await p.evaluate(([h, w]) => { window.__town.hourOverride = h; window.__town.weatherOverride = w; }, [hour, weather]);
  await p.waitForTimeout(2500);
  await shot(p, `town-${name}`);
}
await p.evaluate(() => { window.__town.hourOverride = 14; window.__town.weatherOverride = 'clear'; });
await p.waitForTimeout(1500);
await close(p, 'Feed');
for (const label of ['Bonds', 'Town', 'History', 'Crier', 'About']) {
  await open(p, label);
  await shot(p, label.toLowerCase());
  await close(p, label);
}
await p.click('.rchip >> nth=1');
await p.waitForSelector('.panel.char');
await p.waitForTimeout(2000);
await shot(p, 'character');
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
const m = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await m.newPage();
await mp.goto(BASE, { waitUntil: 'load' });
await mp.waitForSelector('.loading.done', { state: 'attached', timeout: 30000 });
await mp.waitForTimeout(2500);
await shot(mp, 'mobile-town');
await mp.tap('.rchip >> nth=2');
await mp.waitForSelector('.panel.char');
await mp.waitForTimeout(1500);
await shot(mp, 'mobile-character');
await browser.close();
