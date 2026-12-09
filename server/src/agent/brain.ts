import type { World } from '../sim/world.js';

/** Cognitive hooks: planning, reflection, compression. Filled in by stage 3. */
export async function runBrainHooks(_w: World, _phase: 'pre' | 'post' = 'pre'): Promise<void> {}
