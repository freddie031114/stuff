import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The app root (where client/dist and data/ live). RESIDENT_ROOT overrides it for the prebuilt release bundle. */
export const ROOT = process.env.RESIDENT_ROOT ? path.resolve(process.env.RESIDENT_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Load .env from repo root if present (Node 20.12+/22).
try {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath) && typeof (process as any).loadEnvFile === 'function') (process as any).loadEnvFile(envPath);
} catch {
  /* ignore malformed .env */
}

const num = (v: string | undefined, d: number) => {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : d;
};

export interface Config {
  port: number;
  host: string;
  dbPath: string;
  tickMs: number;
  tickGameMinutes: number;
  idleSlowdown: number;
  seed: number;
  llmProvider: 'mock' | 'anthropic';
  anthropicKey: string;
  model: string;
  modelSmart: string;
  dailyCallCap: number;
  priceIn: number;
  priceOut: number;
  adminToken: string;
  maxCharacters: number;
  newcomerChancePerDay: number;
  /** optional RSS/Atom feed whose headlines reach the town as hearsay (empty = off) */
  rssUrl: string;
  rssEveryMin: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dbRaw = env.DB_PATH || 'data/town.db';
  return {
    port: num(env.PORT, 8787),
    host: env.HOST || '0.0.0.0',
    dbPath: dbRaw === ':memory:' ? dbRaw : path.isAbsolute(dbRaw) ? dbRaw : path.join(ROOT, dbRaw),
    tickMs: num(env.TICK_MS, 10000),
    tickGameMinutes: num(env.TICK_GAME_MINUTES, 5),
    idleSlowdown: num(env.IDLE_SLOWDOWN, 0),
    seed: num(env.TOWN_SEED, 1337),
    llmProvider: env.LLM_PROVIDER === 'anthropic' ? 'anthropic' : 'mock',
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    model: env.TOWN_MODEL || 'claude-haiku-5-5',
    modelSmart: env.TOWN_MODEL_SMART || env.TOWN_MODEL || 'claude-sonnet-5-5',
    dailyCallCap: num(env.DAILY_CALL_CAP, 2000),
    priceIn: num(env.PRICE_IN_PER_MTOK, 1),
    priceOut: num(env.PRICE_OUT_PER_MTOK, 5),
    adminToken: env.ADMIN_TOKEN || '',
    maxCharacters: num(env.MAX_CHARACTERS, 8),
    newcomerChancePerDay: num(env.NEWCOMER_CHANCE_PER_DAY, 0.25),
    rssUrl: env.RSS_URL || '',
    rssEveryMin: Math.max(5, num(env.RSS_EVERY_MIN, 60)),
  };
}
