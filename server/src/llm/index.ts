import type { Config } from '../config.js';
import { LLMService, type LLMProvider } from './provider.js';
import { MockLLM } from './mock/index.js';

export function createLLM(cfg: Config, opts: { forceMock?: boolean } = {}): LLMService {
  const mock = new MockLLM();
  let primary: LLMProvider = mock;
  if (!opts.forceMock && cfg.llmProvider === 'anthropic' && cfg.anthropicKey) {
    // loaded lazily so the SDK isn't required in mock mode
    primary = new LazyAnthropic(cfg);
  }
  return new LLMService({ primary, mock, dailyCap: cfg.dailyCallCap, priceIn: cfg.priceIn, priceOut: cfg.priceOut });
}

class LazyAnthropic implements LLMProvider {
  readonly name = 'anthropic';
  private impl: LLMProvider | null = null;
  constructor(private cfg: Config) {}
  async complete(req: any, rng: any) {
    if (!this.impl) {
      const { AnthropicLLM } = await import('./anthropic.js');
      this.impl = new AnthropicLLM(this.cfg);
    }
    return this.impl.complete(req, rng);
  }
}
