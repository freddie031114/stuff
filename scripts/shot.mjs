// Usage: node scripts/shot.mjs <url> <out.png> [width] [height] [waitMs] [js-to-eval]
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const [url, out, w = '1280', h = '800', wait = '2500', js] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(+wait);
if (js) { await page.evaluate(js); await page.waitForTimeout(800); }
await page.screenshot({ path: out });
console.log(logs.filter((l) => !l.includes('GPU stall')).slice(0, 15).join('\n'));
await browser.close();
