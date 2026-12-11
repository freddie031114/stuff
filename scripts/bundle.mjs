// Builds the prebuilt release (no TypeScript, no dev dependencies needed on the server):
//   release/server.mjs         the whole server in one file
//   release/computer-worker.mjs the sandboxed-browser worker (for the optional second machine)
//   release/sandbox-worker.mjs  the worker thread that runs the Resident's invented scripts (killed by a watchdog if it ever hangs)
//   release/workstation.mjs    the Resident's own computer (worker: reader / Chromium behind a policy proxy), run on a separate machine
//   release/client/dist/       the built website
//   release/data/              recipes and pieces
//   release/package.json       only the native/optional packages that cannot be bundled
// Usage: npm run bundle
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'release');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
execSync('npm run build -w client', { cwd: root, stdio: 'inherit' });
fs.cpSync(path.join(root, 'client/dist'), path.join(out, 'client/dist'), { recursive: true });
fs.cpSync(path.join(root, 'server/data'), path.join(out, 'data'), { recursive: true });
const external = ['better-sqlite3', 'discord.js', 'playwright'];
const common = { bundle: true, platform: 'node', format: 'esm', target: 'node20', minify: false, sourcemap: false, external, legalComments: 'none', banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } };
await esbuild.build({ ...common, entryPoints: [path.join(root, 'server/src/index.ts')], outfile: path.join(out, 'server.mjs') });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'server/src/resident/computer-worker.ts')], outfile: path.join(out, 'computer-worker.mjs') });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'server/src/resident/workstation/main.ts')], outfile: path.join(out, 'workstation.mjs') });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'server/src/resident/sandbox-worker.ts')], outfile: path.join(out, 'sandbox-worker.mjs') });
const sv = JSON.parse(fs.readFileSync(path.join(root, 'server/package.json'), 'utf8'));
const lock = (n) => (sv.dependencies?.[n] ?? sv.optionalDependencies?.[n] ?? '*');
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({ name: 'resident-release', private: true, type: 'module', version: sv.version ?? '0.0.0', dependencies: { 'better-sqlite3': lock('better-sqlite3') }, optionalDependencies: { 'discord.js': lock('discord.js'), playwright: '^1.49.0' } }, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'VERSION'), execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim() + '\n');
const size = (p) => execSync(`du -sk ${p}`).toString().split('\t')[0];
console.log(`release built: server.mjs ${Math.round(fs.statSync(path.join(out, 'server.mjs')).size / 1024)} KB, client ${size(path.join(out, 'client'))} KB`);
