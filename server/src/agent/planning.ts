import type { GameTime } from '@town/shared';
import type { CharacterState } from '../sim/state.js';
import type { PlanStep } from './types.js';

/** The plan step in force right now (latest step whose hour has started). */
export function currentPlanStep(c: CharacterState, time: GameTime): PlanStep | null {
  if (!c.plan.length || c.planDay !== time.day) {
    // before the morning plan is made, carry over yesterday's late steps only after midnight
    if (!c.plan.length) return null;
    if (c.planDay !== time.day && time.hour >= 6) return null;
  }
  let cur: PlanStep | null = null;
  for (const s of c.plan) if (s.hour <= time.hour) cur = s;
  return cur;
}
