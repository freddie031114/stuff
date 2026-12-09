import type { Needs, Status } from '@town/shared';
import { clamp } from '../util/text.js';
import type { ObjectKind } from '@town/shared';

/** Per-tick need changes, scaled for a 5-game-minute tick. */
export function decayNeeds(needs: Needs, status: Status, minutesPerTick: number, hasJob = true): Needs {
  const k = minutesPerTick / 5;
  const sleeping = status === 'sleeping';
  const working = status === 'working';
  const talking = status === 'talking';
  const n = { ...needs };
  n.energy += sleeping ? 1.3 * k : working ? -0.4 * k : status === 'walking' ? -0.4 * k : -0.3 * k;
  n.hunger += sleeping ? -0.2 * k : -0.45 * k;
  n.social += sleeping ? 0 : talking ? 0.8 * k : -0.25 * k;
  n.fun += sleeping ? 0 : status === 'using' ? 0 : working ? -0.12 * k : -0.2 * k;
  n.purpose += sleeping ? 0 : working ? 0.35 * k : (hasJob ? -0.15 : -0.07) * k;
  return clampNeeds(n);
}

export function clampNeeds(n: Needs): Needs {
  return {
    energy: clamp(n.energy, 0, 100),
    hunger: clamp(n.hunger, 0, 100),
    social: clamp(n.social, 0, 100),
    fun: clamp(n.fun, 0, 100),
    purpose: clamp(n.purpose, 0, 100),
  };
}

export function applyDelta(needs: Needs, delta: Partial<Needs>): Needs {
  return clampNeeds({
    energy: needs.energy + (delta.energy ?? 0),
    hunger: needs.hunger + (delta.hunger ?? 0),
    social: needs.social + (delta.social ?? 0),
    fun: needs.fun + (delta.fun ?? 0),
    purpose: needs.purpose + (delta.purpose ?? 0),
  });
}

export interface ObjectEffect {
  verb: string;
  ticks: number;
  delta: Partial<Needs>;
  say?: string;
}

export const OBJECT_EFFECTS: Record<ObjectKind, ObjectEffect> = {
  bench: { verb: 'sits and watches the world go by', ticks: 3, delta: { energy: 6, fun: 4 } },
  counter: { verb: 'chats across the counter', ticks: 2, delta: { social: 4 } },
  bookshelf: { verb: 'browses the shelves and reads', ticks: 4, delta: { fun: 12, purpose: 3 } },
  anvil: { verb: 'hammers away on the anvil', ticks: 4, delta: { purpose: 9, fun: 5, energy: -3 } },
  table: { verb: 'sits at the table', ticks: 3, delta: { energy: 4, fun: 2 } },
  bed: { verb: 'lies down', ticks: 3, delta: { energy: 12 } },
  well: { verb: 'drops a coin down the well and makes a wish', ticks: 2, delta: { fun: 4, purpose: 2 } },
  fountain: { verb: 'watches the fountain splash', ticks: 2, delta: { fun: 6, energy: 2 } },
  stall: { verb: 'browses the market stall', ticks: 2, delta: { fun: 5 } },
  stage: { verb: 'performs on the stage', ticks: 4, delta: { fun: 12, purpose: 8, social: 6 } },
  desk: { verb: 'sorts papers at the desk', ticks: 3, delta: { purpose: 6 } },
  workbench: { verb: 'tinkers at the workbench', ticks: 4, delta: { purpose: 10, fun: 6, energy: -3 } },
  chair: { verb: 'rests in a chair', ticks: 3, delta: { energy: 6 } },
  flowerbed: { verb: 'tends the flowerbed', ticks: 3, delta: { purpose: 7, fun: 4 } },
  noticeboard: { verb: 'reads the noticeboard', ticks: 2, delta: { fun: 3, purpose: 2 } },
  pond: { verb: 'watches ripples spread across the pond', ticks: 3, delta: { fun: 8, energy: 3 } },
  dock: { verb: 'dangles a line off the dock', ticks: 4, delta: { fun: 10, energy: 3 } },
  swing: { verb: 'swings back and forth', ticks: 3, delta: { fun: 14, energy: -1 } },
  picnic: { verb: 'sprawls on the picnic blanket', ticks: 3, delta: { energy: 5, fun: 6 } },
  stove: { verb: 'cooks something at the stove', ticks: 3, delta: { hunger: 22, purpose: 2 } },
  forge: { verb: 'works the forge bellows', ticks: 3, delta: { purpose: 8, energy: -4 } },
  rack: { verb: 'rummages through the tool rack', ticks: 2, delta: { fun: 3, purpose: 3 } },
  shelf: { verb: 'looks over the shelves', ticks: 2, delta: { fun: 2 } },
  catalog: { verb: 'flips through the card catalog', ticks: 2, delta: { fun: 5, purpose: 4 } },
  armchair: { verb: 'sinks into the armchair', ticks: 3, delta: { energy: 8, fun: 3 } },
  appletree: { verb: 'picks an apple and crunches into it', ticks: 2, delta: { hunger: 14, fun: 4 } },
  chest: { verb: 'rummages through a chest', ticks: 2, delta: { fun: 2 } },
};
