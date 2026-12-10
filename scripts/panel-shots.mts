// Boots the Resident with every fake service on, seeds some requests and a sale, and screenshots the phone panel.
// Usage: npx tsx scripts/panel-shots.mts [db] [outDir]   (db = a lived-in resident.db to copy)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'));
if (process.argv[2]) fs.copyFileSync(process.argv[2], path.join(tmp, 'resident.db'));
const out = process.argv[3] ?? 'docs/screenshots';
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, { RESIDENT_DB_PATH: path.join(tmp, 'resident.db'), RESIDENT_SELF_DIR: path.join(tmp, 'self'), PORT: '8795', RESIDENT_LIFE_SPEED: '1', RESIDENT_PANEL_PASSWORD: 'demo-password', RESIDENT_PAYMENTS: 'fake', RESIDENT_COMPUTER: 'fake', RESIDENT_MAIL: 'fake', RESIDENT_WEB: 'fake', RESIDENT_VAULT_KEY: 'a-long-demo-vault-passphrase', RESIDENT_DISCORD: 'fake' });
const { startResident } = await import('../server/src/resident/main.js');
const { r, outside, app, runner } = await startResident();
runner.pause();
const g = outside.gate;
r.engine.state.creations.push({ id: 501, kind: 'poem', title: 'Lines from the Quiet Pond', text: 'water holds the light / the way I hold the day', day: 9, skill: 'writing', quality: 58 });
const p = outside.shop.propose('Lines from the Quiet Pond', 3);
g.decide(p.approvalId!, true, 'owner');
(outside.payments as any).simulateSale(outside.shop.listings[0]);
await outside.shop.poll();
outside.accounts.request('forum.example.org', 'to read about gardens and learn from other people', 'duren');
outside.spending.request('a set of better drawing inks', 5, 'my drawings are getting better and the materials limit me');
outside.shop.propose('Lines from the Quiet Pond', 4);
g.request({ kind: 'bot_identity', title: `Change the bot's name to "Duren"`, detail: 'Duren chose this name for itself.', scope: 'bot_identity', payload: { name: 'Duren' } });
const b = await chromium.launch({ args: ['--no-sandbox'] });
const page = await b.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
await page.goto('http://localhost:8795/panel');
await page.fill('input[type=password]', 'demo-password');
await page.click('text=Log in');
await page.waitForSelector('nav button');
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/panel-approvals.png` });
for (const [tab, label] of [['overview', 'Overview'], ['money', 'Money'], ['accounts', 'Accounts']]) { await page.click(`nav >> text=${label}`); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/panel-${tab}.png` }); }
await b.close(); await app.close(); r.mem.close();
console.log('panel screenshots done');
process.exit(0);
