/**
 * How the Resident moves. Pure maths, no 3D library, so it can be unit-tested:
 *  - a walker that follows its target along a curve (limited turn rate, acceleration and braking), with a speed that follows its mood
 *  - a gait (steps, arm swing, sway, bob) driven by distance walked
 *  - a library of idle and purposeful animations, chosen from mood, time of day, weather, place and what it is about to do
 *  - a pose blender: every animation only sets a TARGET pose, and the pose eases toward it, so nothing ever snaps.
 */
export type Tone = 'low' | 'tense' | 'calm' | 'bright';
export interface Pose { yaw: number; lean: number; roll: number; crouch: number; hop: number; aLx: number; aLo: number; aRx: number; aRo: number; jitter: number }
export const REST: Pose = { yaw: 0, lean: 0, roll: 0, crouch: 0, hop: 0, aLx: 0, aLo: 0.18, aRx: 0, aRo: 0.18, jitter: 0 };
export type AnimId = 'look' | 'sit' | 'stretch' | 'inspect' | 'wave' | 'sleep' | 'warm' | 'stars' | 'stumble' | 'shiver' | 'shake' | 'joy' | 'work' | 'carry' | 'arrive' | 'stand';

export interface Ctx {
  tone: Tone; status: string; hour: number; daylight: number; weather: string; season: string;
  energy: number; warmth: number; minNeed: number; carrying: boolean; nearFire: boolean; nearFind: boolean; chattingRecently: boolean; wasRaining: boolean; reduce: boolean;
}

// ---------------------------------------------------------------------------------------------- walking
export interface Walker { x: number; z: number; hdg: number; spd: number }
export interface WalkParams { cruise: number; accel: number; turn: number }
export interface WalkStep { moving: boolean; arrived: boolean; turnRate: number; dist: number }

/** how fast it wants to go: hurried when something is urgent or it is tense, a stroll when calm, slow when sad or worn out */
export function cruiseFor(c: Pick<Ctx, 'tone' | 'energy' | 'minNeed'>): number {
  let v = c.tone === 'tense' ? 2.5 : c.tone === 'bright' ? 1.9 : c.tone === 'low' ? 0.9 : 1.45;
  if (c.minNeed < 18) v = Math.max(v, 2.3);            // something is urgent: hurry
  if (c.energy < 25) v *= 0.7;                          // worn out
  return v;
}

/** advance one frame toward (tx, tz): accelerate, brake before the goal, and turn at a limited rate so paths curve */
export function stepWalker(w: Walker, tx: number, tz: number, dt: number, p: WalkParams): WalkStep {
  const dx = tx - w.x, dz = tz - w.z, dist = Math.hypot(dx, dz);
  if (dist < 0.04 && w.spd < 0.3) { w.x = tx; w.z = tz; w.spd = 0; return { moving: false, arrived: true, turnRate: 0, dist: 0 }; }
  const want = Math.atan2(dx, dz);
  let d = want - w.hdg; d = Math.atan2(Math.sin(d), Math.cos(d));
  const turnRate = Math.max(-p.turn, Math.min(p.turn, d * 7));
  w.hdg += turnRate * dt;
  const far = dist > 10 ? 3 : 1;                                        // far behind (fast-forward, a jump): catch up quickly
  const align = Math.abs(d) > 1.1 ? 0.25 : Math.max(0.35, Math.cos(d)); // mostly turn on the spot when facing the wrong way
  const brake = Math.sqrt(2 * p.accel * dist);
  const goal = Math.min(p.cruise * far, brake) * align;
  const dv = goal - w.spd; w.spd += Math.max(-p.accel * 1.6 * dt, Math.min(p.accel * dt, dv));
  const step = w.spd * dt;
  if (step >= dist) { w.x = tx; w.z = tz; w.spd = Math.min(w.spd, 0.2); } else { w.x += Math.sin(w.hdg) * step; w.z += Math.cos(w.hdg) * step; }
  return { moving: true, arrived: false, turnRate, dist };
}

/** feet, arms, body bob and sway for a walking speed and a stride phase (radians) */
export function gait(spd: number, phase: number, mood: Tone) {
  const k = Math.min(1, spd / 2.2);
  const lively = mood === 'bright' ? 1.25 : mood === 'low' ? 0.6 : 1;
  const s = Math.sin(phase), c = Math.cos(phase);
  return {
    footL: { lift: Math.max(0, s) * 0.11 * k * lively, fwd: c * 0.2 * k }, footR: { lift: Math.max(0, -s) * 0.11 * k * lively, fwd: -c * 0.2 * k },
    armSwing: c * 0.7 * k * lively, bob: Math.abs(s) * 0.075 * k * lively, sway: s * 0.07 * k, forwardLean: 0.04 + 0.1 * k * (mood === 'low' ? 1.6 : 1),
  };
}

// ---------------------------------------------------------------------------------------------- the animation library
type P = Partial<Pose>;
const sin = Math.sin;
export const ANIMS: Record<AnimId, { dur: [number, number]; pose: (u: number, c: Ctx) => P }> = {
  stand: { dur: [3, 6], pose: (u) => ({ lean: sin(u * 1.2) * 0.02 }) },
  look: { dur: [4, 8], pose: (u) => ({ yaw: sin(u * 0.9) * 0.9, lean: 0.02, aLo: 0.2 + sin(u * 0.7) * 0.04 }) },
  sit: { dur: [7, 14], pose: (u) => ({ crouch: 0.85, lean: 0.12, aLx: -0.5, aRx: -0.5, aLo: 0.3, aRo: 0.3, yaw: sin(u * 0.35) * 0.3 }) },
  stretch: { dur: [3, 4.5], pose: (u) => { const k = Math.min(1, u / 0.9) * (1 - Math.max(0, (u - 2.6) / 1)); return { aLx: -2.9 * k, aRx: -2.9 * k, aLo: 0.5 * k, aRo: 0.5 * k, lean: -0.22 * k, hop: 0.05 * k }; } },
  inspect: { dur: [3, 6], pose: (u) => ({ lean: 0.38, crouch: 0.25, aLx: -0.7, aRx: -0.9 + sin(u * 2) * 0.15, yaw: sin(u * 0.8) * 0.35 }) },
  wave: { dur: [2.5, 3.5], pose: (u) => ({ aRo: 2.2 + sin(u * 9) * 0.35, aRx: -0.1, lean: -0.04, hop: Math.max(0, sin(u * 3)) * 0.02 }) },
  sleep: { dur: [10, 20], pose: (u) => ({ roll: Math.PI / 2.4, crouch: 0.55, aLx: -0.9, aRx: -0.9, aLo: 0.05, aRo: 0.05, lean: 0.1 + sin(u * 1.4) * 0.02 }) },
  warm: { dur: [6, 12], pose: (u) => ({ lean: 0.14, aLx: -1.35 + sin(u * 2.3) * 0.08, aRx: -1.35 + sin(u * 2.3 + 1) * 0.08, aLo: 0.2, aRo: 0.2, crouch: 0.1 }) },
  stars: { dur: [6, 12], pose: (u) => ({ lean: -0.32, yaw: sin(u * 0.25) * 0.5, aLo: 0.35, aRo: 0.35 }) },
  stumble: { dur: [1.4, 1.8], pose: (u) => { const k = u < 0.35 ? u / 0.35 : Math.max(0, 1 - (u - 0.35) / 1.0); return { lean: 0.55 * k, aLx: -2.2 * k, aRx: -1.8 * k, aLo: 1.1 * k, aRo: 1.1 * k, hop: -0.03 * k, roll: sin(u * 14) * 0.12 * k }; } },
  shiver: { dur: [4, 8], pose: (u) => ({ jitter: 1, lean: 0.12, crouch: 0.2, aLx: -0.9, aRx: -0.9, aLo: -0.1, aRo: -0.1, roll: sin(u * 40) * 0.02 }) },
  shake: { dur: [1.4, 1.8], pose: (u) => ({ yaw: sin(u * 30) * 0.7 * Math.max(0, 1 - u / 1.5), roll: sin(u * 24) * 0.1 * Math.max(0, 1 - u / 1.5), aLo: 0.6, aRo: 0.6 }) },
  joy: { dur: [1.8, 2.6], pose: (u) => { const h = Math.abs(sin(u * 4.2)); return { hop: h * 0.4 * (u < 2.2 ? 1 : 0), aLx: -2.6, aRx: -2.6, aLo: 0.8, aRo: 0.8, crouch: (1 - h) * 0.12, yaw: sin(u * 2.1) * 0.5 }; } },
  work: { dur: [2, 4], pose: (u) => ({ lean: 0.22 + sin(u * 5) * 0.08, aLx: -0.9 + sin(u * 5) * 0.8, aRx: -0.9 - sin(u * 5) * 0.8, crouch: 0.12 }) },
  carry: { dur: [1, 2], pose: () => ({ aLx: -1.15, aRx: -1.15, aLo: 0.05, aRo: 0.05, lean: -0.05 }) },
  arrive: { dur: [0.5, 0.9], pose: (u) => ({ lean: 0.2 * Math.sin(Math.min(1, u / 0.7) * Math.PI), crouch: 0.1, yaw: 0 }) },
};
const SOFT_IDLES: AnimId[] = ['look', 'sit', 'stand'];

/** pick an idle animation from the situation; `rnd` is a 0..1 generator so tests can be deterministic */
export function chooseIdle(c: Ctx, rnd: () => number): AnimId {
  const w: Array<[AnimId, number]> = [['look', 3], ['stand', 1.5]];
  const night = c.daylight < 0.3, cold = c.season === 'winter' || c.weather === 'snow' || c.warmth < 35;
  if (night && c.weather === 'clear') w.push(['stars', 3.5]);
  if (c.nearFire && (night || cold)) w.push(['warm', 5]);
  if (cold && !c.nearFire) w.push(['shiver', c.warmth < 30 ? 4 : 1.5]);
  if (c.wasRaining && c.weather !== 'rain' && c.weather !== 'storm') w.push(['shake', 6]);
  if (c.energy < 40) w.push(['sit', 4]); else w.push(['sit', 0.7]);
  if (c.hour >= 5 && c.hour <= 9) w.push(['stretch', 3]); else w.push(['stretch', 0.6]);
  if (c.nearFind) w.push(['inspect', 4]); else w.push(['inspect', 0.8]);
  if (c.chattingRecently) w.push(['wave', 4]);
  if (c.tone === 'bright') w.push(['joy', 2.5]);
  if (c.tone === 'tense') w.push(['look', 3]);
  if (c.tone === 'low') w.push(['sit', 2]);
  let list = w;
  if (c.reduce) list = w.filter(([id]) => SOFT_IDLES.includes(id));          // gentle only when the visitor asked for less motion
  const total = list.reduce((a, [, k]) => a + k, 0); let r = rnd() * total;
  for (const [id, k] of list) { r -= k; if (r <= 0) return id; }
  return 'look';
}

export function animDuration(id: AnimId, rnd: () => number) { const [a, b] = ANIMS[id].dur; return a + (b - a) * rnd(); }

/** ease the current pose toward a target; the speed depends on how big a change it is, and nothing ever jumps */
export function blendPose(cur: Pose, target: Pose, dt: number, rate = 6): Pose {
  const k = Math.min(1, dt * rate); const out = { ...cur } as Pose;
  for (const key of Object.keys(REST) as Array<keyof Pose>) out[key] = cur[key] + (target[key] - cur[key]) * k;
  return out;
}
export const withRest = (p: P, amp = 1): Pose => { const o = { ...REST } as Pose; for (const k of Object.keys(p) as Array<keyof Pose>) o[k] = REST[k] + ((p[k] as number) - REST[k]) * (k === 'roll' && amp === 1 ? 1 : amp); return o; };
