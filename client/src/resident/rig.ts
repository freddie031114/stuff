import * as THREE from 'three';
import { ANIMS, REST, blendPose, chooseIdle, animDuration, cruiseFor, gait, stepWalker, withRest, type AnimId, type Ctx, type Pose, type Tone, type Walker } from './anim';

export interface RigInput {
  tx: number; tz: number; groundY: (x: number, z: number) => number;
  status: string; tone: Tone; weather: string; season: string; hour: number; daylight: number;
  energy: number; warmth: number; minNeed: number; carrying: boolean;
  fires: Array<{ x: number; z: number }>; finds: Array<{ x: number; z: number }>; chatting: boolean; reduce: boolean;
}

/** a tiny pool of short-lived meshes (footprints, breath, dust) so nothing is allocated while it plays */
class Pool {
  items: Array<{ m: THREE.Mesh; age: number; life: number; vy: number; a0: number; grow: number }> = []; private i = 0;
  constructor(scene: THREE.Scene, n: number, geo: THREE.BufferGeometry, mat: () => THREE.Material) {
    for (let k = 0; k < n; k++) { const m = new THREE.Mesh(geo, mat()); m.visible = false; m.frustumCulled = false; scene.add(m); this.items.push({ m, age: 9, life: 1, vy: 0, a0: 1, grow: 0 }); }
  }
  spawn(x: number, y: number, z: number, o: { life: number; vy?: number; a0?: number; grow?: number; rotY?: number; scale?: [number, number, number]; color?: number }) {
    const it = this.items[this.i++ % this.items.length]; it.age = 0; it.life = o.life; it.vy = o.vy ?? 0; it.a0 = o.a0 ?? 0.5; it.grow = o.grow ?? 0;
    it.m.position.set(x, y, z); it.m.rotation.y = o.rotY ?? 0; const s = o.scale ?? [1, 1, 1]; it.m.scale.set(...s); (it.m as any)._s = s; it.m.visible = true;
    const mat = it.m.material as THREE.MeshBasicMaterial; if (o.color !== undefined) mat.color.setHex(o.color); mat.opacity = it.a0;
  }
  tick(dt: number) {
    for (const it of this.items) {
      if (!it.m.visible) continue; it.age += dt; const u = it.age / it.life;
      if (u >= 1) { it.m.visible = false; continue; }
      it.m.position.y += it.vy * dt; const s = (it.m as any)._s as [number, number, number]; const g = 1 + it.grow * u; it.m.scale.set(s[0] * g, s[1] * g, s[2] * g);
      (it.m.material as THREE.MeshBasicMaterial).opacity = it.a0 * (1 - u) * (1 - u * 0.3);
    }
  }
  clear() { for (const it of this.items) it.m.visible = false; }
}

/**
 * The body in motion: follows its target along a curve with a believable gait, plays idle and purposeful animations picked from its
 * mood, the time of day, the weather and what it is about to do, and leaves small traces (footprints, breath, dust).
 */
export class Rig {
  private w: Walker = { x: 0, z: 0, hdg: 0, spd: 0 }; private ready = false;
  private pose: Pose = { ...REST }; private phase = 0; private y = 0;
  private anim: AnimId = 'stand'; private animT = 0; private animDur = 4; private oneShot = false;
  private wasMoving = false; private wasRaining = false; private lastStep = 0; private lastBreath = 0; private lastDust = 0; private nextStumble = 0;
  private arms: { l: THREE.Group; r: THREE.Group } | null = null; private feet: { l: THREE.Mesh; r: THREE.Mesh } | null = null; private main: THREE.Mesh | null = null; private mainSy = 1;
  private shadow: THREE.Mesh; private prints: Pool; private breath: Pool; private dust: Pool;
  private seed = 1; private rnd = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
  /** what it is doing, for tests and the camera */
  get current(): AnimId { return this.anim; } get speed() { return this.w.spd; } get frameStats() { return { anim: this.anim, spd: this.w.spd }; }

  constructor(private body: THREE.Group, scene: THREE.Scene) {
    body.rotation.order = 'YXZ';
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = 1; scene.add(this.shadow);
    const flat = new THREE.CircleGeometry(0.5, 8); flat.rotateX(-Math.PI / 2);
    this.prints = new Pool(scene, 36, flat, () => new THREE.MeshBasicMaterial({ color: 0x5a4a3a, transparent: true, opacity: 0.4, depthWrite: false }));
    this.breath = new Pool(scene, 6, new THREE.SphereGeometry(0.09, 8, 6), () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
    this.dust = new Pool(scene, 10, new THREE.SphereGeometry(0.1, 8, 6), () => new THREE.MeshBasicMaterial({ color: 0xb9a98a, transparent: true, opacity: 0.35, depthWrite: false }));
  }

  /** called by the scene after it (re)builds the blob: add arms and feet and remember the main mesh */
  attach(rx: number, ry: number, rz: number, accent: THREE.Color) {
    const mat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7 });
    const mk = (s: number) => { const g = new THREE.Group(); g.position.set(s * rx * 0.98, ry * 1.05, 0); const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 8), mat); arm.position.y = -0.17; arm.castShadow = true; g.add(arm); this.body.add(g); return g; };
    this.arms = { l: mk(-1), r: mk(1) };
    const foot = (s: number) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat); f.scale.set(1, 0.55, 1.35); f.position.set(s * rx * 0.5, 0.06, 0.04); f.castShadow = true; this.body.add(f); return f; };
    this.feet = { l: foot(-1), r: foot(1) };
    this.main = this.body.children[0] as THREE.Mesh; this.mainSy = this.main?.scale.y ?? 1; this.main && (this.main.userData.sy = this.mainSy);
  }

  private ctx(i: RigInput): Ctx {
    const near = (list: Array<{ x: number; z: number }>, r: number) => list.some((p) => Math.hypot(p.x - this.w.x, p.z - this.w.z) < r);
    return { tone: i.tone, status: i.status, hour: i.hour, daylight: i.daylight, weather: i.weather, season: i.season, energy: i.energy, warmth: i.warmth, minNeed: i.minNeed, carrying: i.carrying, nearFire: near(i.fires, 4.5), nearFind: near(i.finds, 5), chattingRecently: i.chatting, wasRaining: this.wasRaining, reduce: i.reduce };
  }
  private start(id: AnimId, one = false) { this.anim = id; this.animT = 0; this.animDur = animDuration(id, this.rnd); this.oneShot = one; }

  tick(dt: number, t: number, i: RigInput) {
    const b = this.body;
    if (!this.ready) { this.w.x = b.position.x = i.tx; this.w.z = b.position.z = i.tz; this.y = i.groundY(i.tx, i.tz); this.ready = true; }
    const c = this.ctx(i); const amp = i.reduce ? 0.35 : 1;
    // 1. walk along a curve
    const step = stepWalker(this.w, i.tx, i.tz, dt, { cruise: cruiseFor(c), accel: i.reduce ? 2.2 : 3.2, turn: 4.2 });
    const moving = step.moving && this.w.spd > 0.12;
    this.phase += this.w.spd * 4.4 * dt;
    // 2. what is it doing
    const sleeping = i.status === 'sleeping' || i.status === 'collapsed';
    if (sleeping) { if (this.anim !== 'sleep') this.start('sleep'); this.animT = 0; }
    else if (moving) {
      if (this.anim === 'sleep') this.start('stand');
      if (this.anim !== 'stumble' && this.anim !== 'carry') this.anim = 'stand';
      this.nextStumble -= dt;
      if (this.nextStumble <= 0) { this.nextStumble = 25 + this.rnd() * 60; if (!i.reduce && this.w.spd > 1.1 && this.rnd() < (i.weather === 'rain' || i.weather === 'snow' || i.weather === 'storm' ? 0.35 : 0.12)) this.start('stumble', true); }
      if (this.anim !== 'stumble') this.anim = i.carrying ? 'carry' : 'stand';
    } else {
      if (this.wasMoving) { this.start('arrive', true); }                                    // a beat before acting: it stops and takes it in
      this.animT += dt;
      if (this.animT >= this.animDur) {
        if (i.status === 'working') this.start('work');
        else if (i.status === 'resting') this.start('sit');
        else this.start(this.oneShot || this.anim === 'work' || this.anim === 'sleep' || this.anim === 'carry' ? chooseIdle(c, this.rnd) : chooseIdle(c, this.rnd));
        this.oneShot = false;
      } else if (i.status === 'working' && this.anim !== 'work' && this.anim !== 'arrive') this.start('work');
    }
    if (moving) this.animT += dt;
    if (this.anim === 'stumble' && this.animT >= this.animDur) { this.anim = 'stand'; this.oneShot = false; }
    this.wasMoving = moving;
    if (i.weather === 'rain' || i.weather === 'storm') this.wasRaining = true; else if (this.anim === 'shake') this.wasRaining = false;
    // 3. the target pose: the animation, plus the gait when walking
    const base = ANIMS[this.anim].pose(this.animT, c);
    const g = gait(this.w.spd, this.phase, i.tone);
    const target = withRest(base, this.anim === 'sleep' ? 1 : amp);
    if (moving) {
      const carry = this.anim === 'carry';
      target.lean += g.forwardLean * amp; // lean forward while walking
      target.roll += (g.sway - step.turnRate * 0.05) * amp;
      if (!carry) { target.aLx = g.armSwing * amp; target.aRx = -g.armSwing * amp; }
      target.hop += g.bob * amp;
      if (this.anim === 'stand') target.yaw = 0;
    }
    this.pose = blendPose(this.pose, target, dt, moving ? 9 : this.anim === 'sleep' ? 2.5 : 5);
    // 4. apply
    const p = this.pose;
    const gy = i.groundY(this.w.x, this.w.z); this.y += (gy - this.y) * Math.min(1, dt * 10);
    const sq = this.anim === 'sleep' ? 1 + Math.sin(t * 1.4) * 0.03 : this.anim === 'work' ? 1 : 1 + Math.sin(t * (moving ? 18 : 2.2)) * (moving ? 0.03 : 0.02);
    const jit = p.jitter > 0.3 && !i.reduce ? 1 : 0;
    b.position.set(this.w.x + jit * (Math.random() - 0.5) * 0.012, this.y + p.hop - p.crouch * 0.12 + (this.anim === 'sleep' ? -0.05 : 0), this.w.z + jit * (Math.random() - 0.5) * 0.012);
    b.rotation.set(p.lean, this.w.hdg + p.yaw, p.roll);
    if (this.main) this.main.scale.y = (this.main.userData.sy ?? this.mainSy) * sq * (1 - 0.3 * p.crouch);
    if (this.arms) { this.arms.l.rotation.set(p.aLx, 0, p.aLo); this.arms.r.rotation.set(p.aRx, 0, -p.aRo); }
    if (this.feet) {
      const f = g;
      this.feet.l.position.set(this.feet.l.position.x, 0.06 + f.footL.lift - p.hop * 0.9 + p.crouch * 0.1, 0.04 + f.footL.fwd + p.crouch * 0.12);
      this.feet.r.position.set(this.feet.r.position.x, 0.06 + f.footR.lift - p.hop * 0.9 + p.crouch * 0.1, 0.04 + f.footR.fwd + p.crouch * 0.12);
    }
    this.shadow.position.set(this.w.x, this.y + 0.025, this.w.z); const lift = Math.max(0, p.hop); this.shadow.scale.setScalar((0.9 - lift * 0.8) * (this.anim === 'sleep' ? 1.3 : 1)); (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.28 * (0.4 + 0.6 * i.daylight) * (1 - lift);
    // 5. small traces
    if (!i.reduce) this.traces(dt, t, i, moving);
    this.prints.tick(dt); this.breath.tick(dt); this.dust.tick(dt);
  }

  private traces(dt: number, t: number, i: RigInput, moving: boolean) {
    const soft = i.weather === 'snow' || i.weather === 'rain' || i.weather === 'storm' || i.season === 'winter';
    if (moving && this.w.spd > 0.5) {
      const stepNo = Math.floor(this.phase / Math.PI);                       // one contact each half stride
      if (stepNo !== this.lastStep) {
        this.lastStep = stepNo; const side = stepNo % 2 ? 1 : -1; const nx = Math.cos(this.w.hdg) * 0.14 * side, nz = -Math.sin(this.w.hdg) * 0.14 * side;
        if (soft) this.prints.spawn(this.w.x + nx, i.groundY(this.w.x, this.w.z) + 0.03, this.w.z + nz, { life: i.weather === 'snow' || i.season === 'winter' ? 40 : 22, a0: 0.42, rotY: this.w.hdg, scale: [0.09, 1, 0.15], color: i.weather === 'snow' || i.season === 'winter' ? 0x8aa0b8 : 0x4a3a2a });
        else if (this.w.spd > 1.8 && t - this.lastDust > 0.25) { this.lastDust = t; this.dust.spawn(this.w.x - Math.sin(this.w.hdg) * 0.2, this.y + 0.08, this.w.z - Math.cos(this.w.hdg) * 0.2, { life: 0.8, vy: 0.15, a0: 0.3, grow: 1.6, scale: [0.8, 0.6, 0.8] }); }
      }
    }
    const cold = i.season === 'winter' || i.weather === 'snow' || (i.daylight < 0.3 && i.season !== 'summer');
    if (cold && t - this.lastBreath > (moving ? 1.6 : 2.6)) { this.lastBreath = t; const hx = Math.sin(this.w.hdg) * 0.36, hz = Math.cos(this.w.hdg) * 0.36; this.breath.spawn(this.w.x + hx, this.y + 0.62, this.w.z + hz, { life: 1.3, vy: 0.22, a0: 0.38, grow: 2.2 }); }
  }

  dispose() { this.prints.clear(); this.breath.clear(); this.dust.clear(); this.shadow.visible = false; }
}
