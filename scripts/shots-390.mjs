import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/x.js' : import.meta.url);
const { chromium } = require('playwright');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errs = [];
for (const [name, hash] of [['watch', ''], ['mind', '#inner'], ['talk', '#talk'], ['computer', '#computer']]) {
  const p = await b.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', (e) => errs.push(name + ' ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text()); });
  await p.goto('http://127.0.0.1:8088/' + hash, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(7000);
  await p.screenshot({ path: `/home/ops/work/stuff/docs/screenshots/${name}-m23.png` });
  const w = await p.evaluate(() => document.documentElement.scrollWidth); console.log(name, 'scrollWidth', w);
  await p.close();
}
await b.close(); console.log(errs.length ? errs.join('\n') : 'no browser errors');
