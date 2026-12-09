import { loadConfig } from './config.js';
import { TownDb } from './db/db.js';
import { createLLM } from './llm/index.js';
import { SimRuntime } from './sim/runtime.js';
import { buildApp } from './api/app.js';

const cfg = loadConfig();
const db = new TownDb(cfg.dbPath);
const llm = createLLM(cfg);
const rt = new SimRuntime(cfg, db, llm);
const app = await buildApp(rt);

await app.listen({ port: cfg.port, host: cfg.host });
rt.start();
console.log(`[tiny-town] server on http://localhost:${cfg.port}  llm=${llm.stats.provider}  tick=${cfg.tickMs}ms (${cfg.tickGameMinutes} game min)  resumed at ${rt.world.time.label}`);
if (cfg.llmProvider === 'anthropic' && !cfg.anthropicKey) console.warn('[tiny-town] LLM_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty: running in mock mode');

let closing = false;
async function shutdown(sig: string) {
  if (closing) return;
  closing = true;
  console.log(`[tiny-town] ${sig}: saving and shutting down`);
  rt.stop();
  await app.close();
  db.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
