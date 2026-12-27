// Turns a shot list into a posed scene for any frame. Shot lists are plain data plus run() functions,
// so tools can read cue points from them without a browser.
import * as THREE from "three";
import { Atmosphere, EnvName, Glow } from "./atmos";
import type { PostParams } from "./post";
import { clamp, smoother, smooth, V3, textSprite, popScale, backOut, pulse, canvasTex } from "./kit";

export const FPS = 30;

export type Word = { l: number; w: string; s: number; e: number; chant?: boolean; beat?: boolean };
export type Data = { dur: number; words: Word[] };

export class Times {
  constructor(public data: Data) {}
  private line(l: number) {
    const w = this.data.words.filter((x) => x.l === l);
    if (!w.length) throw new Error(`no words for line ${l}`);
    return w;
  }
  /** Start of word i on line l (negative counts from the end). */
  s(l: number, i = 0) { const w = this.line(l); return w[i < 0 ? w.length + i : i].s; }
  e(l: number, i = -1) { const w = this.line(l); return w[i < 0 ? w.length + i : i].e; }
  /** Start time of each chant shout on line l. */
  beats(l: number) { return this.line(l).filter((x) => x.beat).map((x) => x.s); }
  /** Seconds since the last chant shout on line l (large before the first), for one move per shout. */
  since(l: number, t: number) { return this.beats(l).reduce((d, b) => (t >= b - 1e-4 ? t - b : d), 99); }
  get dur() { return this.data.dur; }
}

export type Cam = { p: V3; t: V3; fov?: number };
export type Sfx = [name: string, offset?: number, gain?: number];
export type Fx = {
  flash?: number; shake?: number; sat?: number; bright?: number; tint?: string; lines?: boolean; vignette?: number; hideCaptions?: boolean;
  /** background blur: largest radius in pixels (0 = off), what stays sharp, and how quickly it softens */
  dof?: number; sharp?: V3; range?: number; bloom?: number; exposure?: number;
  /** an extra lamp for this shot (fire, firework, glowing bell) */
  glow?: Glow;
  captionY?: number;
};
export type Ctx = { t: number; lt: number; u: number; len: number; stage: StageBase };
export type Shot<S extends StageBase = StageBase> = {
  at: number; set: string; env: EnvName; cam: Cam; to?: Cam; ease?: "linear" | "smooth" | "out";
  focus?: V3; run?: (c: Ctx, s: S) => void; sfx?: Sfx[]; fx?: Fx;
  /** pull the song down: seconds after the cut, how long, and to what level */
  duck?: [offset: number, length: number, level: number][];
};
export type StageBase = {
  sets: Record<string, THREE.Object3D>;
  cast: { reset(): void }[];
  stickers: Stickers;
  /** hide loose props before a shot poses them */
  clear?: () => void;
  /** runs after the camera is placed (billboards) */
  after?: (c: Ctx, camera: THREE.PerspectiveCamera) => void;
};
export type Hud = {
  /** two lines of title; alpha 0 to 1 */
  title?: { top: string; bottom: string; alpha: number; scale?: number };
  /** 0 is clean, 1 is as bad as it gets; bump 0 to 1 makes the gauge jump */
  meter?: { label: string; value: number; bump?: number };
};
export type VideoDef<S extends StageBase = StageBase> = {
  id: string; data: Data;
  /** caption words to colour */
  hot?: string[];
  /** caption words to shout in red */
  alarm?: string[];
  /** where captions sit (share of the height) unless a shot says otherwise */
  captionY?: number;
  /** a flat layer over the picture: an opening title and a level gauge */
  hud?: (t: number, w: Times) => Hud;
  build: (root: THREE.Group) => S;
  shots: (w: Times) => Shot<S>[];
};

export class Stickers {
  root = new THREE.Group();
  private pool = new Map<string, THREE.Sprite>();
  /** The camera this frame, set by the director, for labels pinned to the screen. */
  view?: { p: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** Like show(), but at a fixed place on screen whatever the camera does: y from the top (0 to 1), height as a share of the frame. */
  pin(key: string, text: string, y: number, height: number, age: number, color = "#ffffff", stroke = "#111111", bg?: string, x = 0.5) {
    if (age < 0 || !this.view) return;
    const { p, look, fov } = this.view, d = 6, half = Math.tan((fov * Math.PI) / 360) * d;
    const ahead = look.clone().sub(p).normalize();
    const up = ahead.clone().cross(new THREE.Vector3(0, 1, 0)).normalize().cross(ahead);
    const right = ahead.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
    const pos = p.clone().addScaledVector(ahead, d).addScaledVector(up, half * (1 - 2 * y)).addScaledVector(right, half * (9 / 16) * (2 * x - 1));
    this.show(key, text, pos, height * 2 * half, age, color, stroke, bg);
  }
  hide() { this.pool.forEach((s) => (s.visible = false)); }
  /** A drawn card (calendar page, badge) pinned to the screen: x and y from the top left (0 to 1), height as a share of the frame. */
  card(key: string, pw: number, ph: number, draw: (g: CanvasRenderingContext2D) => void, x: number, y: number, height: number, age: number, spin = 0) {
    if (age < 0 || !this.view) return;
    let s = this.pool.get("card|" + key);
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(pw, ph, draw), depthTest: false, depthWrite: false, fog: false, transparent: true }));
      s.renderOrder = 21;
      this.pool.set("card|" + key, s);
      this.root.add(s);
    }
    const { p, look, fov } = this.view, d = 6, half = Math.tan((fov * Math.PI) / 360) * d;
    const ahead = look.clone().sub(p).normalize();
    const right = ahead.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
    const up = right.clone().cross(ahead);
    const k = age < 0.22 ? Math.max(0.05, backOut(age / 0.22)) : 1, h = height * 2 * half;
    s.position.copy(p).addScaledVector(ahead, d).addScaledVector(up, half * (1 - 2 * y)).addScaledVector(right, half * (9 / 16) * (2 * x - 1));
    s.scale.set(h * (pw / ph) * k, h * k, 1);
    (s.material as THREE.SpriteMaterial).rotation = spin;
    s.visible = true;
  }
  /** Show a sticker this frame. age drives the pop-in; negative age hides it. */
  show(key: string, text: string, pos: V3 | THREE.Vector3, height: number, age: number, color = "#ffffff", stroke = "#111111", bg?: string) {
    if (age < 0) return;
    const id = key + "|" + text + color + (bg ?? "");
    let s = this.pool.get(id);
    if (!s) { s = textSprite(text, height, color, stroke, bg); this.pool.set(id, s); this.root.add(s); }
    s.visible = true;
    // sized from this call alone: a sprite cached by an earlier frame must not keep that frame's size
    const [bw, bh] = s.userData.base;
    s.userData.base = [(bw * height) / bh, height];
    if (Array.isArray(pos)) s.position.set(...pos); else s.position.copy(pos);
    popScale(s, age < 0.22 ? Math.max(0.05, backOut(age / 0.22)) : 1);
    return s;
  }
}

export class Director<S extends StageBase> {
  root = new THREE.Group();
  stage: S;
  shots: Shot<S>[];
  times: Times;
  atmos = new Atmosphere();
  post: PostParams = { focus: 10, blur: 0, range: 1.6, bloom: 0.5, exposure: 1 };
  private beats: number[];

  constructor(public video: VideoDef<S>, private scene: THREE.Scene) {
    this.times = new Times(video.data);
    this.stage = video.build(this.root);
    this.root.add(this.atmos.root, this.stage.stickers.root);
    this.shots = video.shots(this.times).slice().sort((a, b) => a.at - b.at);
    this.beats = video.data.words.filter((w) => w.beat).map((w) => w.s);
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
    const ctx: Ctx = { t, lt, len, u: clamp(lt / len), stage: this.stage };

    this.stage.cast.forEach((c) => c.reset());
    this.stage.stickers.hide();
    this.stage.clear?.();
    for (const k in this.stage.sets) this.stage.sets[k].visible = k === shot.set;
    const to = shot.to ?? shot.cam;
    const k = (shot.ease === "linear" ? (x: number) => x : shot.ease === "out" ? (x: number) => 1 - Math.pow(1 - x, 3) : smoother)(ctx.u);
    const p = new THREE.Vector3(...shot.cam.p).lerp(new THREE.Vector3(...to.p), k);
    const look = new THREE.Vector3(...shot.cam.t).lerp(new THREE.Vector3(...to.t), k);
    let fov = (shot.cam.fov ?? 40) + ((to.fov ?? shot.cam.fov ?? 40) - (shot.cam.fov ?? 40)) * k;
    // never fully still: a slow creep on holds
    if (!shot.to) p.lerp(look, 0.035 * smooth(ctx.u));
    // punch in on every chant shout, and a small settle on every cut
    for (const b of this.beats) if (t >= b && t < b + 0.3) fov *= 1 - 0.13 * pulse(t - b, 0.3);
    if (lt < 0.14 && i > 0) fov *= 1 - 0.04 * (1 - lt / 0.14);
    // hand-held: a few centimetres of drift, scaled to the framing
    const hh = p.distanceTo(look) * 0.0016;
    p.x += (Math.sin(t * 1.9) + Math.sin(t * 3.1 + 1)) * hh; p.y += (Math.sin(t * 2.3 + 2) + Math.sin(t * 1.3)) * hh * 0.7;
    const shake = shot.fx?.shake ?? 0;
    if (shake) {
      p.x += Math.sin(t * 61) * shake * 0.6; p.y += Math.sin(t * 47 + 2) * shake;
      look.x += Math.sin(t * 53 + 1) * shake * 0.4;
    }
    this.atmos.apply(shot.env, this.scene, new THREE.Vector3(...(shot.focus ?? [look.x, 0, look.z])), p, t, shot.fx?.glow);
    this.stage.stickers.view = { p, look, fov };
    shot.run?.(ctx, this.stage);
    camera.position.copy(p);
    camera.fov = fov;
    camera.near = 0.3;
    camera.far = 1500;
    camera.updateProjectionMatrix();
    camera.lookAt(look);
    camera.updateMatrixWorld();
    const fx = shot.fx ?? {};
    const focus = fx.sharp ? p.distanceTo(new THREE.Vector3(...fx.sharp)) : p.distanceTo(look);
    const env = this.atmos.env(shot.env);
    this.post = { focus, blur: fx.dof ?? clamp(150 / focus, 4, 16), range: fx.range ?? 1.6, bloom: fx.bloom ?? env.bloom, exposure: fx.exposure ?? env.exposure };
    this.stage.after?.(ctx, camera);
  }
}
