import type { LLMProvider, LLMRawResult, LLMRequest } from '../provider.js';
import type { Rng } from '../../util/rng.js';
import { mockDecide } from './decide.js';
import { mockConverse } from './converse.js';
import { mockReflect, mockPlan, mockSummary } from './stories.js';
import { mockNewcomer } from './newcomer.js';
import { mockGoal } from './goals.js';
import { mockDiary, mockNewspaper } from './chronicle.js';

/** Free, offline provider. Reads the structured `context`, never the prompt text. */
export class MockLLM implements LLMProvider {
  readonly name = 'mock';
  async complete(req: LLMRequest, rng: Rng): Promise<LLMRawResult> {
    const c = req.context;
    switch (req.kind) {
      case 'decide':
        return { value: mockDecide(c, rng) };
      case 'converse':
        return { value: mockConverse(c, rng) };
      case 'reflect':
        return { value: mockReflect(c, rng) };
      case 'plan':
        return { value: mockPlan(c, rng) };
      case 'diary':
        return { value: mockDiary(c, rng) };
      case 'newspaper':
        return { value: mockNewspaper(c, rng) };
      case 'summarise':
        return { value: mockSummary(c, rng) };
      case 'newcomer':
        return { value: mockNewcomer(c, rng) };
      case 'goal':
        return { value: mockGoal(c, rng) };
      default:
        throw new Error(`mock: unsupported kind ${(req as any).kind}`);
    }
  }
}
