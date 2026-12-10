// Screenshots of the Resident UI. Usage: node scripts/resident-shots.mjs [url] [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8787';
const out = process.argv[3] || 'docs/screenshots';
fs.mkdirSync(out, { recursive: true });
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/resident-world.png` });
for (const [key, label] of [['journal', 'Journal'], ['changes', 'How I’ve changed'], ['growth', 'Growth'], ['dayone', 'Day one vs now'], ['story', 'Life story'], ['wrong', 'Things I got wrong'], ['settlement', 'Settlement'], ['knowhow', 'Know-how'], ['gallery', 'Gallery'], ['visit', 'Visit']]) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/resident-${key}.png` });
}
const mobile = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
mobile.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message));
await mobile.goto(url, { waitUntil: 'networkidle' });
await mobile.waitForTimeout(3000);
await mobile.screenshot({ path: `${out}/resident-mobile.png` });
await browser.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no browser errors');
process.exit(errors.length ? 1 : 0);
