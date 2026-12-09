import * as THREE from 'three';
import type { Season } from '@town/shared';

/** How the town looks in each season: foliage, grass and ground colours, and the falling things in the air. */
const AUTUMN_LEAVES = ['#d9822b', '#c9552e', '#e2b13c', '#b3541e', '#cf7a2e'];
const BLOSSOM = ['#f4b6c8', '#f7cad9', '#efa6bd'];
const SNOW = '#eef4f7';
const tmp = new THREE.Color();

export type FoliageKind = 'tree' | 'conifer' | 'bush';

/** Colour of a foliage blob. `n` is any stable per-instance number (variant + index). */
export function foliageColor(out: THREE.Color, base: string, kind: FoliageKind, season: Season, n: number): THREE.Color {
  out.set(base);
  if (kind === 'conifer') {
    // evergreens stay green; winter dusts them with snow
    if (season === 'winter') out.lerp(tmp.set(SNOW), 0.42);
    else if (season === 'autumn') out.offsetHSL(0, -0.05, -0.02);
    return out;
  }
  switch (season) {
    case 'spring':
      if (kind === 'tree' && n % 3 === 0) out.set(BLOSSOM[n % BLOSSOM.length]);
      else out.lerp(tmp.set('#a5d86f'), 0.3);
      break;
    case 'autumn':
      out.set(AUTUMN_LEAVES[n % AUTUMN_LEAVES.length]);
      if (kind === 'bush') out.offsetHSL(0, -0.05, -0.06);
      break;
    case 'winter':
      out.lerp(tmp.set(SNOW), kind === 'tree' ? 0.82 : 0.72);
      break;
    default:
      break;
  }
  return out;
}

/** Ground colour for grass-like and path tiles. */
export function groundColor(out: THREE.Color, base: THREE.Color, kind: 'grass' | 'path', season: Season): THREE.Color {
  out.copy(base);
  if (kind === 'grass') {
    if (season === 'spring') out.lerp(tmp.set('#9ed473'), 0.22);
    else if (season === 'summer') out.offsetHSL(-0.004, 0.05, -0.015);
    else if (season === 'autumn') out.lerp(tmp.set('#c2a257'), 0.5);
    else out.lerp(tmp.set(SNOW), 0.86);
  } else if (season === 'winter') out.lerp(tmp.set('#e6ecee'), 0.42);
  else if (season === 'autumn') out.lerp(tmp.set('#c9a577'), 0.15);
  return out;
}

/** What falls past the camera on dry days: [colour palette, amount 0..1, size scale]. */
export const FALLING: Record<Season, { colors: string[]; amount: number; size: number }> = {
  spring: { colors: BLOSSOM, amount: 0.45, size: 0.8 },
  summer: { colors: ['#9cc86a', '#b8d878'], amount: 0.1, size: 0.7 },
  autumn: { colors: AUTUMN_LEAVES, amount: 1, size: 1.15 },
  winter: { colors: [SNOW], amount: 0, size: 1 },
};
