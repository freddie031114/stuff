import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '../config.js';
import type { LLMProvider, LLMRawResult, LLMRequest } from './provider.js';

/** Extract a JSON object from model text (tolerates code fences / leading chatter). */
export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON object in model output');
  return JSON.parse(t.slice(start, end + 1));
}

export class AnthropicLLM implements LLMProvider {
  readonly name = 'anthropic';
  private client: Anthropic;
  constructor(private cfg: Config) {
    this.client = new Anthropic({ apiKey: cfg.anthropicKey, maxRetries: 1, timeout: 45_000 });
  }

  async complete(req: LLMRequest): Promise<LLMRawResult> {
    const model = req.smart ? this.cfg.modelSmart : this.cfg.model;
    const res = await this.client.messages.create({
      model,
      max_tokens: req.maxTokens ?? 700,
      system: req.system,
      messages: [{ role: 'user', content: `${req.prompt}\n\nRespond with ONE JSON object only.` }],
    });
    const text = res.content.map((b: any) => (b.type === 'text' ? b.text : '')).join('');
    return { value: extractJson(text), usage: { tokensIn: res.usage.input_tokens, tokensOut: res.usage.output_tokens, model } };
  }
}
