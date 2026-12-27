// Turns a shot list into a posed scene for any frame. Shots are timed to spoken words.
// Shot lists are plain data plus run() functions, so tools can read cue points without a browser.
import * as THREE from "three";
import type { Atmosphere, EnvName, Lamp } from "./atmos";
import type { PostParams } from "./post";
import { clamp, smoother, smooth, V3 } from "./kit";

export const FPS = 30;

export type Word = { l: number; id: string; w: string; s: number; e: number; who: "M" | "S" | "L" | "W" | "N" };
export type Data = { dur: number; words: Word[] };

export class Times {
  constructor(public data: Data) {}
  line(id: string) {
    const w = this.data.words.filter((x) => x.id === id);
    if (!w.length) throw new Error(`no words for line ${id}`);
    return w;
  }
  /** Start of word i of a line (negative counts from the end). */
  s(id: string, i = 0) { const w = this.line(id); return w[i < 0 ? w.length + i : i].s; }
  /** End of word i of a line (default: the last one). */
  e(id: string, i = -1) { const w = this.line(id); return w[i < 0 ? w.length + i : i].e; }
  get dur() { return this.data.dur; }
}

export type Cam = { p: V3; t: V3; fov?: number; roll?: number };
export type Sfx = [name: string, offset?: number, gain?: number, pan?: number];
export type Fx = {
  flash?: number; flashAt?: number; flashColor?: string;
  shake?: number; /** seconds into the shot when a hit lands: shake and punch start there */ hit?: number;
  sat?: number; bright?: number; contrast?: number; sepia?: number; tint?: string; lines?: number; vignette?: number;
  hideCaptions?: boolean; captionY?: number; black?: boolean; card?: string;
  /** a small label at the top, e.g. over the recap */ tag?: string;
  /** background blur: largest radius in pixels (0 = off), what stays sharp, and how quickly it softens */
  dof?: number; sharp?: V3; range?: number; bloom?: number; exposure?: number;
  lamps?: Lamp[];
  /** handheld drift multiplier */
  drift?: number;
};
export type Ctx = { t: number; lt: number; u: number; len: number; frame: number; stage: StageBase; camera: THREE.PerspectiveCamera };
export type Shot = {
  at: number; set: string; env: EnvName; cam: Cam; to?: Cam; via?: Cam; ease?: "linear" | "smooth" | "out" | "in" | "snap";
  focus?: V3; run?: (c: Ctx, s: any) => void; sfx?: Sfx[]; fx?: Fx;
};
export type StageBase = {
  sets: Record<string, THREE.Object3D>;
  atmos: Atmosphere;
  /** hide every actor and loose prop, and reset poses; called before a shot poses them */
  reset: () => void;
  /** runs after the camera is placed (billboards, ribbons) */
  after?: (c: Ctx) => void;
};
export type VideoDef = {
  id: string; data: Data;
  build: (root: THREE.Group) => StageBase;
  shots: (w: Times) => Shot[];
};

const EASE = {
  linear: (x: number) => x,
  smooth: smoother,
  out: (x: number) => 1 - Math.pow(1 - x, 3),
  in: (x: number) => x * x * x,
  snap: (x: number) => (x < 0.18 ? 1 - Math.pow(1 - x / 0.18, 3) : 1),
};

export class Director {
  root = new THREE.Group();
  stage: StageBase;
  shots: Shot[];
  times: Times;
  post: PostParams = { focus: 10, blur: 0, range: 1.6, bloom: 0.5, exposure: 1 };

  constructor(public video: VideoDef, private scene: THREE.Scene) {
    this.times = new Times(video.data);
    this.stage = video.build(this.root);
    this.root.add(this.stage.atmos.root);
    this.shots = video.shots(this.times).slice().sort((a, b) => a.at - b.at);
  }

  shotAt(t: number) {
    let i = 0;
    while (i + 1 < this.shots.length && this.shots[i + 1].at <= t + 1e-4) i++;
    return i;
  }

  update(frame: number, camera: THREE.PerspectiveCamera) {
    const t = frame / FPS;
    const i = this.shotAt(t);
    const shot = this.shots[i];
    const end = i + 1 < this.shots.length ? this.shots[i + 1].at : this.times.dur;
    const len = Math.max(0.05, end - shot.at);
    const lt = Math.max(0, t - shot.at);
    const fx = shot.fx ?? {};

    this.stage.reset();
    for (const k in this.stage.sets) this.stage.sets[k].visible = k === shot.set || (k === "town" && shot.set.startsWith("town"));
    const e = EASE[shot.ease ?? "smooth"];
    const u = clamp(lt / len);
    const k = e(u);
    const to = shot.to ?? shot.cam;
    const at = (a: V3, m: V3 | undefined, b: V3) => {
      if (!m) return new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), k);
      // quadratic path through a middle point
      const A = new THREE.Vector3(...a), M = new THREE.Vector3(...m), B = new THREE.Vector3(...b);
      const C = M.multiplyScalar(2).addScaledVector(A, -0.5).addScaledVector(B, -0.5);
      return A.multiplyScalar((1 - k) * (1 - k)).addScaledVector(C, 2 * (1 - k) * k).addScaledVector(B, k * k);
    };
    const p = at(shot.cam.p, shot.via?.p, to.p);
    const look = at(shot.cam.t, shot.via?.t, to.t);
    const fov0 = shot.cam.fov ?? 40, fov1 = to.fov ?? fov0;
    let fov = fov0 + (fov1 - fov0) * k;
    const roll = (shot.cam.roll ?? 0) + ((to.roll ?? shot.cam.roll ?? 0) - (shot.cam.roll ?? 0)) * k;
    // never fully still: a slow creep on holds
    if (!shot.to) p.lerp(look, 0.045 * smooth(u));
    // a small settle on every cut
    if (lt < 0.16 && i > 0) fov *= 1 - 0.045 * (1 - lt / 0.16);
    // hand-held drift, scaled to the framing
    const hh = p.distanceTo(look) * 0.0017 * (fx.drift ?? 1);
    p.x += (Math.sin(t * 1.9) + Math.sin(t * 3.1 + 1)) * hh;
    p.y += (Math.sin(t * 2.3 + 2) + Math.sin(t * 1.3)) * hh * 0.7;
    // impacts: a shake that decays, and a punch-in
    const hitAge = lt - (fx.hit ?? 0);
    const shake = fx.shake ? (fx.hit !== undefined ? (hitAge >= 0 ? fx.shake * Math.exp(-hitAge * 6) : 0) : fx.shake) : 0;
    if (fx.hit !== undefined && hitAge >= 0 && hitAge < 0.3) fov *= 1 - 0.1 * Math.sin((Math.PI * hitAge) / 0.3);
    if (shake) {
      const s = shake * p.distanceTo(look) * 0.06;
      p.x += Math.sin(t * 83) * s; p.y += Math.sin(t * 67 + 2) * s * 1.2;
      look.x += Math.sin(t * 71 + 1) * s * 0.6; look.y += Math.sin(t * 59 + 3) * s * 0.5;
    }
    const focusPoint = new THREE.Vector3(...(shot.focus ?? [look.x, Math.max(0, look.y - 3), look.z]));
    this.stage.atmos.apply(shot.env, this.scene, focusPoint, p, t, fx.lamps);

    camera.position.copy(p);
    camera.fov = fov;
    camera.near = 0.3;
    camera.far = 1500;
    camera.updateProjectionMatrix();
    camera.lookAt(look);
    if (roll) camera.rotateZ(roll);
    camera.updateMatrixWorld();

    const ctx: Ctx = { t, lt, len, u, frame, stage: this.stage, camera };
    shot.run?.(ctx, this.stage);
    this.stage.after?.(ctx);

    const focus = fx.sharp ? p.distanceTo(new THREE.Vector3(...fx.sharp)) : p.distanceTo(look);
    const env = this.stage.atmos.env(shot.env);
    this.post = { focus, blur: fx.dof ?? clamp(120 / focus, 3, 13), range: fx.range ?? 1.5, bloom: fx.bloom ?? env.bloom, exposure: fx.exposure ?? env.exposure };
  }
}
