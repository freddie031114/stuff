import path from 'node:path';
import { ROOT } from '../config.js';
import { parsePlan, type RouterPlan } from './router.js';

export type Provider = 'mock' | 'anthropic' | 'gemini';
export type Role = 'routine' | 'reflect' | 'revision';

export interface Price { in: number; out: number; cached: number; /** multiplier applied when one prompt exceeds longAt tokens */ longMult?: number; longAt?: number }

/** USD per million tokens. EDITABLE (RESIDENT_PRICES_JSON) because providers change prices. Values as of the build date. */
export const DEFAULT_PRICES: Record<string, Price> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cached: 0.01, longMult: 5, longAt: 100_000 },
  'claude-sonnet-5-5': { in: 2, out: 10, cached: 0.1 },
  'gemini-4-hydrogen': { in: 1.5, out: 7.5, cached: 0.075 },
  // assumed paid-tier prices for the router's models (only used once RESIDENT_PAID_TIER_CONFIRMED=true; free-tier calls cost $0). Override with RESIDENT_PRICES_JSON.
  'gemini-3.5-flash-lite': { in: 0.1, out: 0.4, cached: 0.01 },
  'gemini-3.8-flash': { in: 0.5, out: 3, cached: 0.05 },
  'gemma-4-26b-a4b-it': { in: 0, out: 0, cached: 0 },
  'gemma-4-31b-it': { in: 0, out: 0, cached: 0 },
  'gemini-3.1-flash-lite': { in: 0.25, out: 1.5, cached: 0.025 },
  'gemini-2.5-flash-lite': { in: 0.1, out: 0.4, cached: 0.01 },
};

export interface ResidentConfig {
  provider: Provider;
  models: Record<Role, string>;
  anthropicKey: string;
  geminiKey: string;
  anthropicBaseUrl: string;
  geminiBaseUrl: string;
  prices: Record<string, Price>;
  /** multi-model free-tier rotation (RESIDENT_ROUTER=free or RESIDENT_MODEL_TIERS_JSON); null = one model per role */
  router: RouterPlan | null;
  dailyBudgetUsd: number;
  heartbeatSeconds: number;
  lifeSpeed: number;
  worldSeed: number;
  difficulty: 'gentle' | 'normal';
  dbPath: string;
  selfDir: string;
  port: number;
  host: string;
  thinking: boolean;
  /** hard ceiling on prompt size (characters) so it never nears the long-prompt price tier */
  maxPromptChars: number;
  panelPassword: string;
  /** off | fake | on */
  webMode: string;
  /** the owner attests the provider key is on a PAID tier (visitor/Discord text may then be sent to it) */
  paidTierConfirmed: boolean;
  /** the owner has accepted that visitor CHAT messages may be processed by a free-tier AI service (never Discord text) */
  visitorChatLlm: boolean;
  allowBonus: boolean;
  adminToken: string;
}

const num = (v: string | undefined, d: number) => {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : d;
};

export function loadResidentConfig(env: NodeJS.ProcessEnv = process.env): ResidentConfig {
  const provider = (['anthropic', 'gemini'].includes(env.RESIDENT_PROVIDER ?? '') ? env.RESIDENT_PROVIDER : 'mock') as Provider;
  const dbRaw = env.RESIDENT_DB_PATH || 'data/resident.db';
  const dbPath = dbRaw === ':memory:' ? dbRaw : path.isAbsolute(dbRaw) ? dbRaw : path.join(ROOT, dbRaw);
  let prices = { ...DEFAULT_PRICES };
  if (env.RESIDENT_PRICES_JSON) {
    try {
      prices = { ...prices, ...JSON.parse(env.RESIDENT_PRICES_JSON) };
    } catch {
      /* keep defaults */
    }
  }
  const claude = provider === 'anthropic';
  return {
    provider,
    models: {
      routine: env.RESIDENT_MODEL_ROUTINE || (claude ? 'claude-haiku-5-5' : ''),
      reflect: env.RESIDENT_MODEL_REFLECT || (claude ? 'claude-haiku-5-5' : ''),
      revision: env.RESIDENT_MODEL_REVISION || (claude ? 'claude-sonnet-5-5' : ''),
    },
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    geminiKey: env.GEMINI_API_KEY || '',
    anthropicBaseUrl: env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com',
    geminiBaseUrl: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
    prices,
    router: provider === 'gemini' && (env.RESIDENT_ROUTER === 'free' || env.RESIDENT_MODEL_TIERS_JSON) ? parsePlan(env.RESIDENT_MODEL_TIERS_JSON) : null,
    dailyBudgetUsd: num(env.RESIDENT_DAILY_BUDGET_USD, 1.5),
    heartbeatSeconds: Math.max(1, num(env.RESIDENT_HEARTBEAT_SECONDS, 180)),
    lifeSpeed: Math.max(0.1, num(env.RESIDENT_LIFE_SPEED, 4)),
    worldSeed: num(env.RESIDENT_WORLD_SEED, 20240601),
    difficulty: env.RESIDENT_DIFFICULTY === 'normal' ? 'normal' : 'gentle',
    dbPath,
    selfDir: env.RESIDENT_SELF_DIR || path.join(ROOT, 'data', 'self'),
    port: num(env.PORT, 8787),
    host: env.HOST || '0.0.0.0',
    thinking: env.RESIDENT_THINKING !== 'false',
    maxPromptChars: num(env.RESIDENT_MAX_PROMPT_CHARS, 60_000),
    panelPassword: env.RESIDENT_PANEL_PASSWORD || '',
    webMode: ['fake', 'on'].includes(env.RESIDENT_WEB ?? '') ? (env.RESIDENT_WEB as string) : 'off',
    paidTierConfirmed: env.RESIDENT_PAID_TIER_CONFIRMED === 'true',
    visitorChatLlm: env.RESIDENT_VISITOR_CHAT_LLM === 'true',
    allowBonus: env.RESIDENT_ALLOW_BONUS === 'true',
    adminToken: env.ADMIN_TOKEN || '',
  };
}
