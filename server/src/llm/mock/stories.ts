// Placeholders: filled in by later stages (reflection, planning, diaries, newspaper, summaries, newcomers).
import type { Rng } from '../../util/rng.js';

export function mockReflect(_c: any, _rng: Rng): any {
  return { insights: [{ text: 'I should think about what has been happening lately.', importance: 5, sources: [] }] };
}
export function mockPlan(_c: any, _rng: Rng): any {
  return { intention: 'Get through the day.', steps: [{ hour: 8, activity: 'wake up', place: 'home' }, { hour: 12, activity: 'lunch', place: 'cafe' }, { hour: 20, activity: 'relax', place: 'square' }] };
}
export function mockDiary(_c: any, _rng: Rng): any {
  return { text: 'Another day.' };
}
export function mockNewspaper(_c: any, _rng: Rng): any {
  return { headline: 'Nothing happened', tagline: '', stories: [] };
}
export function mockSummary(_c: any, _rng: Rng): any {
  return { summary: 'Things happened.' };
}
export function mockNewcomer(_c: any, _rng: Rng): any {
  return {};
}
