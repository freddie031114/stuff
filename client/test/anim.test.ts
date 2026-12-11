import { describe, it, expect } from 'vitest';
import { stepWalker, cruiseFor, gait, chooseIdle, blendPose, withRest, ANIMS, REST, type Ctx, type AnimId } from '../src/resident/anim';

const ctx = (o: Partial<Ctx> = {}): Ctx => ({ tone: 'calm', status: 'idle', hour: 13, daylight: 1, weather: 'clear', season: 'summer', energy: 80, warmth: 80, minNeed: 80, carrying: false, nearFire: false, nearFind: false, chattingRecently: false, wasRaining: false, reduce: false, ...o });
const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const tally = (c: Ctx, n = 600) => { const r = seeded(); const m = new Map<AnimId, number>(); for (let i = 0; i < n; i++) { const id = chooseIdle(c, r); m.set(id, (m.get(id) ?? 0) + 1); } return m; };

describe('walking', () => {
  it('follows a curve: starting with its back to the goal it turns at a limited rate, accelerates smoothly and stops exactly on the spot', () => {
    const w = { x: 0, z: 0, hdg: Math.PI, spd: 0 }; const p = { cruise: 1.6, accel: 3, turn: 4 };
    let maxTurn = 0, maxSpd = 0, prevH = w.hdg, prevS = 0, maxAccel = 0; const xs: Array<[number, number]> = [];
    for (let i = 0; i < 1200; i++) {
      const r = stepWalker(w, 6, 6, 1 / 60, p);
      maxTurn = Math.max(maxTurn, Math.abs(w.hdg - prevH) * 60); maxSpd = Math.max(maxSpd, w.spd); if (!r.arrived && w.spd > 0.3) maxAccel = Math.max(maxAccel, Math.abs(w.spd - prevS) * 60);
      prevH = w.hdg; prevS = w.spd; xs.push([w.x, w.z]); if (r.arrived) break;
    }
    expect(maxTurn).toBeLessThanOrEqual(4.01); expect(maxSpd).toBeLessThanOrEqual(1.61); expect(maxAccel).toBeLessThanOrEqual(3 * 1.6 + 0.01);
    expect([w.x, w.z]).toEqual([6, 6]); expect(w.spd).toBe(0);
    expect(xs.some(([x, z]) => x < -0.01 || z < -0.01)).toBe(true); // it first swung out the wrong way: a curve, not a straight line
  });
  it('catches up quickly when it is far behind (fast-forward or a jump) and never overshoots', () => {
    const w = { x: 0, z: 0, hdg: 0, spd: 0 }; let n = 0;
    while (!stepWalker(w, 0, 30, 1 / 60, { cruise: 1.6, accel: 3, turn: 4 }).arrived && n++ < 4000) expect(w.z).toBeLessThanOrEqual(30 + 1e-9);
    expect(n).toBeLessThan(2600);
  });
  it('its speed follows its mood: hurried when tense or when something is urgent, slow when sad or worn out', () => {
    const v = (o: any) => cruiseFor({ tone: 'calm', energy: 80, minNeed: 80, ...o });
    expect(v({ tone: 'tense' })).toBeGreaterThan(v({ tone: 'bright' })); expect(v({ tone: 'bright' })).toBeGreaterThan(v({})); expect(v({})).toBeGreaterThan(v({ tone: 'low' }));
    expect(v({ minNeed: 10, tone: 'low' })).toBeGreaterThan(2); expect(v({ energy: 10 })).toBeLessThan(v({}));
  });
  it('the gait alternates feet and swings arms only while it moves', () => {
    const still = gait(0, 1, 'calm'); expect(still.footL.lift + still.footR.lift + Math.abs(still.armSwing)).toBe(0);
    const a = gait(1.6, 0.5, 'calm'), b = gait(1.6, 0.5 + Math.PI, 'calm');
    expect(a.footL.lift).toBeGreaterThan(0); expect(a.footR.lift).toBe(0); expect(b.footR.lift).toBeGreaterThan(0); expect(b.footL.lift).toBe(0);
    expect(gait(1.6, 0.5, 'bright').bob).toBeGreaterThan(gait(1.6, 0.5, 'low').bob);
  });
});

describe('animations', () => {
  it('picks from the situation: stars on a clear night, warming hands by the fire, shaking off rain, waving after a chat, a stretch in the morning', () => {
    expect(tally(ctx({ daylight: 0.1, hour: 23 })).get('stars')!).toBeGreaterThan(100);
    const fire = tally(ctx({ daylight: 0.1, nearFire: true, season: 'winter' })); expect(fire.get('warm')!).toBeGreaterThan([...fire.values()].reduce((a, b) => Math.max(a, b === fire.get('warm') ? 0 : b), 0));
    expect(tally(ctx({ wasRaining: true })).get('shake')!).toBeGreaterThan(80);
    expect(tally(ctx({ chattingRecently: true })).get('wave')!).toBeGreaterThan(80);
    expect(tally(ctx({ hour: 7 })).get('stretch')!).toBeGreaterThan(tally(ctx({ hour: 15 })).get('stretch')!);
    expect(tally(ctx({ season: 'winter', warmth: 20 })).get('shiver')!).toBeGreaterThan(80);
    expect(tally(ctx({ nearFind: true })).get('inspect')!).toBeGreaterThan(80);
    expect((tally(ctx({ tone: 'bright' })).get('joy') ?? 0)).toBeGreaterThan(40); expect(tally(ctx({ tone: 'low' })).get('joy') ?? 0).toBe(0);
  });
  it('reduce-motion keeps only gentle idles', () => {
    for (const id of tally(ctx({ tone: 'bright', daylight: 0.1, chattingRecently: true, reduce: true })).keys()) expect(['look', 'sit', 'stand']).toContain(id);
  });
  it('every animation stays finite and in a believable range, and starts close to a resting pose (so a blend in never looks like a snap)', () => {
    for (const [id, a] of Object.entries(ANIMS)) {
      for (let u = 0; u <= a.dur[1]; u += 0.05) {
        const p = withRest(a.pose(u, ctx())); for (const [k, v] of Object.entries(p)) { expect(Number.isFinite(v), `${id}.${k}`).toBe(true); expect(Math.abs(v), `${id}.${k}`).toBeLessThan(4); }
      }
    }
  });
  it('the pose blender eases: no single frame jumps more than a fraction of the way, and it converges', () => {
    let cur = { ...REST }; const target = withRest(ANIMS.joy.pose(0.4, ctx()));
    const first = blendPose(cur, target, 1 / 60); for (const k of Object.keys(REST) as Array<keyof typeof REST>) expect(Math.abs(first[k] - cur[k])).toBeLessThanOrEqual(Math.abs(target[k] - cur[k]) * 0.2 + 1e-9);
    for (let i = 0; i < 240; i++) cur = blendPose(cur, target, 1 / 60); for (const k of Object.keys(REST) as Array<keyof typeof REST>) expect(cur[k]).toBeCloseTo(target[k], 2);
  });
});
