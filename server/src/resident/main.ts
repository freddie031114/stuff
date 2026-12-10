import { loadResidentConfig, type ResidentConfig } from './config.js';
import { Resident } from './resident.js';
import { ResidentRunner } from './runner.js';
import { VisitorDesk } from './visitors.js';
import { buildResidentApp } from './api.js';
import { Outside } from './outside/index.js';
import { registerPanel } from './panel.js';
import { Alerts } from './alerts.js';

export function banner(cfg: ResidentConfig, live: boolean): string[] {
  const lines = [`[resident] provider=${cfg.provider}${live ? ' (LIVE: real API calls cost money)' : ' (mock: no cost, no network)'}  world seed ${cfg.worldSeed}  difficulty ${cfg.difficulty}  speed ${cfg.lifeSpeed} game days/day`];
  if (live) {
    lines.push('', '################################################################', '#  PAID API KEYS ONLY.                                          #', '#  Free Gemini tier: Google may TRAIN on your prompts.           #', '#  Discord forbids using message content to train AI.           #', '#  Visitor and Discord text is never sent to a provider whose    #', '#  tier is unknown. See docs/COST.md.                            #', '################################################################', '');
    lines.push(`[resident] daily budget cap: $${cfg.dailyBudgetUsd.toFixed(2)} (RESIDENT_DAILY_BUDGET_USD); at the cap the Resident rests.`);
  }
  return lines;
}

export async function startResident(env: NodeJS.ProcessEnv = process.env) {
  const cfg = loadResidentConfig(env);
  const r = new Resident(cfg);
  for (const l of banner(cfg, r.llm.live)) console.log(l);
  if (cfg.provider !== 'mock' && !r.llm.live) console.warn(`[resident] RESIDENT_PROVIDER=${cfg.provider} but the API key is missing: running in mock mode (features that need the key are off).`);
  r.alerts = Alerts.fromEnv(r, env);
  if (r.alerts.enabled) console.log('[resident] phone alerts (ntfy) are ON for moments of intensity >= ' + (Number(env.RESIDENT_NTFY_MIN) || 8));
  const runner = new ResidentRunner(r);
  const desk = new VisitorDesk(r);
  const outside = new Outside(r, desk, env);
  const app = await buildResidentApp({ r, runner, desk, extra: (a) => { registerPanel(a, { r, runner, desk, outside }); } });
  await outside.start();
  await app.listen({ port: cfg.port, host: cfg.host });
  runner.start();
  console.log(`[resident] ${r.me.name ?? 'Unnamed'} is alive at ${r.engine.time.label}. http://localhost:${cfg.port}  (one tick every ${r.secondsPerTick.toFixed(1)}s)`);
  let closing = false;
  const shutdown = async (sig: string) => {
    if (closing) return;
    closing = true;
    console.log(`[resident] ${sig}: saving and shutting down`);
    runner.stop();
    await outside.stop();
    r.save();
    await app.close();
    r.mem.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  return { r, app, runner, desk, outside };
}
