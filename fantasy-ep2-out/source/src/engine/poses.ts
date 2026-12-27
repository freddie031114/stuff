// Poses are plain numbers, so they can be blended (getting up, falling, reaching).
import * as THREE from "three";
import { clamp, smooth } from "./kit";
import { Character } from "./rig";
import type { Word } from "./director";

type R = [number, number, number];
export type Pose = {
  by?: number; bz?: number; /** pitch of the whole figure about its feet */ rx?: number; rz?: number; ry?: number; lift?: number;
  torso?: R; head?: R; armL?: R; armR?: R; foreL?: R; foreR?: R; handL?: R; handR?: R; legL?: R; legR?: R; shinL?: R; shinR?: R;
};

const KEYS = ["torso", "head", "armL", "armR", "foreL", "foreR", "handL", "handR", "legL", "legR", "shinL", "shinR"] as const;
const REST: Record<(typeof KEYS)[number], R> = {
  torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, -0.07], armR: [0, 0, 0.07], foreL: [0, 0, 0], foreR: [0, 0, 0],
  handL: [0, 0, 0], handR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0, 0, 0], shinR: [0, 0, 0],
};

export function blend(a: Pose, b: Pose, k: number): Pose {
  const u = clamp(k), out: Pose = {};
  for (const n of ["by", "bz", "rx", "rz", "ry", "lift"] as const) out[n] = (a[n] ?? 0) + ((b[n] ?? 0) - (a[n] ?? 0)) * u;
  for (const n of KEYS) {
    const x = a[n] ?? REST[n], y = b[n] ?? REST[n];
    out[n] = [x[0] + (y[0] - x[0]) * u, x[1] + (y[1] - x[1]) * u, x[2] + (y[2] - x[2]) * u];
  }
  return out;
}

/** Run through [time, pose] keys, easing between neighbours. */
export function keys(t: number, list: [number, Pose][]): Pose {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (t < list[i][0]) return blend(list[i - 1][1], list[i][1], smooth((t - list[i - 1][0]) / (list[i][0] - list[i - 1][0])));
  return list[list.length - 1][1];
}

export function pose(c: Character, p: Pose) {
  for (const n of KEYS) {
    const v = p[n];
    if (v) c[n].rotation.set(v[0], v[1], v[2]);
  }
  if (p.by) c.body.position.y = p.by;
  if (p.bz) c.body.position.z = p.bz;
  c.root.rotation.order = "YXZ";
  if (p.rx) c.root.rotation.x = p.rx;
  if (p.rx && Math.abs(p.rx) > 0.5 && c.shadow) c.shadow.visible = false;
  if (p.rz) c.root.rotation.z = p.rz;
  if (p.ry) c.root.rotation.y += p.ry;
  if (p.lift) c.root.position.y += p.lift * c.size;
  return c;
}

export const STAND: Pose = {};
export const KNEEL: Pose = { by: -0.62, legL: [-1.2, 0, 0], shinL: [1.2, 0, 0], legR: [0.1, 0, 0], shinR: [1.55, 0, 0], torso: [0.14, 0, 0] };
export const KNEELBOTH: Pose = { by: -0.66, legL: [-0.12, 0, 0], shinL: [1.66, 0, 0], legR: [-0.02, 0, 0], shinR: [1.6, 0, 0], torso: [0.18, 0, 0] };
export const SIT: Pose = { by: -1.4, legL: [-2.0, 0, -0.08], shinL: [2.1, 0, 0], legR: [-2.0, 0, 0.08], shinR: [2.1, 0, 0], torso: [0.1, 0, 0], armL: [-0.75, 0, -0.18], armR: [-0.75, 0, 0.18], foreL: [-0.6, 0, 0.2], foreR: [-0.6, 0, -0.2] };
/** Sitting on a kitchen chair: thighs level, shins down. */
export const CHAIR: Pose = { by: -0.86, legL: [-1.52, 0, -0.06], shinL: [1.5, 0, 0], legR: [-1.52, 0, 0.06], shinR: [1.5, 0, 0], torso: [0.04, 0, 0] };
/** Seated with the forearms resting on the table. */
export const ATTABLE: Pose = { ...CHAIR, torso: [0.12, 0, 0], armL: [-0.55, 0, -0.05], armR: [-0.55, 0, 0.05], foreL: [-1.15, 0, 0.45], foreR: [-1.15, 0, -0.45] };
/** Cradling something small against the chest. */
export const CRADLE: Pose = { torso: [0.08, 0, 0], head: [0.28, 0, 0.1], armL: [-0.45, 0, 0.12], armR: [-0.45, 0, -0.12], foreL: [-1.45, 0, 0.75], foreR: [-1.45, 0, -0.75] };
export const SPRAWL: Pose = { by: -1.55, legL: [-1.55, 0, -0.16], shinL: [0.25, 0, 0], legR: [-1.75, 0, 0.14], shinR: [0.75, 0, 0], torso: [-0.3, 0, 0], armL: [0.75, 0, -0.45], armR: [0.6, 0, 0.5], foreL: [-0.2, 0, 0], head: [0.1, 0, 0] };
export const LIE: Pose = { rx: -Math.PI / 2, lift: 0.56, armL: [0, 0, -0.5], armR: [0.05, 0, 0.62], legL: [0, 0, -0.07], legR: [-0.1, 0, 0.09], shinR: [0.2, 0, 0], head: [0.06, 0.35, 0.1] };
export const FOURS: Pose = { by: -0.95, torso: [1.15, 0, 0], head: [-0.75, 0, 0], armL: [-1.2, 0, -0.12], armR: [-1.2, 0, 0.12], foreL: [-0.05, 0, 0], legL: [-0.35, 0, -0.05], shinL: [1.75, 0, 0], legR: [0.05, 0, 0.05], shinR: [1.5, 0, 0] };
export const HUNCH: Pose = { by: -0.12, torso: [0.36, 0, 0.05], head: [-0.2, 0, -0.06], armL: [0.12, 0, -0.1], armR: [-0.35, 0, 0.12], foreR: [-0.15, 0, 0], legL: [-0.3, 0, -0.1], shinL: [0.45, 0, 0], legR: [0.18, 0, 0.1], shinR: [0.14, 0, 0] };
export const GUARD: Pose = { by: -0.16, torso: [0.16, -0.28, 0], head: [-0.08, 0.26, 0], armR: [-1.05, 0, 0.22], foreR: [-0.85, 0, -0.1], armL: [-0.75, 0, -0.22], foreL: [-1.15, 0, 0.25], legL: [-0.45, 0, -0.14], shinL: [0.45, 0, 0], legR: [0.35, 0, 0.14], shinR: [0.2, 0, 0] };
export const SWINGUP: Pose = { ...GUARD, torso: [-0.12, -0.55, 0], armR: [-2.7, 0, 0.3], foreR: [-0.6, 0, 0], head: [0, 0.5, 0] };
export const SWINGDOWN: Pose = { ...GUARD, by: -0.34, torso: [0.42, 0.45, 0], armR: [-0.85, 0, -0.35], foreR: [-0.2, 0, 0], head: [-0.25, -0.4, 0], legL: [-0.8, 0, -0.14], shinL: [0.8, 0, 0] };
export const OFFER: Pose = { torso: [0.26, -0.1, 0], head: [-0.06, 0.1, 0], armR: [-1.22, 0, -0.14], foreR: [-0.2, 0, 0], handR: [-0.2, 1.4, 0.35], armL: [0.1, 0, -0.14], legL: [-0.22, 0, -0.08], shinL: [0.2, 0, 0], legR: [0.14, 0, 0.08] };
export const OFFERLOW: Pose = { ...OFFER, by: -0.3, torso: [0.55, -0.1, 0], head: [-0.3, 0.1, 0], armR: [-1.18, 0, -0.1], legL: [-0.55, 0, -0.1], shinL: [0.6, 0, 0], legR: [0.2, 0, 0.1], shinR: [0.4, 0, 0] };
export const REACH: Pose = { armR: [-1.55, 0, -0.12], foreR: [-0.12, 0, 0] };
export const GRABARM: Pose = { torso: [0.34, 0.1, 0], head: [-0.2, 0, 0], armR: [-1.45, 0, -0.32], foreR: [-0.12, 0, 0], armL: [0.45, 0, -0.3], legL: [-0.55, 0, -0.1], shinL: [0.55, 0, 0], legR: [0.45, 0, 0.1], shinR: [0.25, 0, 0] };
export const POINT: Pose = { armR: [-1.5, 0, 0.1], foreR: [-0.05, 0, 0], torso: [0.08, -0.15, 0] };
export const FISTBUMP: Pose = { armR: [-1.05, 0, -0.35], foreR: [-0.55, 0, 0], torso: [0.1, 0, 0] };
export const SHIELD: Pose = { torso: [-0.18, 0.2, 0], head: [0.2, -0.15, 0.1], armL: [-1.7, 0, 0.45], foreL: [-1.3, 0, 0.2], armR: [-1.0, 0, 0.3], foreR: [-1.1, 0, -0.2], legL: [-0.4, 0, -0.14], legR: [0.3, 0, 0.14], shinL: [0.3, 0, 0] };
export const SLUMP: Pose = { torso: [0.22, 0, 0], head: [0.34, 0, 0], armL: [0.08, 0, -0.04], armR: [0.08, 0, 0.04] };
export const FLAIL: Pose = { torso: [-0.3, 0, 0.1], head: [-0.25, 0, 0.1], armL: [-2.2, 0, -0.7], armR: [-1.8, 0, 0.9], foreL: [-0.5, 0, 0], foreR: [-0.4, 0, 0], legL: [-1.0, 0, -0.2], shinL: [0.9, 0, 0], legR: [-0.3, 0, 0.3], shinR: [0.6, 0, 0] };

export function walk(phase: number, amp = 0.55): Pose {
  const s = Math.sin(phase), c = Math.cos(phase);
  return {
    by: -Math.abs(c) * 0.06 * amp,
    legL: [s * amp, 0, 0], legR: [-s * amp, 0, 0],
    shinL: [Math.max(0, c) * amp * 1.1, 0, 0], shinR: [Math.max(0, -c) * amp * 1.1, 0, 0],
    armL: [-s * amp * 0.8, 0, -0.09], armR: [s * amp * 0.8, 0, 0.09],
    foreL: [-0.2 * amp, 0, 0], foreR: [-0.2 * amp, 0, 0],
    torso: [0.06 * amp, s * 0.07 * amp, 0],
  };
}
export function run(phase: number): Pose {
  const w = walk(phase, 1.05);
  return { ...w, torso: [0.34, Math.sin(phase) * 0.14, 0], head: [-0.22, 0, 0], foreL: [-1.3, 0, 0], foreR: [-1.3, 0, 0] };
}
/** Small breathing and weight shift so nobody is a statue. */
export function breathe(c: Character, t: number, k = 1, ph = 0) {
  c.torso.rotation.x += Math.sin(t * 2.1 + ph) * 0.014 * k;
  c.torso.position.y += Math.sin(t * 2.1 + ph) * 0.018 * k;
  c.head.rotation.z += Math.sin(t * 1.3 + ph * 2) * 0.012 * k;
  c.armL.rotation.z -= Math.sin(t * 2.1 + ph) * 0.012 * k;
  c.armR.rotation.z += Math.sin(t * 2.1 + ph) * 0.012 * k;
  return c;
}

/** Turn the head (and a little of the chest) toward a point. */
export function lookAt(c: Character, target: THREE.Vector3, k = 1) {
  const head = c.headPos();
  const d = target.clone().sub(head);
  let yaw = Math.atan2(d.x, d.z) - c.root.rotation.y - c.torso.rotation.y;
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  c.torso.rotation.y += clamp(yaw * 0.22, -0.3, 0.3) * k;
  c.head.rotation.y = clamp(yaw * 0.82, -1.15, 1.15) * k;
  c.head.rotation.x = clamp(-pitch * 0.85, -0.55, 0.55) * k - c.torso.rotation.x * 0.5;
  return c;
}

/** How far the mouth is open at time t for a speaker's quoted words. */
export function mouth(words: Word[], t: number, who: Word["who"]) {
  for (const w of words) {
    if (w.who !== who) continue;
    if (t >= w.s - 0.03 && t <= w.e + 0.03) {
      const u = (t - w.s) / Math.max(0.08, w.e - w.s);
      const syl = Math.max(1, Math.round(w.w.length / 3.2));
      return 0.25 + 0.75 * Math.abs(Math.sin(u * Math.PI * syl));
    }
  }
  return 0;
}
