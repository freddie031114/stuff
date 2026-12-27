// SHADOWLESS, episode 2: The One That Cried. The stage and every shot, timed to the voices.
// One rule runs through it: nothing on screen may show which of the two babies was the copy.
import * as THREE from "three";
import type { Cam, Ctx, Data, Fx, Shot, StageBase, Times, VideoDef } from "../engine/director";
import { Atmosphere } from "../engine/atmos";
import { canvasTex, clamp, smooth, smoother, group } from "../engine/kit";
import { toy, cloth, block } from "../engine/look";
import { Character, Spec, FACE_Y, HEAD_D } from "../engine/rig";
import { Town, Yard, fogSheet } from "../engine/town";
import { Shade, Kind, shadowMaterial } from "../engine/shadows";
import { LanternMan } from "../engine/lanternman";
import { GroundShadow } from "../engine/decals";
import { Ribbon, Aura, Motes, Leaves, Impact, Lantern, WARM, halo } from "../engine/fx";
import { Kitchen, BackStep, Den, HEARTH } from "../engine/house";
import { Scissors, Flame, Cake, drawingTexture, Note, Baby, blanket } from "../engine/props";
import { pose, blend, keys, walk, breathe, mouth, Pose, STAND, KNEEL, SIT, CHAIR, ATTABLE, CRADLE, GUARD, KNEELBOTH, SLUMP, GRABARM } from "../engine/poses";
import * as C from "../engine/cast";
import type { Mood } from "../engine/face";
import data from "../data/ep2.json";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WORDS = data.words as Data["words"];
/** Milo narrates most of it; his mouth only moves for the lines he says out loud in the room. */
const SCENE = new Set(["k4", "c1", "c6", "c8", "n4", "n9", "q2"]);
const MILOSAYS = WORDS.filter((w) => SCENE.has(w.id));
const PI = Math.PI;

/** A child made of shadow: Milo's shape, no face, two green points for eyes. */
function shadowChild(root: THREE.Group, seed: number) {
  const c = new Character(C.MILOKID, root, seed, false);
  const dark = shadowMaterial("#08070f", "#2f8a66", 0.05, 2.2, 2.4);
  c.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = dark; });
  c.faceMesh.visible = false;
  const eyes = new THREE.Group();
  c.head.add(eyes);
  for (const s of [-1, 1]) {
    const cm = new THREE.MeshBasicMaterial({ color: "#8dffc8", fog: false });
    cm.color.multiplyScalar(3);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), cm);
    core.scale.set(1.2, 0.8, 0.4);
    core.position.set(s * 0.3, FACE_Y - 0.02, HEAD_D / 2 + 0.05);
    eyes.add(core);
    halo(eyes, "#4dffb0", 0.62, 0.9).position.set(s * 0.3, FACE_Y - 0.02, HEAD_D / 2 + 0.12);
  }
  return { c, dark, eyes };
}

/** A pair of grown-up hands and nothing else, for the memory of lifting a baby. */
function paperNote(root: THREE.Object3D, word: string) {
  const tex = canvasTex(512, 384, (g) => {
    g.fillStyle = "#f3ead6"; g.fillRect(0, 0, 512, 384);
    g.strokeStyle = "rgba(120,100,70,0.45)"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 192); g.lineTo(512, 184); g.stroke();
    g.fillStyle = "#1c1720"; g.font = "700 190px Caveat"; g.textAlign = "center";
    g.save(); g.translate(256, 250); g.rotate(-0.05); g.fillText(word, 0, 0); g.restore();
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, color: "#ded6c4" }));
  root.add(m);
  return m;
}

function makeStage(root: THREE.Group) {
  const atmos = new Atmosphere();
  const townG = group(root), yardG = group(root), kitchenG = group(root), stepG = group(root), denG = group(root), black = group(root);
  const town = new Town(townG);
  new Yard(yardG);
  const kitchen = new Kitchen(kitchenG);
  const step = new BackStep(stepG);
  const den = new Den(denG);
  const sets = { town: townG, yard: yardG, kitchen: kitchenG, step: stepG, den: denG, black };

  const make = (spec: Spec, seed: number, casts = true) => new Character(spec, root, seed, casts);
  const cast = {
    milo: make(C.MILO, 3, false), miloK: make(C.MILOKID, 3, false), soren: make(C.SOREN, 5), sorenK: make(C.SORENKID, 5),
    wren: make(C.WREN, 37), young: make(C.WRENYOUNG, 37), father: make(C.FATHER, 41), nia: make(C.NIARIBBONS, 7),
    baker: make(C.BAKER, 11), farmer: make(C.FARMER, 13), granny: make(C.GRANNY, 17), tailor: make(C.TAILOR, 19), cooper: make(C.COOPER, 23),
    girl: make(C.GIRL, 29), boy: make(C.BOY, 31),
  };
  // more of the town, for the morning when they would not wake
  const vary = (spec: Spec, o: Partial<Spec>, seed: number) => make({ ...spec, ...o }, seed);
  const more = [
    vary(C.FARMER, { top: "#8a5a7a", hat: undefined, hair: "#2a1a12" }, 51), vary(C.TAILOR, { top: "#3f7a8a", hair: "#7a3a20" }, 52),
    vary(C.BAKER, { top: "#5f7a4a", hat: undefined }, 53), vary(C.COOPER, { top: "#a4652f", hair: "#8a6a3a" }, 54),
    vary(C.GRANNY, { top: "#7a3f4a", accent: "#3f6a72" }, 55), vary(C.BOY, { top: "#4a6aa0", hair: "#2f2018" }, 56),
    vary(C.TAILOR, { top: "#b0485a", hairStyle: "bun", hair: "#1f1712" }, 57), vary(C.FARMER, { top: "#cf9a3a", hat: undefined, mustache: undefined }, 58),
  ];

  const shade = (k: Kind, seed: number, o: { eye?: string; rim?: string } = {}) => new Shade(k, root, { seed, ...o });
  const shades = {
    wolf: shade("wolf", 2, { rim: "#4a2a86", eye: "#ffb52e" }),
    bear: shade("bear", 6, { rim: "#8a4aa8", eye: "#ffd36a" }),
    stag: shade("stag", 8, { rim: "#4a72c0", eye: "#bfe6ff" }),
    hawk: shade("hawk", 10, { rim: "#a0428c", eye: "#ff9ad0" }),
    fox: shade("fox", 14, { rim: "#7a3040", eye: "#ffb060" }),
  };
  const man = new LanternMan(root);
  const shadowKid = shadowChild(root, 3);
  const thread = new Ribbon(root, "#030205", "#2a7a5c");
  const fx = {
    aura: new Aura(root), motes: new Motes(root, 320, [22, 10, 20], "#ffd28a", 0.13), embers: new Motes(root, 220, [20, 12, 16], "#ff6a3a", 0.2, true, 8),
    leaves: new Leaves(root, 90, [30, 16, 24]), impact: new Impact(root), fog: fogSheet(root, "#7fbfae", 30),
  };
  const decals = [new GroundShadow(root), new GroundShadow(root)];

  // the small things
  const babyA = new Baby(root, 4), babyB = new Baby(root, 4);
  const cover = blanket(root, 4.9, 2.6);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: "#06050c", transparent: true, opacity: 0.93, depthWrite: false }));
  pool.rotation.x = -PI / 2; root.add(pool);
  const scissors = new Scissors(root);
  const cakeA = new Cake(root, 5), cakeB = new Cake(root, 5);
  const familyLamp = new Lantern(root, WARM);
  const drawing = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.95), new THREE.MeshBasicMaterial({ map: drawingTexture(), color: "#cfc6b4" }));
  drawing.rotation.x = -PI / 2; root.add(drawing);
  const note = new Note(root, ["I'm not lost, Milo.", "So don't come", "and get me.", "— S"]);
  const folded = paperNote(root, "Milo");
  const candle = group(root);
  block(candle, 0.2, 0.7, 0.2, toy("#e8dcc0"), 0, 0.35, 0, 0.08);
  block(candle, 0.6, 0.08, 0.6, toy("#8a6a3a"), 0, 0.04, 0, 0.03);
  const candleFlame = new Flame(candle, 1.5);
  candleFlame.root.position.y = 0.72;
  // what is left of a cake that was eaten in the night
  const crumbs = group(root);
  [[-0.3, 0.1], [0.22, -0.18], [0.05, 0.3], [-0.12, -0.28], [0.34, 0.16], [-0.4, -0.08], [0.15, 0.05], [-0.05, 0.14], [0.45, -0.05], [-0.22, 0.34]].forEach(([x, z], i) =>
    block(crumbs, 0.06 + (i % 3) * 0.025, 0.05, 0.06 + ((i + 1) % 3) * 0.02, toy(i % 4 === 0 ? "#e7869a" : "#c98f55"), x, 0.13, z, 0.02).rotation.y = i * 1.7);
  for (const [x, z, a] of [[-0.18, -0.02, 0.5], [0.2, 0.22, -0.9]]) block(crumbs, 0.36, 0.06, 0.06, toy("#f2e6c8"), x, 0.14, z, 0.025).rotation.y = a;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.95), new THREE.MeshBasicMaterial({ color: "#cdbfa2" }));
  sheet.rotation.x = -PI / 2; root.add(sheet);
  const quill = group(root);
  block(quill, 0.05, 0.9, 0.05, toy("#e9e4da"), 0, 0.45, 0, 0.02);
  block(quill, 0.2, 0.5, 0.03, cloth("#d8d2c4"), 0.06, 0.66, 0, 0.012);
  const underDoor = halo(root, "#3dffa8", 1, 0);
  const farLamp = halo(root, "#ffb45a", 1, 0);
  const frameGlow = halo(root, "#3dffa8", 1, 0);
  const sleeperMats = ["#9c4450", "#4a6a8a", "#8a7a4a", "#5a7a52"].map((c) => blanket(root, 2.6, 5.6, c));
  const beds = Array.from({ length: 15 }, (_, i) => (i < 4 ? sleeperMats[i] : sleeperMats[i % 4].clone()));
  for (const b of beds) root.add(b);

  const reset = () => {
    atmos.sunOverride = undefined;
    for (const c of [...Object.values(cast), ...more, shadowKid.c]) { c.reset(); c.root.rotation.order = "YXZ"; }
    shadowKid.eyes.visible = true;
    shadowKid.eyes.scale.setScalar(1);
    for (const s of Object.values(shades)) s.reset();
    man.reset();
    thread.hide();
    fx.aura.hide(); fx.motes.hide(); fx.embers.hide(); fx.impact.hide();
    fx.leaves.root.visible = false; fx.fog.group.visible = false;
    decals.forEach((d) => d.hide());
    for (const o of [babyA.root, babyB.root, cover, pool, scissors.root, cakeA.root, cakeB.root, familyLamp.root, drawing, note.root, folded, candle, sheet, quill, underDoor, farLamp, frameGlow, crumbs, ...beds]) {
      o.visible = false;
    }
    for (const o of [babyA.root, babyB.root, scissors.root, cakeA.root, cakeB.root, folded, note.root, familyLamp.root]) { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1); }
    scissors.set(0, 0);
    town.set(0, {});
    kitchen.set(0, {});
    step.set({});
    den.set(0.55);
  };
  return {
    crumbs, sets, atmos, reset, town, kitchen, step, den, ...cast, more, ...shades, man, shadowKid, thread, fx, decals,
    babyA, babyB, cover, pool, scissors, cakeA, cakeB, familyLamp, drawing, note, folded, candle, candleFlame, sheet, quill, underDoor, farLamp, frameGlow, beds,
  };
}
type S = ReturnType<typeof makeStage>;
type FaceO = Parameters<Character["face"]>[1];

// ---------- helpers used inside shots ----------
function lamp(s: S, i: number, p: THREE.Vector3, color: string, power: number, reach = 30) {
  const l = s.atmos.lamps[i];
  l.position.copy(p); l.color.set(color); l.intensity = power; l.distance = reach;
}
/** Stand (or sit) someone down with a face; mouthWords moves the mouth with those words. */
function put(c: Character, t: number, x: number, z: number, ry: number, p: Pose, mood: Mood, o: FaceO & { y?: number; br?: number } = {}) {
  const { y = 0, br = 1, ...face } = o;
  c.show(x, z, ry, y);
  pose(c, p);
  c.face(mood, { t, ...face });
  if (br) breathe(c, t, br, x);
  c.animate(t);
  return c;
}
const miloTalk = (t: number) => mouth(MILOSAYS, t, "M");
const wrenTalk = (t: number) => mouth(WORDS, t, "W");
/** Pose the Lantern Man's arms (the same number format as character poses). */
function manArms(s: S, p: Pose) {
  for (const n of ["armL", "armR", "foreL", "foreR", "handL", "handR"] as const) {
    const v = p[n];
    if (v) s.man[n].rotation.set(v[0], v[1], v[2]);
  }
}
/** A baby carried between someone's two hands. */
function cradled(s: S, baby: S["babyA"], who: Character, t: number, o: Parameters<S["babyA"]["set"]>[1] = {}) {
  const mid = who.handPos("L").add(who.handPos("R")).multiplyScalar(0.5);
  baby.root.visible = true;
  baby.root.scale.setScalar(0.92);
  const ry = who.root.rotation.y;
  baby.root.position.set(mid.x + Math.sin(ry) * 0.18, mid.y - 0.12, mid.z + Math.cos(ry) * 0.18);
  baby.root.rotation.set(0.75, ry, 0.34, "YXZ");
  baby.set(t, o);
}
const TABLE = 2.3;
/** The two of them on the blanket, heels together, heads apart: identical. */
function twins(s: S, t: number, gap: number, o: { a?: Parameters<S["babyA"]["set"]>[1]; b?: Parameters<S["babyA"]["set"]>[1] } = {}) {
  s.cover.visible = true; s.cover.position.set(0, TABLE, -2.0);
  s.babyA.root.visible = true; s.babyA.root.position.set(-gap, TABLE + 0.02, -2.0); s.babyA.root.rotation.y = PI;
  s.babyB.root.visible = true; s.babyB.root.position.set(gap, TABLE + 0.02, -2.0); s.babyB.root.rotation.y = 0;
  s.babyA.set(t, o.a ?? {});
  s.babyB.set(t + 0.7, o.b ?? {});
}
/** Straight down on the table, turned so the table's length runs up the screen. */
const OVER = (h: number, x = 0, fov = 34, z = 0.25): Cam => ({ p: [x, h, -2.0 + z], t: [x, TABLE, -2.0], fov, roll: PI / 2 });

/** The same, turned the other way, so the baby at the far end of the blanket reads upright. */
const OVERB = (h: number, x = 0, fov = 30, z = 0.25): Cam => ({ ...OVER(h, x, fov, z), roll: -PI / 2 });
const UP = new THREE.Vector3(0, 1, 0);
/** A face shot: the camera goes where that face is looking, however they are posed. turn swings it
 *  round the head (radians), rise lifts it above the face, drop aims below it. */
function portrait(c: Ctx, who: Character, turn: number, dist: number, o: { rise?: number; drop?: number; push?: number } = {}) {
  const { rise = 0.3, drop = 0.35, push = 0.07 } = o;
  who.root.updateMatrixWorld(true);
  const face = who.headPos();
  const d = who.head.getWorldDirection(new THREE.Vector3()).setY(0).normalize().applyAxisAngle(UP, turn).multiplyScalar(dist * (1 - push * c.u));
  c.camera.position.set(face.x + d.x, face.y + rise, face.z + d.z);
  c.camera.lookAt(face.x, face.y - drop, face.z);
  c.camera.updateMatrixWorld();
}

/** The storm the night he was born, seen from inside. */
function stormRoom(s: S, c: Ctx, o: { door?: number; fire?: number; lampOn?: boolean; table?: boolean } = {}) {
  const t = c.t;
  s.kitchen.set(t, { fire: o.fire ?? 0.8, rain: 1, door: o.door ?? 0, glass: "#3a4880", glassA: 0.16, chairs: false, table: o.table ?? true, trees: false });
  if (o.lampOn !== false) {
    s.familyLamp.root.visible = true;
    s.familyLamp.root.position.set(2.45, TABLE + 0.6, -2.7);
    s.familyLamp.root.scale.setScalar(0.62);
    s.familyLamp.update(t, 0.85);
    lamp(s, 0, V(2.3, 4.1, -2.1), "#ffb060", 11, 13);
  }
  lamp(s, 1, V(HEARTH.x + 1.2, 2.2, -4.8), "#ff8a30", 14 * (o.fire ?? 0.8), 15);
  lamp(s, 2, V(0, 6, -8.4), "#8fa8ff", 7, 9);
}
/** Lightning: a brief blue-white wash at a moment inside the shot. */
function strike(s: S, c: Ctx, at: number) {
  const k = c.lt - at;
  if (k < 0 || k > 0.5) return;
  const a = Math.exp(-k * 9) * (0.6 + 0.4 * Math.sin(k * 60));
  s.atmos.hemi.intensity += a * 2.4;
  lamp(s, 3, V(0, 7, -9), "#cfe0ff", 130 * a, 22);
}
/** The kitchen the morning after. */
function morningRoom(s: S, c: Ctx, o: Parameters<S["kitchen"]["set"]>[1] = {}) {
  s.kitchen.set(c.t, { fire: 0.25, glass: "#d8ecff", ...o });
  lamp(s, 0, V(-3.5, 7.5, -4.5), "#ffd8a8", 9, 14);
}
/** Wren at the table, hands resting by the scissors. */
function wrenAtTable(s: S, c: Ctx, mood: Mood, o: FaceO & { head?: [number, number, number] } = {}) {
  const { head = [0, 0, 0], ...face } = o;
  put(s.wren, c.t, 0, -4.2, 0, { ...ATTABLE, head }, mood, { br: 0.7, ...face });
}
function tableScissors(s: S, x = 0.75, z = -1.75, open = 0.14, glint = 0) {
  s.scissors.root.visible = true;
  s.scissors.root.position.set(x, TABLE + 0.07, z);
  s.scissors.root.rotation.y = PI / 2 - 0.5;
  s.scissors.root.scale.setScalar(0.68);
  s.scissors.set(open, glint);
}
/** Milo in the chair at the end of the table, turned to her. */
function miloSeated(s: S, c: Ctx, mood: Mood, o: FaceO & { turn?: number } = {}) {
  const { turn = 0.42, ...face } = o;
  put(s.milo, c.t, -3.75, -1.9, PI / 2, { ...CHAIR, torso: [0.1, 0.1, 0], head: [0.04, turn, 0], armL: [-0.45, 0, -0.08], armR: [-0.45, 0, 0.08], foreL: [-0.9, 0, 0.3], foreR: [-0.9, 0, -0.3] }, mood, { open: miloTalk(c.t), br: 0.7, ...face });
}

const F = (s: number) => Math.max(0, s - 0.07);

function shots(T: Times): Shot[] {
  const list: Shot[] = [];
  /** add a shot starting when word i of line id is said */
  const on = (id: string, i: number, shot: Omit<Shot, "at">, lead = 0) => list.push({ at: Math.max(0, F(T.s(id, i)) + lead), ...shot });
  const run = (fn: (s: S, c: Ctx) => void) => (c: Ctx, s: S) => fn(s, c);
  const REC: Fx = { tag: "PREVIOUSLY" };

  // ---------------- recap: who, what he found, what it cost ----------------
  const beasts = (s: S, c: Ctx, solo = false) => {
    const t = c.t, form = smoother(clamp(0.6 + c.lt / 0.6));
    s.farmer.show(-2.15, 0.2, 0.22); s.farmer.face("determined", { t }); pose(s.farmer, GUARD); s.farmer.hands("fist"); s.farmer.animate(t);
    put(s.tailor, t, 2.15, -0.6, -0.2, STAND, "smile");
    put(s.baker, t, 0.25, -2.6, -0.04, { armL: [0, 0, -0.5], armR: [0, 0, 0.5], foreL: [-1.3, 0, 0.9], foreR: [-1.3, 0, -0.9] }, "smirk");
    s.stag.show(t, -3.7, 0, -4.6, 0.42, 1.02, form, smooth((form - 0.6) * 3));
    s.bear.show(t + 1, 0.4, 0, -7.6, -0.05, 1.42, form, smooth((form - 0.65) * 3));
    s.hawk.show(t + 2, 4.1, 1.2 + Math.sin(t * 2.4) * 0.18, -4.4, -0.42, 1.0, form, smooth((form - 0.7) * 3));
    if (solo) for (const o of [s.farmer.root, s.tailor.root]) o.visible = false;
    s.fx.leaves.show(t, 0, -2, 0.7);
  };
  list.push({
    at: 0, set: "town", env: "day", cam: { p: [0.3, 2.5, 18.2], t: [0, 4.7, -3], fov: 46 }, to: { p: [0, 3.2, 15.8], t: [0, 5.4, -3.4], fov: 46 }, ease: "out",
    sfx: [["riser", 0, 0.35], ["sub", 0.05, 0.9], ["swell", 0.1, 0.5]], fx: { ...REC, dof: 3, flash: 0.35, shake: 0.35, hit: 0.3, captionY: 0.8 },
    run: run((s, c) => beasts(s, c)),
  });
  on("r2", 0, {
    set: "town", env: "day", cam: { p: [0, 15.2, 11.6], t: [0, 0.4, 0.6], fov: 34 }, to: { p: [0, 13.6, 10.4], t: [0, 0.4, 0.6], fov: 33 }, ease: "out",
    sfx: [["sub", 0.04, 0.7], ["heartbeat", 0.15, 0.6]], fx: { ...REC, dof: 3, sat: 1.12 },
    run: run((s, c) => {
      const t = c.t;
      s.atmos.sunOverride = [0.4, 14, 2.5];
      put(s.milo, t, 0, 0, 0, STAND, "sad", { lookY: 0.25 });
      put(s.baker, t, -1.8, -0.1, 0.14, STAND, "calm");
      put(s.cooper, t, 1.8, -0.1, -0.14, STAND, "calm");
      s.decals[0].show("stag", -1.62, 0.25, PI - 0.04, 2.3, 4.6, 0.8);
      s.decals[1].show("bear", 1.62, 0.25, PI + 0.04, 2.3, 4.6, 0.8);
    }),
  });
  const raising = (s: S, c: Ctx, up: number) => {
    s.man.show(0.4, -4.6, -0.02);
    manArms(s, { armR: [-0.62 - up * 0.97, 0, 0.45 + up * 0.12], foreR: [-0.7 - up * 1.09, 0, -up * 0.15] });
    s.man.animate(c.t, { power: 1.1 - up * 0.55 });
    lamp(s, 0, s.man.lamp().add(V(-0.15, 0.25, 0.95)), "#4dffb0", 12, 9);
    s.fx.fog.show(c.t, 0, -2, 0.1);
  };
  on("r3", 0, {
    set: "town", env: "reveal", cam: { p: [0.0, 4.4, 7.4], t: [0.7, 5.9, -4.4], fov: 34 }, to: { p: [0.1, 5.0, 5.6], t: [0.7, 6.3, -4.3], fov: 31 },
    sfx: [["riser", 0, 0.6], ["hum", 0, 0.7]], fx: { ...REC, dof: 5, sharp: [0.4, 6.4, -3.6], captionY: 0.84 },
    run: run((s, c) => { s.town.set(c.t, { windows: "off" }); raising(s, c, smoother(clamp(c.lt / Math.max(0.8, c.len)))); }),
  });
  on("r3", 5, {
    set: "town", env: "reveal", cam: { p: [0.15, 5.7, 1.8], t: [0.45, 6.68, -4.0], fov: 27 }, to: { p: [0.2, 6.0, 1.0], t: [0.4, 6.72, -4.0], fov: 26 }, ease: "linear",
    sfx: [["sting", 0.55, 0.6], ["sub", 0.5, 0.8]], fx: { ...REC, dof: 4, sharp: [0.42, 6.7, -3.7], captionY: 0.86, bloom: 0.9 },
    run: run((s, c) => {
      s.town.set(c.t, { windows: "off" });
      raising(s, c, 1);
      s.man.face(smooth(c.lt / Math.max(0.5, T.e("r3") - T.s("r3", 5))), "smile");
    }),
  });
  const darkWolf = (s: S, t: number, x: number, z: number, ry: number, sc: number) => {
    s.wolf.setColors("#ff2a10", "#c01c12", "#050103");
    s.wolf.show(t, x, 0, z, ry, sc, 1, 1);
  };
  const leaving = (s: S, c: Ctx, walkK: number, z: number, grabbed: number) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.soren.show(0.3, z, PI - 0.06);
    pose(s.soren, blend({ head: [0, 0, 0] }, walk(t * 6, 0.55), walkK));
    if (grabbed > 0) { s.soren.armR.rotation.x = 0.55 * grabbed; s.soren.armR.rotation.z = 0.2 * grabbed; s.soren.head.rotation.y = 1.3 * grabbed; s.soren.torso.rotation.y = 0.45 * grabbed; }
    s.soren.wind = 0.8; s.soren.face("cold", { coal: 1, lookX: grabbed * 0.9 }); s.soren.animate(t);
    s.man.show(2.6, -13.5, 0.1); manArms(s, { armR: [-0.7, 0, 0.4], foreR: [-0.6, 0, 0] }); s.man.animate(t, { power: 1.2 });
    darkWolf(s, t, -3.2, z - 4.2, PI - 0.35, 1.0);
    lamp(s, 0, s.man.lamp().add(V(0, 0.3, 0.8)), "#4dffb0", 55, 20);
    s.fx.embers.show(t, 0, 0, -5, 1.2, 0.7, "#ff5a2a", 0.8);
  };
  on("r4", 0, {
    set: "town", env: "blood", cam: { p: [-0.6, 3.6, 9.4], t: [0.3, 4.0, -6], fov: 42 }, to: { p: [-0.6, 3.5, 8.4], t: [0.3, 4.1, -7], fov: 42 }, ease: "linear",
    sfx: [["steps", 0.05, 0.7], ["wind", 0, 0.6], ["growl", 0.1, 0.5]], fx: { ...REC, dof: 4, sharp: [0.3, 3.5, -1.5] },
    run: run((s, c) => leaving(s, c, 1, -0.6 - c.lt * 1.4, 0)),
  });
  on("r4", 4, {
    set: "town", env: "blood", cam: { p: [-10.2, 4.4, -2.6], t: [-0.4, 3.0, -1.35], fov: 36 }, to: { p: [-8.8, 4.3, -2.4], t: [-0.45, 2.95, -1.35], fov: 36 }, ease: "out",
    sfx: [["thud", 0.16, 0.6], ["swish", 0, 0.5]], fx: { ...REC, shake: 0.3, hit: 0.18, dof: 5, sharp: [0, 3.0, -2.0] },
    run: run((s, c) => {
      const g = smooth(c.lt / 0.22);
      leaving(s, c, 1 - g, -2.8, g);
      s.milo.show(0.18, -0.29 + (1 - g) * 0.8, PI + 0.3); pose(s.milo, GRABARM); s.milo.armR.rotation.x = -0.8; s.milo.hands("grab", "R"); s.milo.face("strain", { tear: 0.6 }); s.milo.wind = 0.5; s.milo.animate(c.t);
      s.man.root.visible = false; s.man.lantern.root.visible = false; s.wolf.root.visible = false;
    }),
  });
  list.push({
    at: T.e("r4") + 0.28, set: "black", env: "black", cam: { p: [0, 4, 10], t: [0, 4, 0], fov: 40 },
    sfx: [["boom", 0.0, 0.9], ["bong", 0.05, 0.6], ["shimmer", 0.3, 0.5]], fx: { black: true, hideCaptions: true, card: "SHADOWLESS\nPART 2\nthe one that cried" },
  });

  // ---------------- the morning after ----------------
  /** someone on the ground who will not wake: (cx, cz) is the middle of the body, head toward the camera */
  const down = (s: S, t: number, who: Character, bed: number, cx: number, cz: number, ry: number) => {
    const half = 2.4 * who.size, x = cx + Math.sin(ry) * half, z = cz + Math.cos(ry) * half;
    const b = s.beds[bed];
    b.visible = true; b.position.set(cx, 0.05, cz); b.rotation.y = ry; b.scale.set(who.size, 1, who.size);
    who.show(x, z, ry); pose(who, { ...LIEFLAT, head: [0.05, bed % 2 ? 0.4 : -0.4, 0.05] }); who.face("asleep", {}); who.wind = 0.02; who.animate(t);
  };
  const sleepers = (s: S, c: Ctx) => {
    const t = c.t;
    s.town.set(t, { windows: "off", stall: false });
    const spots: [number, number, number][] = [
      [-3.5, 2.4, 3.0], [0.3, 1.6, 3.3], [4.0, 2.6, 3.05], [-7.2, 1.2, 3.4], [-2.2, -3.8, 3.25], [1.7, -4.4, 2.95], [5.4, -3.6, 3.3], [-11.0, -1.0, 3.5],
      [-1.8, -10.4, 3.0], [2.0, -10.9, 3.25], [5.9, -10.0, 2.9], [9.6, -9.2, 3.35], [-0.4, -17.0, 3.1], [4.2, -16.6, 3.2], [-11.5, -13.5, 3.3],
    ];
    const folk = [s.baker, s.farmer, s.granny, s.more[0], s.girl, s.more[1], s.more[2], s.more[3], s.tailor, s.more[4], s.boy, s.more[5], s.more[6], s.more[7], s.cooper];
    spots.forEach(([cx, cz, ry], i) => down(s, t, folk[i], i, cx, cz, ry));
    s.fx.motes.show(t, 0, 0, -4, 0.15, 0.6, "#ffe6c0", 0.6);
  };
  on("k1", 0, {
    set: "town", env: "morning", cam: { p: [-6.0, 4.6, 9.6], t: [-2.2, 0.4, 0], fov: 40 }, via: { p: [-2.4, 9.0, 12.0], t: [-0.8, 0.3, -3], fov: 42 }, to: { p: [1.4, 15.0, 13.0], t: [0, 0.2, -6.5], fov: 44 }, ease: "smooth",
    sfx: [["wind", 0, 0.5], ["bong", 0.1, 0.35]], fx: { sat: 0.85, dof: 3, flash: 0.45, flashColor: "#fff2dc", captionY: 0.82 },
    run: run((s, c) => sleepers(s, c)),
  });
  on("k2", 0, {
    set: "town", env: "morning", cam: { p: [1.4, 4.4, 12.6], t: [-0.3, 2.2, -1], fov: 40 }, to: { p: [-0.2, 4.4, 11.8], t: [-1.2, 2.2, -1], fov: 40 }, ease: "linear",
    sfx: [["steps", 0.1, 0.5], ["steps", 0.9, 0.4]], fx: { sat: 0.88, dof: 5, sharp: [0, 2.6, -1] },
    run: run((s, c) => {
      const t = c.t, dx = 0.9 - c.lt * 0.75;
      s.town.set(t, { windows: "off", stall: false });
      const carry: Pose = { torso: [0.14, 0, 0], head: [0.22, 0, 0], armL: [-0.38, 0, -0.02], armR: [-0.38, 0, 0.02], foreL: [-0.62, 0, 0.12], foreR: [-0.62, 0, -0.12] };
      const legs = walk(t * 5.5, 0.34);
      put(s.cooper, t, -2.5 + dx, -1, PI / 2, { ...legs, ...carry }, "worried", { lookY: -0.5, br: 0 });
      put(s.farmer, t, 2.35 + dx, -1, -PI / 2, { ...legs, ...carry }, "sad", { lookY: -0.5, br: 0 });
      s.girl.show(1.3 + dx, -1, PI / 2, 1.98 + Math.abs(Math.sin(t * 5.5)) * 0.05); pose(s.girl, { ...LIEFLAT, lift: 0.56, armR: [0.1, 0, 0.3], armL: [0.25, 0, -0.2], head: [0.2, 0.5, 0.1], legL: [0.12, 0, -0.05] }); s.girl.face("asleep", {}); s.girl.wind = 0.05; s.girl.animate(t);
      // more of them behind, and Milo helping
      down(s, t, s.baker, 0, -4.4, -6.2, 3.3); down(s, t, s.granny, 1, -0.6, -7.2, 2.95); down(s, t, s.tailor, 2, 3.4, -6.4, 3.2); down(s, t, s.more[0], 3, 7.2, -4.6, 3.0); down(s, t, s.more[1], 4, -8.2, -3.4, 3.35);
      put(s.milo, t, -4.4 + dx * 0.4, -2.0, 0.7, { ...KNEEL, head: [0.3, 0, 0] }, "worried", { lookY: -0.6 });
    }),
  });
  on("k2", 8, {
    set: "kitchen", env: "morning", cam: { p: [2.6, 5.9, 8.6], t: [0.1, 3.4, -3.4], fov: 40 }, to: { p: [1.5, 5.3, 6.0], t: [0, 3.3, -3.6], fov: 39 },
    sfx: [["creak", 0.15, 0.3]], fx: { dof: 4, sharp: [0, 3.6, -4.2], captionY: 0.8 },
    run: run((s, c) => {
      morningRoom(s, c);
      wrenAtTable(s, c, "empty", { lookY: -0.75, head: [0.2, 0, 0] });
      tableScissors(s);
    }),
  });
  on("k2", 14, {
    set: "kitchen", env: "morning", cam: { p: [0.75, 6.0, 0.9], t: [0.75, TABLE, -1.85], fov: 34 }, to: { p: [0.75, 5.2, 0.5], t: [0.75, TABLE, -1.85], fov: 31 }, ease: "linear",
    sfx: [["sub", 0.05, 0.5], ["ding", Math.max(0.3, T.s("k2", 18) - T.s("k2", 14)), 0.55]], fx: { dof: 9, sharp: [0.75, TABLE, -1.75], captionY: 0.86 },
    run: run((s, c) => {
      morningRoom(s, c);
      wrenAtTable(s, c, "empty", { lookY: -0.75, head: [0.2, 0, 0] });
      const g = c.t - T.s("k2", 18);
      tableScissors(s, 0.75, -1.75, 0.16, g > -0.15 && g < 0.5 ? Math.sin((PI * (g + 0.15)) / 0.65) : 0);
    }),
  });
  on("k3", 0, {
    set: "kitchen", env: "morning", cam: { p: [3.3, 5.6, 3.4], t: [0.05, 3.85, -4.0], fov: 33 }, to: { p: [3.0, 5.4, 2.8], t: [0.0, 3.85, -4.1], fov: 32 }, ease: "linear",
    fx: { dof: 8, sharp: [0, 3.9, -3.6], captionY: 0.8 },
    run: run((s, c) => {
      morningRoom(s, c, { chairs: true });
      wrenAtTable(s, c, "calm", { lookX: 0.5, open: wrenTalk(c.t), head: [0.02, 0.22, 0] });
      tableScissors(s);
      put(s.milo, c.t, 2.75, -1.0, PI + 0.55, { head: [0, -0.1, 0] }, "worried");
    }),
  });
  on("k3", 3, {
    set: "kitchen", env: "morning", cam: { p: [0.7, 5.4, 1.6], t: [0.1, 5.7, -7], fov: 48 }, to: { p: [0.4, 5.6, 0.4], t: [0.1, 5.9, -7], fov: 46 }, ease: "linear",
    sfx: [["frost", 0.15, 0.7], ["wind", 0, 0.45]], fx: { dof: 3, sharp: [0, 5.9, -7], captionY: 0.82, sat: 0.95 },
    run: run((s, c) => {
      const f = smooth((c.lt - 0.15) / Math.max(1.2, c.len * 0.8));
      morningRoom(s, c, { frost: f * 0.95, glass: "#bcd8ff", glassA: 0.07 + f * 0.1 });
      lamp(s, 1, V(0, 6, -6), "#bcd8ff", 10 * f, 9);
    }),
  });
  on("k3", 10, {
    set: "kitchen", env: "morning", cam: { p: [0.7, 4.5, 1.6], t: [0, 3.42, -4.2], fov: 30 }, to: { p: [0.6, 4.45, 1.0], t: [0, 3.45, -4.2], fov: 29 }, ease: "linear",
    fx: { dof: 9, sharp: [0, 3.9, -3.6], captionY: 0.82 },
    run: run((s, c) => {
      morningRoom(s, c, { frost: 0.9 });
      wrenAtTable(s, c, "sad", { lookX: 0.45, open: wrenTalk(c.t), head: [0.03, 0.2, 0] });
    }),
  });
  on("k4", 0, {
    set: "kitchen", env: "morning", cam: { p: [1.1, 4.5, 1.2], t: [-3.6, 3.85, -1.9], fov: 30 }, to: { p: [0.5, 4.4, 0.8], t: [-3.65, 3.85, -1.9], fov: 29 }, ease: "linear",
    sfx: [["sub", 0.02, 0.45]], fx: { dof: 9, sharp: [-3.2, 4.0, -1.7], captionY: 0.82 },
    run: run((s, c) => { morningRoom(s, c); miloSeated(s, c, "determined"); portrait(c, s.milo, -0.45, 8.2); }),
  });
  on("k5", 0, {
    set: "kitchen", env: "morning", cam: { p: [-1.3, 4.7, 1.3], t: [0, 3.3, -4.2], fov: 31 }, to: { p: [-1.1, 4.55, 0.7], t: [0, 3.28, -4.2], fov: 30 }, ease: "linear",
    fx: { dof: 9, sharp: [0, 3.9, -3.6], captionY: 0.82 },
    run: run((s, c) => {
      morningRoom(s, c);
      wrenAtTable(s, c, "sad", { lookY: -0.7, open: wrenTalk(c.t), head: [0.26, -0.05, 0] });
      tableScissors(s);
    }),
  });
  on("k5", 6, {
    set: "kitchen", env: "morning", cam: { p: [0.2, 6.4, 1.0], t: [0, 3.0, -2.6], fov: 36 }, to: { p: [0.15, 5.8, 0.5], t: [0, 3.0, -2.6], fov: 34 }, ease: "out",
    sfx: [["snip", 0.14, 1.0], ["boom", 0.2, 0.55]], fx: { dof: 9, sharp: [0, 3.2, -2.4], flash: 0.35, flashAt: 0.16, captionY: 0.84, shake: 0.3, hit: 0.16 },
    run: run((s, c) => {
      morningRoom(s, c);
      wrenAtTable(s, c, "cold", { lookY: -0.6, head: [0.22, 0, 0] });
      const shut = smooth((c.lt - 0.06) / 0.09);
      s.scissors.root.visible = true;
      s.scissors.root.position.set(0.05, 3.2, -2.4);
      s.scissors.root.rotation.set(0.5, PI / 2 - 0.5, 0);
      s.scissors.root.scale.setScalar(0.85);
      s.scissors.set(0.72 * (1 - shut), shut > 0.8 && c.lt < 0.5 ? 1 - (c.lt - 0.14) * 3 : 0);
    }),
  });

  // ---------------- the night he was born ----------------
  const BIRTH: Fx = { sat: 0.9, vignette: 0.52 };
  on("b1", 0, {
    set: "kitchen", env: "storm", cam: { p: [-1.1, 4.3, 3.6], t: [0.5, 4.3, -4.8], fov: 40 }, to: { p: [-0.6, 4.4, 2.4], t: [0.6, 4.2, -4.8], fov: 38 }, ease: "linear",
    sfx: [["rain", 0, 0.8], ["thunder", Math.max(0.2, T.s("b1", 5) - T.s("b1", 0)), 1.0], ["wind", 0, 0.5]], fx: { ...BIRTH, dof: 5, sharp: [0.8, 3.6, -4.0], flash: 0.4, flashColor: "#cfe0ff" },
    run: run((s, c) => {
      stormRoom(s, c);
      strike(s, c, T.s("b1", 5) - T.s("b1", 0) + 0.05);
      put(s.young, c.t, 0.9, -4.6, -0.05, { ...CRADLE, head: [0.34, 0, 0.12] }, "worried", { lookY: -0.8 });
      cradled(s, s.babyA, s.young, c.t, { mood: "asleep" });
    }),
  });
  on("b1", 6, {
    set: "kitchen", env: "storm", cam: OVER(7.0, 0, 30), to: OVER(6.2, 0, 29), ease: "linear",
    sfx: [["heartbeat", 0.4, 0.45]], fx: { dof: 6, sharp: [0, TABLE + 0.5, -2.0], sat: 0.55, vignette: 0.65, captionY: 0.84 },
    run: run((s, c) => {
      stormRoom(s, c);
      s.cover.visible = true; s.cover.position.set(0, TABLE, -2.0);
      s.babyA.root.visible = true; s.babyA.root.position.set(0, TABLE + 0.02, -2.0); s.babyA.root.rotation.y = PI;
      s.babyA.set(c.t, { mood: "asleep", cold: true });
      lamp(s, 0, V(0.6, 4.6, -1.4), "#cfd8ff", 9, 9);
    }),
  });
  /** the shadow pouring out from his heels and taking a shape */
  const shadowGrows = (s: S, c: Ctx, age: number, o: Parameters<S["babyA"]["set"]>[1]) => {
    stormRoom(s, c);
    s.cover.visible = true; s.cover.position.set(0, TABLE, -2.0);
    s.babyA.root.visible = true; s.babyA.root.position.set(-1.25, TABLE + 0.02, -2.0); s.babyA.root.rotation.y = PI;
    s.babyA.set(c.t, { mood: "asleep" });
    const spread = smooth(age / 0.9);
    s.pool.visible = true;
    s.pool.position.set(-0.3 + spread * 1.35, TABLE + 0.06, -2.0);
    s.pool.scale.set(0.15 + spread * 1.35, 0.12 + spread * 0.75, 1);
    const rise = smooth((age - 0.45) / 0.8);
    if (rise > 0.01) {
      s.babyB.root.visible = true;
      s.babyB.root.position.set(1.25, TABLE + 0.02 - 0.55 * (1 - rise), -2.0);
      s.babyB.set(c.t + 0.7, o);
    }
    // the green light dies down as it turns into a child
    lamp(s, 2, V(1.3, 3.6, -1.6), "#3dffa8", (4 + 5 * rise) * (o?.shadow?.head === false ? 0.25 : 1), 7);
  };
  const DARK = { body: true, head: true, face: true, hands: true, nose: true };
  on("b2", 0, {
    set: "kitchen", env: "storm", cam: OVERB(11.6, 0.0, 33), to: OVERB(8.4, 0.95, 31), ease: "smooth",
    sfx: [["sub", 0.0, 0.8], ["whisper", 0.2, 0.7], ["sting", Math.max(0.3, T.s("b2", 3) - T.s("b2", 0)), 0.6]], fx: { ...BIRTH, dof: 6, sharp: [0.6, TABLE + 0.5, -2.0], captionY: 0.86 },
    run: run((s, c) => shadowGrows(s, c, c.lt + 0.1, { shadow: DARK, eyes: smooth((c.t - T.s("b2", 3)) / 0.3) })),
  });
  on("b3", 0, {
    set: "town", env: "memory", cam: { p: [2.2, 3.0, 8.6], t: [0.2, 2.6, -0.6], fov: 40 }, to: { p: [1.4, 2.8, 7.6], t: [0.2, 2.7, -0.6], fov: 40 }, ease: "linear",
    sfx: [["shimmer", 0, 0.7], ["growl", 0.9, 0.25]], fx: { sepia: 0.22, flash: 0.45, flashColor: "#fff2d8", dof: 6, sharp: [0, 2.6, 0], vignette: 0.5 },
    run: run((s, c) => {
      const t = c.t, k = smooth((c.lt - 0.4) / 1.4);
      s.town.set(t, { windows: "day", stall: false });
      put(s.boy, t, -1.0, 0.4, 0.55, STAND, k > 0.5 ? "awe" : "happy", { lookX: 0.8 });
      s.fox.show(t, 1.2, 0, -0.5, -0.75, 1.15, 0.25 + 0.75 * k, smooth(k * 2 - 0.8));
      s.fx.motes.show(t, 0, 0, 0, 0.3, 0.5, "#ffdca0", 0.8);
      s.fx.leaves.show(t, 0, -3, 0.5);
    }),
  });
  on("b3", 8, {
    set: "kitchen", env: "storm", cam: OVERB(7.4, 1.72, 28), to: OVERB(6.7, 1.76, 27), ease: "linear",
    sfx: [["heartbeat", 0.1, 0.8], ["sub", 0.05, 0.6]], fx: { ...BIRTH, dof: 8, sharp: [1.9, TABLE + 0.7, -2.0], captionY: 0.86 },
    run: run((s, c) => shadowGrows(s, c, 3, { shadow: DARK, eyes: 1 })),
  });
  on("b4", 0, {
    set: "kitchen", env: "storm", cam: OVERB(7.6, 1.65, 28), to: OVERB(7.0, 1.7, 27), ease: "linear",
    sfx: [["pop", Math.max(0.1, T.s("b4", 5) - T.s("b4", 0)), 0.6], ["pop", Math.max(0.2, T.s("b4", 7) - T.s("b4", 0)), 0.6], ["shimmer", Math.max(0.3, T.s("b4", 7) - T.s("b4", 0)), 0.4]],
    fx: { ...BIRTH, dof: 8, sharp: [1.9, TABLE + 0.7, -2.0], captionY: 0.86 },
    run: run((s, c) => {
      const t = c.t, nose = t >= T.s("b4", 5) - 0.03, face = t >= T.s("b4", 7) - 0.03;
      shadowGrows(s, c, 3, { shadow: { body: true, hands: true, head: !face, face: !face, nose: !nose }, eyes: face ? 1 - smooth((t - T.s("b4", 7)) / 0.5) : 1, mood: "asleep", open: face ? 0.25 : 0 });
    }),
  });
  on("b4", 8, {
    set: "kitchen", env: "storm", cam: OVERB(8.6, 1.3, 31), to: OVERB(10.0, 0.7, 32), ease: "linear",
    sfx: [["pop", 0.3, 0.5], ["shimmer", 0.4, 0.6]], fx: { ...BIRTH, dof: 6, sharp: [0.8, TABLE + 0.5, -2.0], captionY: 0.86 },
    run: run((s, c) => {
      const hands = c.t >= T.s("b4", 10) - 0.03, body = c.t >= T.e("b4") + 0.05;
      shadowGrows(s, c, 3, { shadow: { body: !body, hands: !hands }, mood: "asleep", kick: 0.6 });
    }),
  });
  const heels = (s: S, c: Ctx, gap: number, power = 1) => {
    s.thread.draw([V(-gap + 0.95, TABLE + 0.26, -2.0), V(0, TABLE + 0.12, -1.96), V(gap - 0.95, TABLE + 0.26, -2.0)], c.camera, c.t, 0, power, 0.075, 0.035, 2);
  };
  on("b5", 0, {
    set: "kitchen", env: "storm", cam: OVER(11.8, 0.35, 34), to: OVER(10.9, 0.35, 33), ease: "linear",
    sfx: [["sub", 0.05, 0.7], ["thunder", 0.6, 0.5]], fx: { ...BIRTH, dof: 4, sharp: [0, TABLE + 0.5, -2.0], captionY: 0.91 },
    run: run((s, c) => { stormRoom(s, c); strike(s, c, 0.6); twins(s, c.t, 1.3, { a: { mood: "asleep", kick: 0.3 }, b: { mood: "asleep", kick: 0.3 } }); heels(s, c, 1.3); }),
  });
  on("b5", 8, {
    set: "kitchen", env: "storm", cam: OVER(6.2, 0, 27), to: OVER(5.2, 0, 24), ease: "linear",
    sfx: [["hum", 0, 0.7], ["heartbeat", 0.2, 0.8]], fx: { ...BIRTH, dof: 8, sharp: [0, TABLE + 0.2, -2.0], captionY: 0.86 },
    run: run((s, c) => { stormRoom(s, c); twins(s, c.t, 1.3, { a: { mood: "asleep" }, b: { mood: "asleep" } }); heels(s, c, 1.3); }),
  });
  on("b6", 0, {
    set: "kitchen", env: "storm", cam: { p: [0, 7.4, 2.0], t: [0, TABLE, -1.85], fov: 32 }, to: { p: [0, 6.8, 1.6], t: [0, TABLE, -1.85], fov: 31 }, ease: "linear",
    sfx: [["riser", 0, 0.4], ["snip", Math.max(0.3, T.s("b6", 2) - T.s("b6", 0) + 0.05), 1.0], ["thunder", Math.max(0.3, T.s("b6", 2) - T.s("b6", 0) + 0.05), 0.9]],
    fx: { ...BIRTH, dof: 7, sharp: [0, TABLE + 0.4, -1.9], flash: 0.6, flashAt: Math.max(0.3, T.s("b6", 2) - T.s("b6", 0) + 0.05), flashColor: "#e8f0ff", shake: 0.5, hit: Math.max(0.3, T.s("b6", 2) - T.s("b6", 0) + 0.05), captionY: 0.86 },
    run: run((s, c) => {
      const cut = T.s("b6", 2) - T.s("b6", 0) + 0.05, done = c.lt >= cut;
      stormRoom(s, c);
      twins(s, c.t, 1.3, { a: { mood: done ? "wail" : "asleep", open: done ? 0.8 : 0 }, b: { mood: done ? "wail" : "asleep", open: done ? 0.8 : 0 } });
      if (!done) heels(s, c, 1.3);
      const come = smooth(c.lt / Math.max(0.3, cut - 0.1)), shut = smooth((c.lt - cut + 0.07) / 0.09);
      s.scissors.root.visible = true;
      s.scissors.root.position.set(0, TABLE + 0.62, -2.0 + 0.55 + (1 - come) * 1.8);
      s.scissors.root.rotation.set(-0.2, -PI / 2, 0);
      s.scissors.root.scale.setScalar(0.8);
      s.scissors.set(0.75 * (1 - shut), 0.35 * come);
    }),
  });
  on("b6", 3, {
    set: "kitchen", env: "storm", cam: OVER(11.8, 0.35, 34), to: OVER(10.8, 0.35, 33), ease: "out",
    sfx: [["gasp", 0.05, 0.5]], fx: { ...BIRTH, dof: 4, sharp: [0, TABLE + 0.5, -2.0], shake: 0.12, captionY: 0.91 },
    run: run((s, c) => {
      stormRoom(s, c);
      const cry = { mood: "wail" as Mood, open: 0.55 + 0.4 * Math.abs(Math.sin(c.t * 9)), kick: 1.4 };
      twins(s, c.t, 1.3, { a: cry, b: { ...cry, open: 0.55 + 0.4 * Math.abs(Math.cos(c.t * 8)) } });
      strike(s, c, 0.45);
    }),
  });
  on("b6", 6, {
    set: "kitchen", env: "storm", cam: { p: [2.4, 5.6, 2.4], t: [0.0, 3.8, -3.8], fov: 34 }, to: { p: [2.0, 5.4, 2.0], t: [0.0, 4.0, -3.9], fov: 33 }, ease: "out",
    sfx: [["swish", 0.05, 0.8], ["whoosh", 0.15, 0.4]], fx: { ...BIRTH, dof: 8, sharp: [0, 3.6, -3.0], captionY: 0.84 },
    run: run((s, c) => {
      const up = smooth((c.lt - 0.05) / 0.55);
      stormRoom(s, c);
      put(s.young, c.t, 0, -3.95, 0, blend({ torso: [0.42, 0, 0], head: [0.3, 0, 0], armL: [-0.85, 0, -0.1], armR: [-0.85, 0, 0.1], foreL: [-0.3, 0, 0.35], foreR: [-0.3, 0, -0.35] }, CRADLE, up), "fear", { lookY: -0.7, br: 0 });
      cradled(s, s.babyA, s.young, c.t, { mood: "wail", open: 0.8, kick: 1 });
    }),
  });
  on("b6", 10, {
    set: "kitchen", env: "storm", cam: { p: [-6.6, 4.8, 1.2], t: [-2.4, 3.4, -4.7], fov: 40 }, to: { p: [-7.4, 4.5, 0.4], t: [-4.4, 3.2, -4.7], fov: 40 }, ease: "smooth",
    sfx: [["steps", 0.05, 0.8], ["fire", 0.1, 0.8]], fx: { ...BIRTH, dof: 4, sharp: [-4, 3.4, -4.6] },
    run: run((s, c) => {
      const t = c.t, k = smooth(c.lt / Math.max(0.6, c.len));
      stormRoom(s, c, { fire: 1.35 });
      const x = -0.6 - k * 4.4;
      put(s.young, t, x, -4.7, -PI / 2 + 0.2, { ...walk(t * 10, 0.6), ...CRADLE }, "fear", { br: 0 });
      s.young.wind = 0.9; s.young.animate(t);
      cradled(s, s.babyA, s.young, t, { mood: "wail", open: 0.6 });
    }),
  });
  on("b7", 0, {
    set: "kitchen", env: "storm", cam: { p: [-4.2, 6.2, 3.4], t: [1.2, 2.3, -2.6], fov: 40 }, to: { p: [-3.6, 5.8, 2.6], t: [2.2, 2.4, -3.0], fov: 39 }, ease: "linear",
    sfx: [["sub", 0.05, 0.9], ["wind", 0, 0.7], ["whisper", 0.4, 0.4]], fx: { ...BIRTH, dof: 4, sharp: [0.6, TABLE, -2.0], sat: 0.7, captionY: 0.86 },
    run: run((s, c) => {
      const k = smooth((c.lt - 0.25) / Math.max(0.8, c.len * 0.8));
      stormRoom(s, c);
      s.cover.visible = true; s.cover.position.set(0, TABLE, -2.0);
      s.pool.visible = true;
      s.pool.position.set(0.7 + k * 2.6, TABLE + 0.06, -2.0 - k * 0.5);
      s.pool.scale.set(1.0 - k * 0.8, 0.55 - k * 0.45, 1);
      s.frameGlow.visible = k > 0.3; s.frameGlow.position.set(7.3, 1.2, -6.6); s.frameGlow.scale.setScalar(3.2);
      (s.frameGlow.material as THREE.SpriteMaterial).opacity = 0.5 * smooth((k - 0.3) * 2);
      lamp(s, 0, V(0.4, 4.4, -1.4), "#cfd8ff", 8, 9);
    }),
  });
  on("b7", 5, {
    set: "kitchen", env: "storm", cam: { p: [3.6, 4.6, 3.4], t: [6.9, 3.8, -7], fov: 42 }, to: { p: [4.4, 4.5, 2.4], t: [7.1, 3.7, -7], fov: 40 }, ease: "out",
    sfx: [["thud", 0.14, 1.0], ["creak", 0, 0.7], ["rain", 0, 0.9], ["thunder", 0.35, 0.8]], fx: { ...BIRTH, dof: 4, sharp: [7.3, 3.4, -7], shake: 0.45, hit: 0.14 },
    run: run((s, c) => {
      const bang = smooth(c.lt / 0.14);
      stormRoom(s, c, { door: bang * (1 - 0.06 * Math.abs(Math.sin(c.lt * 9)) * Math.exp(-c.lt * 2)) });
      strike(s, c, 0.35);
      s.fx.leaves.show(c.t, 7.0, -5.5, 2.4);
      s.fx.fog.show(c.t, 7.3, -9, 0.1);
    }),
  });
  on("b7", 9, {
    set: "kitchen", env: "storm", cam: { p: [5.2, 5.2, 4.4], t: [3.1, 3.4, -2.6], fov: 37 }, to: { p: [4.9, 5.0, 3.7], t: [3.0, 3.4, -2.6], fov: 36 }, ease: "linear",
    sfx: [["creak", Math.max(0.2, T.s("b7", 13) - T.s("b7", 9)), 0.4], ["click", Math.max(0.2, T.s("b7", 13) - T.s("b7", 9)), 0.7]], fx: { ...BIRTH, dof: 6, sharp: [3.4, 3.6, -2.4] },
    run: run((s, c) => {
      const lift = smooth((c.t - T.s("b7", 13) + 0.1) / 0.5);
      stormRoom(s, c, { door: 1, lampOn: false });
      put(s.father, c.t, 4.15, -2.45, -PI / 2 - 0.1, { armL: [-1.15 + 0.3 * lift, 0, 0.1], foreL: [-0.2 - 0.6 * lift, 0, 0], torso: [0.12 * (1 - lift), 0, 0], head: [0.15, 0, 0] }, "calm", { br: 0.5 });
      s.familyLamp.root.visible = true;
      s.familyLamp.root.scale.setScalar(0.62);
      s.familyLamp.root.position.set(2.45, TABLE + 0.6 + lift * 0.9, -2.7 + lift * 0.2);
      s.familyLamp.update(c.t, 0.95);
      lamp(s, 0, s.familyLamp.root.position.clone().add(V(0, 0.2, 0.6)), "#ffb060", 13, 13);
      lamp(s, 2, V(6.6, 6.0, 0.4), "#ffb070", 16, 11);
    }),
  });
  on("b7", 14, {
    set: "kitchen", env: "storm", cam: { p: [6.6, 4.6, 3.6], t: [7.3, 3.9, -7], fov: 38 }, to: { p: [6.8, 4.5, 2.6], t: [7.3, 3.8, -8], fov: 37 }, ease: "linear",
    sfx: [["steps", 0.1, 0.7], ["thunder", 0.5, 0.6]], fx: { ...BIRTH, dof: 4, sharp: [7.3, 3.4, -5.6] },
    run: run((s, c) => {
      const t = c.t, z = -3.6 - c.lt * 2.3;
      stormRoom(s, c, { door: 1, lampOn: false });
      strike(s, c, 0.5);
      put(s.father, t, 7.35, z, PI, { ...walk(t * 7, 0.5), armR: [-0.55, 0, 0.3], foreR: [-0.5, 0, 0] }, "calm", { br: 0 });
      s.father.wind = 1.1; s.father.animate(t);
      const h = s.father.handPos("R");
      s.familyLamp.root.visible = true; s.familyLamp.root.scale.setScalar(0.72);
      s.familyLamp.root.position.set(h.x + 0.35, h.y - 0.9, h.z);
      s.familyLamp.update(t, 1);
      lamp(s, 0, h.clone().add(V(-0.2, -0.3, 0.3)), "#ffb060", 16, 13);
      lamp(s, 2, V(6.0, 5.6, -0.6), "#ffb070", 22, 12);
      s.fx.leaves.show(t, 7.3, -8, 2.0);
    }),
  });
  on("b8", 0, {
    set: "kitchen", env: "storm", cam: { p: [2.6, 6.2, 5.4], t: [7.2, 3.4, -8], fov: 36 }, to: { p: [3.0, 6.0, 4.4], t: [7.3, 3.5, -8], fov: 35 }, ease: "linear",
    sfx: [["rain", 0, 0.6], ["sub", 0.2, 0.7]], fx: { ...BIRTH, dof: 3, sharp: [6.4, 3.6, -3.4], vignette: 0.66, captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t, away = smooth(c.lt / Math.max(1.5, c.len));
      stormRoom(s, c, { door: 1, lampOn: false });
      put(s.young, t, 6.35, -3.3, PI - 0.85, { ...CRADLE, head: [0.05, 0.3, 0] }, "sad", { lookX: 0.5 });
      cradled(s, s.babyA, s.young, t, { mood: "asleep" });
      s.farLamp.visible = true;
      s.farLamp.position.set(8.2 + away * 1.2, 2.2, -13 - away * 9);
      s.farLamp.scale.setScalar(2.2 - away * 1.4);
      (s.farLamp.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - smooth((c.lt - c.len * 0.55) / (c.len * 0.5)));
      lamp(s, 0, V(5.0, 5.4, -1.0), "#ffb878", 6, 9);
    }),
  });

  // ---------------- two cakes ----------------
  on("c1", 0, {
    set: "kitchen", env: "morning", cam: { p: [0.9, 4.45, 0.2], t: [-3.6, 3.85, -1.9], fov: 30 }, to: { p: [0.4, 4.4, 0.1], t: [-3.6, 3.88, -1.9], fov: 29 }, ease: "linear",
    fx: { dof: 9, sharp: [-3.2, 4.0, -1.7], captionY: 0.82, flash: 0.35, flashColor: "#fff2dc" },
    run: run((s, c) => { morningRoom(s, c); miloSeated(s, c, "soft"); portrait(c, s.milo, -0.3, 7.8); }),
  });
  on("c2", 0, {
    set: "kitchen", env: "morning", cam: { p: [-1.0, 4.35, 0.9], t: [0, 3.45, -4.2], fov: 28 }, to: { p: [-0.9, 4.35, 0.3], t: [0, 3.48, -4.2], fov: 27 }, ease: "linear",
    sfx: [["heartbeat", 0.0, 0.5]], fx: { dof: 10, sharp: [0, 3.9, -3.6], captionY: 0.82 },
    run: run((s, c) => {
      const said = c.t > T.e("c2") + 0.15;
      morningRoom(s, c);
      wrenAtTable(s, c, said ? "closed" : "sad", { lookX: -0.4, lookY: -0.3, open: wrenTalk(c.t), head: [said ? 0.2 : 0.06, -0.15, 0] });
    }),
  });
  /** little Milo at the table with the cakes */
  const littleMilo = (s: S, c: Ctx, mood: Mood, o: FaceO = {}) => put(s.miloK, c.t, 0, -4.15, 0, { ...KNEELBOTH, armL: [-0.7, 0, -0.1], armR: [-0.7, 0, 0.1], foreL: [-0.9, 0, 0.4], foreR: [-0.9, 0, -0.4] }, mood, { y: 0.86, ...o });
  const cakeAt = (s: S, c: Ctx, cake: S["cakeA"], x: number, y: number, z: number, lit = 1, gone = false) => {
    cake.root.visible = true;
    cake.root.position.set(x, y, z);
    cake.set(c.t, lit, gone);
  };
  const candles = (s: S, x: number, z: number) => lamp(s, 1, V(x, 4.2, z + 0.5), "#ffb860", 7, 7);
  const BDAY: Fx = { sepia: 0.18, vignette: 0.5 };
  on("c3", 0, {
    set: "kitchen", env: "memory", cam: { p: [1.4, 5.0, 4.0], t: [0, 3.2, -3.0], fov: 38 }, to: { p: [0.9, 4.8, 3.2], t: [0, 3.2, -3.0], fov: 37 }, ease: "linear",
    sfx: [["shimmer", 0, 0.7]], fx: { ...BDAY, dof: 6, sharp: [0, 3.2, -3.0], flash: 0.45, flashColor: "#fff2d8" },
    run: run((s, c) => {
      s.kitchen.set(c.t, { fire: 0.7, glass: "#ffe8c8" });
      littleMilo(s, c, "happy", { lookY: -0.6 });
      cakeAt(s, c, s.cakeA, 0, TABLE, -2.2);
      candles(s, 0, -2.2);
    }),
  });
  on("c3", 5, {
    set: "kitchen", env: "memory", cam: { p: [0, 7.0, 2.4], t: [0, 2.7, -2.1], fov: 34 }, to: { p: [0, 6.4, 1.8], t: [0, 2.7, -2.1], fov: 33 }, ease: "out",
    sfx: [["pop", 0.03, 0.5], ["ding", 0.1, 0.45]], fx: { ...BDAY, dof: 8, sharp: [0, 3.0, -2.0], captionY: 0.84 },
    run: run((s, c) => {
      s.kitchen.set(c.t, { fire: 0.7, glass: "#ffe8c8" });
      littleMilo(s, c, "awe", { lookY: -0.7 });
      cakeAt(s, c, s.cakeA, -1.0, TABLE, -1.9);
      cakeAt(s, c, s.cakeB, 1.0, TABLE, -1.9);
      candles(s, 0, -1.9);
    }),
  });
  on("c3", 7, {
    set: "kitchen", env: "memory", cam: { p: [3.2, 5.4, 4.4], t: [0.7, 3.5, -2.8], fov: 38 }, to: { p: [3.0, 5.3, 3.8], t: [1.0, 3.5, -2.8], fov: 38 }, ease: "linear",
    fx: { ...BDAY, dof: 6, sharp: [1.2, 3.4, -2.4] },
    run: run((s, c) => {
      const take = smooth((c.lt - 0.5) / 1.1);
      s.kitchen.set(c.t, { fire: 0.7, glass: "#ffe8c8", chairs: false });
      put(s.miloK, c.t, -0.9, -4.0, 0.3, STAND, "smile", { lookX: 0.6, lookY: 0.2, y: 0.55 });
      put(s.wren, c.t, 2.35 + take * 0.5, -3.5, -0.75 + take * 1.5, { torso: [0.16, 0, 0], head: [0.2, 0, 0], armL: [-0.75, 0, 0.1], armR: [-0.75, 0, -0.1], foreL: [-0.55, 0, 0.3], foreR: [-0.55, 0, -0.3] }, "soft", { lookX: -0.5, open: wrenTalk(0) });
      cakeAt(s, c, s.cakeA, -0.9, TABLE, -1.9);
      const h = s.wren.handPos("L").add(s.wren.handPos("R")).multiplyScalar(0.5);
      const k = smooth((c.lt - 0.15) / 0.45);
      const p = V(1.0, TABLE, -1.9).lerp(V(h.x, h.y + 0.05, h.z + 0.2), k);
      cakeAt(s, c, s.cakeB, p.x, p.y, p.z);
      candles(s, 0, -1.9);
    }),
  });
  on("c4", 0, {
    set: "step", env: "night", cam: { p: [-2.4, 3.0, 6.2], t: [0.1, 2.2, -0.7], fov: 38 }, to: { p: [-1.8, 2.7, 5.2], t: [0.2, 2.0, -0.7], fov: 37 }, ease: "linear",
    sfx: [["creak", 0.05, 0.5], ["wind", 0, 0.4]], fx: { dof: 5, sharp: [0.4, 2.2, -0.7] },
    run: run((s, c) => {
      const set = smooth((c.lt - 0.2) / 0.9);
      s.step.set({ window: "#ffb860" });
      put(s.wren, c.t, -0.35, -1.25, 0.75, { ...KNEEL, torso: [0.3 + 0.12 * set, 0, 0], head: [0.25, 0, 0], armR: [-0.95, 0, -0.1], armL: [-0.95, 0, 0.1], foreR: [-0.35, 0, -0.2], foreL: [-0.35, 0, 0.2] }, "sad", { lookY: -0.6, y: 0.6, open: 0 });
      cakeAt(s, c, s.cakeA, 0.65, 0.62 + 0.55 * (1 - set), -0.45);
      s.cakeA.root.scale.setScalar(0.85);
      lamp(s, 0, V(0.7, 2.2, 0.2), "#ffb860", 8, 7);
      lamp(s, 2, V(-1.8, 3.4, 1.8), "#ffd4a8", 8, 8);
      lamp(s, 1, V(4.6, 4.6, -1.2), "#ffb060", 14, 10);
    }),
  });
  on("c4", 7, {
    set: "step", env: "morning", cam: { p: [1.4, 4.6, 3.6], t: [0.6, 0.7, -0.45], fov: 32 }, to: { p: [1.0, 3.9, 2.9], t: [0.6, 0.7, -0.45], fov: 31 }, ease: "linear",
    sfx: [["whoosh", 0, 0.4], ["shimmer", 0.2, 0.3]], fx: { dof: 8, sharp: [0.65, 0.7, -0.45], sat: 0.85, flash: 0.35, flashColor: "#ffffff", captionY: 0.82 },
    run: run((s, c) => {
      s.step.set({ window: "#6a7890", glow: 0.8 });
      cakeAt(s, c, s.cakeA, 0.65, 0.62, -0.45, 0, true);
      s.cakeA.root.scale.setScalar(0.85);
      s.crumbs.visible = true; s.crumbs.scale.setScalar(1); s.crumbs.position.set(0.65, 0.62, -0.45);
      s.fx.leaves.show(c.t, 0, 2, 0.5);
    }),
  });
  const PICK = { x: 0.4, y: 0.64, z: -0.55 };
  /** a point on the drawing, from its pixel position */
  const px = (u: number, v: number): [number, number] => [PICK.x + (u / 1024 - 0.5) * 2.6, PICK.z + (v / 768 - 0.5) * 1.95];
  const drawn = (s: S, c: Ctx) => {
    s.step.set({ window: "#ffb860" });
    s.drawing.visible = true; s.drawing.position.set(PICK.x, PICK.y, PICK.z); s.drawing.rotation.set(-PI / 2, 0, 0);
    lamp(s, 0, V(PICK.x - 1.2, 2.6, PICK.z + 1.0), "#ffdcae", 5, 7);
  };
  on("c5", 0, {
    set: "step", env: "night", cam: { p: [0.4, 5.6, 2.6], t: [0.4, 0.62, -0.55], fov: 34 }, to: { p: [0.4, 4.9, 1.9], t: [0.4, 0.62, -0.55], fov: 33 }, ease: "linear",
    sfx: [["paper", Math.max(0.3, T.s("c5", 5) - T.s("c5", 0) - 0.2), 0.8]], fx: { dof: 6, sharp: [0.4, 0.62, -0.55], captionY: 0.82 },
    run: run((s, c) => {
      drawn(s, c);
      const lift = smooth((c.t - T.s("c5", 5) + 0.35) / 0.7);
      cakeAt(s, c, s.cakeB, PICK.x + lift * 3.0, 0.66 + lift * 0.8, PICK.z - lift * 0.9, 0, true);
      s.cakeB.root.scale.setScalar(1.25);
      // what is left of the cake goes up with the plate
      s.crumbs.visible = true; s.crumbs.scale.setScalar(1.25); s.crumbs.position.copy(s.cakeB.root.position);
    }),
  });
  const look = (u: number, v: number, h: number, dz = 0.4): Cam => { const [x, z] = px(u, v); return { p: [x, h, z + dz], t: [x, PICK.y, z], fov: 30 }; };
  on("c5", 9, {
    set: "step", env: "night", cam: look(300, 480, 3.0), via: look(404, 484, 2.75), to: look(470, 490, 2.7), ease: "linear",
    sfx: [["paper", 0.02, 0.4]], fx: { dof: 4, sharp: [0.2, 0.62, -0.25], captionY: 0.84, vignette: 0.55 },
    run: run((s, c) => drawn(s, c)),
  });
  on("c5", 15, {
    set: "step", env: "night", cam: look(600, 450, 3.3), via: look(690, 320, 3.0), to: look(690, 180, 2.1, 0.3), ease: "smooth",
    sfx: [["hum", 0, 0.8], ["sting", Math.max(0.4, T.s("c5", 21) - T.s("c5", 15) - 0.1), 0.45]], fx: { dof: 4, sharp: [0.85, 0.62, -0.9], captionY: 0.84, vignette: 0.66 },
    run: run((s, c) => drawn(s, c)),
  });
  on("c6", 0, {
    set: "kitchen", env: "morning", cam: { p: [0.2, 4.4, 0.1], t: [-3.65, 3.9, -1.9], fov: 27 }, to: { p: [-0.2, 4.38, 0.0], t: [-3.65, 3.92, -1.9], fov: 26 }, ease: "linear",
    fx: { dof: 10, sharp: [-3.2, 4.0, -1.7], captionY: 0.82 },
    run: run((s, c) => { morningRoom(s, c); miloSeated(s, c, "soft", { turn: 0.5 }); portrait(c, s.milo, -0.6, 7.4); }),
  });
  const atDoor = (s: S, c: Ctx, mood: Mood) => {
    s.kitchen.set(c.t, { fire: 0.6, glass: "#2a6a52", glassA: 0.2, chairs: false });
    put(s.wren, c.t, 7.95, -5.55, PI - 0.28, { torso: [0.08, 0, 0], head: [0.24, 0.9, 0], armL: [-1.0, 0, 0.14], foreL: [-0.5, 0, 0.1], armR: [0.02, 0, 0.08] }, mood, { lookY: -0.4, br: 1.4, open: wrenTalk(c.t) });
    s.underDoor.visible = true; s.underDoor.position.set(7.35, 0.22, -6.85); s.underDoor.scale.set(4.6, 0.8 + Math.sin(c.t * 2.3) * 0.08, 1);
    (s.underDoor.material as THREE.SpriteMaterial).opacity = 0.9;
    lamp(s, 0, V(7.3, 0.6, -6.3), "#3dffa8", 12, 8);
    lamp(s, 1, V(3.0, 5.0, -2.6), "#ffb070", 8, 11);
  };
  on("c7", 0, {
    set: "kitchen", env: "hearth", cam: { p: [4.4, 4.0, -1.2], t: [7.9, 3.5, -6.2], fov: 36 }, to: { p: [4.8, 3.9, -1.8], t: [8.0, 3.4, -6.3], fov: 35 }, ease: "linear",
    sfx: [["hum", 0, 0.7], ["creak", 0.2, 0.3]], fx: { dof: 6, sharp: [8.2, 3.4, -6.2], sepia: 0.14, vignette: 0.6, flash: 0.3, flashColor: "#7dffc8" },
    run: run((s, c) => { atDoor(s, c, "cry"); portrait(c, s.wren, 0.9, 7.0, { drop: 0.55, push: 0.1 }); }),
  });
  on("c8", 0, {
    set: "kitchen", env: "morning", cam: { p: [0.6, 3.9, -0.4], t: [-3.65, 3.85, -1.9], fov: 29 }, to: { p: [0.2, 3.9, -0.5], t: [-3.65, 3.88, -1.9], fov: 28 }, ease: "linear",
    fx: { dof: 10, sharp: [-3.2, 4.0, -1.7], captionY: 0.82 },
    run: run((s, c) => { morningRoom(s, c); miloSeated(s, c, "worried", { turn: 0.45 }); portrait(c, s.milo, -0.25, 7.0, { push: 0.12 }); }),
  });
  on("c9", 0, {
    set: "kitchen", env: "memory", cam: { p: [3.6, 3.6, 2.4], t: [7.0, 2.4, -5.6], fov: 40 }, to: { p: [3.2, 3.6, 2.8], t: [6.4, 2.4, -4.8], fov: 40 }, ease: "linear",
    sfx: [["steps", 0.1, 0.6], ["shimmer", 0, 0.5]], fx: { ...BDAY, dof: 5, sharp: [6.8, 2.2, -4.2], flash: 0.4, flashColor: "#fff2d8" },
    run: run((s, c) => {
      const t = c.t, z = -6.2 + c.lt * 1.35;
      s.kitchen.set(t, { fire: 0.6, door: 1, glass: "#ffe8c8", chairs: false });
      put(s.miloK, t, 6.5, z + 1.0, -0.2, { ...walk(t * 9, 0.55), armR: [0.75, 0, 0.25], armL: [-0.4, 0, -0.1] }, "grin", { br: 0 });
      put(s.sorenK, t, 7.3, z - 0.55, -0.3, { ...walk(t * 9 + 2, 0.55), armL: [-1.2, 0, -0.1], armR: [0.2, 0, 0.1] }, "smirk", { br: 0 });
      lamp(s, 0, V(7.3, 5, -8.2), "#fff0d0", 30, 12);
    }),
  });
  on("c9", 5, {
    set: "kitchen", env: "memory", cam: { p: [0.6, 4.6, 6.0], t: [0, 4.0, -7], fov: 42 }, to: { p: [0.2, 4.9, 4.6], t: [0, 4.6, -7], fov: 40 }, ease: "smooth",
    sfx: [["whisper", 0.5, 0.35]], fx: { sepia: 0.14, dof: 4, sharp: [0, 3.0, -3.6], captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t;
      s.kitchen.set(t, { fire: 0.6, glass: "#2a3a5a", glassA: 0.16, chairs: false });
      put(s.miloK, t, -1.15, -3.9, 0.45, { armL: [-0.3, 0, -0.5], armR: [-1.0, 0, 0.2], foreR: [-0.7, 0, 0] }, "laugh", { y: 0.3 + Math.abs(Math.sin(t * 6)) * 0.14 });
      put(s.sorenK, t, 1.15, -3.9, -0.45, { armR: [-0.3, 0, 0.5], armL: [-1.0, 0, -0.2], foreL: [-0.7, 0, 0] }, "laugh", { y: 0.3 + Math.abs(Math.cos(t * 5.5)) * 0.14 });
      const watch = smooth((c.lt - 0.35) / 0.9);
      s.shadowKid.c.show(0.05, -8.6, 0, 1.15 + watch * 1.0);
      s.shadowKid.c.animate(t);
      s.shadowKid.dark.uniforms.uTime.value = t;
      s.shadowKid.eyes.scale.setScalar(Math.max(0.01, smooth((c.lt - 0.9) / 0.3)));
      lamp(s, 0, V(-2.4, 5.4, 0.4), "#ffd9a8", 16, 12);
    }),
  });
  const outside = (s: S, c: Ctx, head = 0.3) => {
    const t = c.t;
    s.step.set({ window: "#ffb860", glow: 1.2 });
    s.shadowKid.c.show(0.2, -0.45, 0.12, 0.32);
    pose(s.shadowKid.c, { ...SIT, torso: [0.3, 0, 0], head: [head, 0, 0.06], armL: [-1.0, 0, 0.1], armR: [-1.0, 0, -0.1], foreL: [-0.9, 0, 0.7], foreR: [-0.9, 0, -0.7] });
    s.shadowKid.c.animate(t);
    s.shadowKid.dark.uniforms.uTime.value = t;
    lamp(s, 0, V(4.8, 4.4, -1.4), "#ffb060", 16, 10);
  };
  on("c9", 9, {
    set: "step", env: "night", cam: { p: [-2.6, 3.2, 7.0], t: [0.4, 2.0, -0.8], fov: 40 }, to: { p: [-1.8, 2.8, 5.4], t: [0.3, 1.8, -0.7], fov: 38 }, ease: "linear",
    sfx: [["wind", 0, 0.7], ["sub", 0.1, 0.4]], fx: { dof: 5, sharp: [0.2, 1.8, -0.4], sat: 0.85, vignette: 0.55 },
    run: run((s, c) => { outside(s, c, 0.45); s.shadowKid.eyes.scale.setScalar(Math.max(0.05, 1 - smooth((c.lt - c.len + 1.4) / 0.6))); s.fx.leaves.show(c.t, 0, 1, 0.7); }),
  });
  on("c10", 0, {
    set: "step", env: "night", cam: { p: [1.5, 2.6, 6.6], t: [0.25, 2.1, -0.45], fov: 28 }, to: { p: [1.2, 2.5, 5.4], t: [0.25, 2.15, -0.45], fov: 27 }, ease: "linear",
    sfx: [["heartbeat", 0.2, 0.9]], fx: { dof: 9, sharp: [0.25, 2.3, 0.0], captionY: 0.82, vignette: 0.6 },
    run: run((s, c) => {
      outside(s, c, c.lt < 0.45 ? 0.45 : 0.05);
      s.shadowKid.eyes.scale.setScalar(c.lt < 0.45 ? 0.05 : 0.85);
    }),
  });
  on("c10", 3, {
    set: "step", env: "night", cam: { p: [-1.6, 1.6, 8.0], t: [0.3, 2.6, -0.6], fov: 42 }, to: { p: [-1.2, 1.2, 8.6], t: [0.4, 5.6, -0.8], fov: 44 }, ease: "smooth",
    sfx: [["riser", 0, 0.7], ["growl", 0.7, 0.6], ["boom", Math.max(0.8, T.s("c10", 8) - T.s("c10", 3)), 0.9]], fx: { dof: 3, shake: 0.18, captionY: 0.84, vignette: 0.55 },
    run: run((s, c) => {
      const t = c.t, grow = smooth(c.lt / Math.max(1.2, c.len * 0.85));
      outside(s, c, 0);
      s.shadowKid.c.root.scale.setScalar(C.MILOKID.size! * (1 + grow * 0.5));
      s.shadowKid.c.root.visible = grow < 0.45;
      if (grow > 0.2) {
        const up = smooth((grow - 0.2) / 0.8);
        s.man.show(0.3, -0.9, 0.1);
        s.man.root.scale.setScalar(0.45 + 0.55 * up);
        s.man.face(0);
        s.man.animate(t, { power: 0.2, hand: "none", wind: 0.5 });
      }
      lamp(s, 1, V(-3, 2.5, 2.0), "#3dffa8", 10 * grow, 12);
      s.fx.fog.show(t, 0, 1, 0.12 * grow);
    }),
  });

  // ---------------- the note ----------------
  const niaAtDoor = (s: S, c: Ctx, mood: Mood, o: FaceO & { p?: Pose; z?: number } = {}) => {
    const { p = STAND, z = -6.75, ...face } = o;
    put(s.nia, c.t, 7.25, z, -0.12, p, mood, face);
  };
  const dayDoor = (s: S, c: Ctx, door: number) => {
    morningRoom(s, c, { door });
    lamp(s, 1, V(7.3, 5.0, -8.6), "#fff0d0", 20 * door, 9);
    lamp(s, 2, V(4.0, 6.2, -0.4), "#ffe8d0", 9, 13);
  };
  on("n1", 0, {
    set: "kitchen", env: "morning", cam: { p: [4.8, 4.4, 1.8], t: [7.25, 3.7, -7], fov: 40 }, to: { p: [5.2, 4.3, 1.0], t: [7.25, 3.7, -7], fov: 38 }, ease: "linear",
    sfx: [["knock", Math.max(0.05, T.s("n1", 1) - T.s("n1", 0)), 1.0]], fx: { dof: 4, sharp: [7.3, 3.4, -7], shake: 0.25, hit: Math.max(0.05, T.s("n1", 1) - T.s("n1", 0)) },
    run: run((s, c) => {
      const k = c.t - T.s("n1", 1);
      dayDoor(s, c, k > 0 && k < 0.7 ? Math.abs(Math.sin(k * 26)) * 0.012 * Math.exp(-k * 4) : 0);
    }),
  });
  on("n1", 2, {
    set: "kitchen", env: "morning", cam: { p: [5.4, 3.6, 0.6], t: [7.3, 3.0, -7], fov: 38 }, to: { p: [5.9, 3.4, -0.4], t: [7.3, 2.9, -7], fov: 36 }, ease: "out",
    sfx: [["creak", 0, 0.9]], fx: { dof: 6, sharp: [7.25, 2.4, -6.75] },
    run: run((s, c) => {
      dayDoor(s, c, smooth(c.lt / 0.6));
      niaAtDoor(s, c, "worried", { lookY: 0.3 });
    }),
  });
  on("n1", 6, {
    set: "kitchen", env: "morning", cam: { p: [7.7, 3.1, -2.6], t: [7.25, 2.5, -6.75], fov: 34 }, to: { p: [7.5, 3.0, -3.2], t: [7.25, 2.45, -6.75], fov: 32 }, ease: "linear",
    sfx: [["shimmer", 0.2, 0.4]], fx: { dof: 9, sharp: [7.25, 2.6, -6.3], captionY: 0.82 },
    run: run((s, c) => {
      dayDoor(s, c, 1);
      niaAtDoor(s, c, "sad", { lookY: -0.3, tear: 0.3 });
      s.nia.wind = 0.6; s.nia.animate(c.t);
    }),
  });
  const holdOut: Pose = { armR: [-1.25, 0, -0.12], foreR: [-0.45, 0, -0.2], head: [-0.12, 0, 0] };
  const noteInHand = (s: S, c: Ctx, k = 1) => {
    const h = s.nia.handPos("R");
    s.folded.visible = true;
    s.folded.position.set(h.x - 0.05, h.y + 0.28, h.z + 0.18);
    s.folded.rotation.set(-0.15, -0.2, 0.05);
    s.folded.scale.setScalar(0.75 * k);
  };
  on("n2", 0, {
    set: "kitchen", env: "morning", cam: { p: [5.6, 3.7, -0.8], t: [7.2, 2.7, -6.7], fov: 34 }, to: { p: [5.8, 3.6, -1.5], t: [7.2, 2.7, -6.7], fov: 33 }, ease: "linear",
    sfx: [["paper", 0.15, 0.6]], fx: { dof: 7, sharp: [7.2, 2.6, -6.4] },
    run: run((s, c) => {
      dayDoor(s, c, 1);
      const up = smooth(c.lt / 0.45);
      niaAtDoor(s, c, "worried", { p: blend(STAND, holdOut, up), open: mouth(WORDS, c.t, "N"), lookY: 0.4 });
      noteInHand(s, c);
    }),
  });
  on("n2", 6, {
    set: "kitchen", env: "morning", cam: { p: [6.9, 3.6, -3.2], t: [7.2, 2.75, -6.4], fov: 27 }, to: { p: [7.0, 3.45, -3.7], t: [7.2, 2.75, -6.4], fov: 25 }, ease: "linear",
    sfx: [["sub", 0.05, 0.5]], fx: { dof: 10, sharp: [7.2, 2.8, -5.9], captionY: 0.86 },
    run: run((s, c) => {
      dayDoor(s, c, 1);
      niaAtDoor(s, c, "worried", { p: holdOut, open: mouth(WORDS, c.t, "N") });
      noteInHand(s, c, 1.15);
    }),
  });
  /** the note writes itself on in time with his voice */
  const written = (t: number) => {
    const ends = [3, 7, 13, 19, 21, 27, 32, 35, 39, 43], line = T.line("n3");
    let n = 0;
    line.forEach((w, i) => { if (t >= w.s) n = (i ? ends[i - 1] : 0) + (ends[i] - (i ? ends[i - 1] : 0)) * clamp((t - w.s) / Math.max(0.1, w.e - w.s)); });
    return t > line[line.length - 1].e + 0.25 ? 1 : n / 46;
  };
  on("n3", 0, {
    set: "black", env: "reveal", cam: { p: [0.15, 4.2, 8.6], t: [0, 4.0, 0], fov: 38 }, to: { p: [-0.1, 4.05, 7.4], t: [0, 4.0, 0], fov: 38 }, ease: "linear",
    sfx: [["hum", 0, 0.8], ["paper", 0.0, 0.7]], fx: { dof: 4, sharp: [0, 4.0, 0], vignette: 0.75, captionY: 0.8, bloom: 0.3 },
    run: run((s, c) => {
      s.note.root.visible = true;
      s.note.root.position.set(0, 4.0, 0);
      s.note.root.rotation.set(0.02, -0.06 + c.lt * 0.012, 0.03);
      s.note.root.scale.setScalar(0.95);
      s.note.write(written(c.t));
      s.fx.motes.show(c.t, 0, 0, -3, 0.25, 0.5, "#7dffc8", 0.5);
    }),
  });
  on("n4", 0, {
    set: "kitchen", env: "morning", cam: { p: [4.4, 4.8, 1.0], t: [5.5, 3.75, -4.4], fov: 31 }, to: { p: [4.6, 4.7, 0.2], t: [5.5, 3.8, -4.4], fov: 29 }, ease: "linear",
    fx: { dof: 9, sharp: [5.5, 4.2, -4.0], captionY: 0.84 },
    run: run((s, c) => {
      dayDoor(s, c, 1);
      put(s.milo, c.t, 5.55, -4.4, -0.15, { head: [0.1, 0, 0], armL: [-0.75, 0, 0.1], armR: [-0.75, 0, -0.1], foreL: [-1.0, 0, 0.45], foreR: [-1.0, 0, -0.45] }, "angry", { open: miloTalk(c.t), lookY: 0.05 });
      const h = s.milo.handPos("L").add(s.milo.handPos("R")).multiplyScalar(0.5);
      s.folded.visible = true; s.folded.position.set(h.x, h.y + 0.1, h.z + 0.32); s.folded.rotation.set(-0.5, -0.1, 0); s.folded.scale.setScalar(0.8);
      portrait(c, s.milo, 0.3, 8.8, { drop: 0.85, rise: 0.25 });
    }),
  });
  const den = (s: S, c: Ctx, ajar: number) => {
    s.den.set(ajar);
    put(s.soren, c.t, -2.45, -1.2, PI / 2, { ...CHAIR, torso: [0.24, 0, 0], head: [0.26, 0, 0], armR: [-0.8, 0, -0.12], foreR: [-0.75 + Math.sin(c.t * 11) * 0.05, Math.sin(c.t * 7) * 0.1, -0.25], armL: [-0.55, 0, 0.1], foreL: [-0.9, 0, 0.5] }, "cold", { lookY: -0.7, br: 0.6 });
    s.candle.visible = true; s.candle.position.set(0.35, TABLE, -1.75); s.candleFlame.update(c.t, 0.7);
    s.sheet.visible = true; s.sheet.position.set(-0.85, TABLE + 0.02, -0.85); s.sheet.rotation.set(-PI / 2, 0, 0.12);
    const h = s.soren.handPos("R");
    s.quill.visible = true; s.quill.position.set(h.x + 0.1, h.y - 0.2, h.z); s.quill.rotation.set(0.1, 0, -0.5);
    lamp(s, 0, V(0.3, 3.7, -1.3), "#ffa850", 8 + Math.sin(c.t * 13) * 0.4, 11);
    lamp(s, 1, V(2.6, 6.2, -3.2), "#7f9cff", 9, 10);
  };
  on("n5", 0, {
    set: "den", env: "night", cam: { p: [2.6, 4.9, 4.0], t: [-1.3, 3.0, -1.2], fov: 34 }, to: { p: [1.9, 4.6, 3.4], t: [-1.4, 3.1, -1.2], fov: 33 }, ease: "linear",
    sfx: [["paper", 0.1, 0.5], ["wind", 0, 0.25]], fx: { dof: 6, sharp: [-1.6, 3.2, -1.1], sepia: 0.12, vignette: 0.55, flash: 0.3, flashColor: "#ffd8a0" },
    run: run((s, c) => den(s, c, 0.55)),
  });
  on("n5", 4, {
    set: "den", env: "night", cam: { p: [-2.6, 3.4, 5.2], t: [-5.4, 2.4, -0.1], fov: 34 }, to: { p: [-2.9, 3.3, 4.6], t: [-5.5, 2.4, -0.1], fov: 32 }, ease: "linear",
    sfx: [["creak", 0.1, 0.35]], fx: { dof: 9, sharp: [-5.5, 2.6, 0.0], sepia: 0.12, vignette: 0.6, captionY: 0.82 },
    run: run((s, c) => {
      den(s, c, 0.62);
      put(s.nia, c.t, -4.85, 0.15, 0.55, { torso: [0.05, 0, -0.14], head: [0, 0, -0.12], armL: [-0.5, 0, -0.3] }, "awe", { lookX: 0.6, br: 0.5 });
      lamp(s, 2, V(-3.4, 3.6, 2.0), "#ffb870", 8, 8);
    }),
  });
  const meeting = (s: S, c: Ctx) => {
    const t = c.t;
    put(s.soren, t, -1.35, 0.7, 2.2, { head: [-0.28, 0, 0] }, "determined", { lookY: 0.5 });
    s.man.show(1.55, -1.5, -0.82);
    manArms(s, { armR: [-0.55, 0, 0.4], foreR: [-0.75, 0, 0], armL: [-0.2, 0, -0.2] });
    s.man.head.rotation.set(0.28, 0, 0.06);
    s.man.face(0);
    s.man.animate(t, { power: 1.0, wind: 0.35 });
    lamp(s, 0, s.man.lamp().add(V(-0.4, 0.3, 0.6)), "#4dffb0", 30, 12);
    s.fx.leaves.show(t, 0, -2, 0.6);
  };
  on("n6", 0, {
    set: "yard", env: "golden", cam: { p: [-6.4, 2.6, 10.6], t: [0.2, 3.9, -0.6], fov: 40 }, to: { p: [-5.4, 2.4, 9.6], t: [0.3, 4.0, -0.6], fov: 40 }, ease: "linear",
    sfx: [["wind", 0, 0.5], ["hum", 0.3, 0.6]], fx: { dof: 4, sharp: [0, 3.6, -0.4], sepia: 0.1, flash: 0.3, flashColor: "#ffd8a0" },
    run: run((s, c) => meeting(s, c)),
  });
  on("n6", 6, {
    set: "yard", env: "golden", cam: { p: [-1.0, 1.5, 8.4], t: [0.4, 4.9, -1.3], fov: 40 }, to: { p: [-0.7, 1.3, 7.4], t: [0.55, 5.3, -1.4], fov: 40 }, ease: "linear",
    sfx: [["sub", 0.1, 0.6]], fx: { dof: 5, sharp: [1.3, 6.0, -1.2], sepia: 0.1, captionY: 0.82 },
    run: run((s, c) => meeting(s, c)),
  });
  on("n7", 0, {
    set: "town", env: "blood", cam: { p: [-2.1, 4.9, 6.4], t: [0.15, 4.55, 0], fov: 30 }, to: { p: [-1.7, 4.85, 5.6], t: [0.15, 4.6, 0], fov: 30 }, ease: "linear",
    sfx: [["sub", 0.0, 0.6], ["growl", 0.6, 0.45], ["whoosh", 0, 0.4]], fx: { dof: 8, sharp: [0.1, 4.6, 0.7], contrast: 1.1, captionY: 0.82, flash: 0.4, flashColor: "#ff6a50", tag: "THE NIGHT BEFORE" },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "off" });
      put(s.soren, t, 0, 0, -0.3, { head: [0.2, 0, 0.04] }, "cold", { coal: 1, lookY: -0.2 });
      s.soren.wind = 0.8; s.soren.animate(t);
      darkWolf(s, t, 1.8, -5.0, -0.25, 1.3);
      s.fx.aura.colors("#0c0004", "#a8140c"); s.fx.aura.show(t, V(0, 0.3, 0), c.camera, 5.4, 7.6, 0.85, 1.1);
      s.fx.embers.show(t, 0, 2, -1, 1.5, 0.6, "#ff5a2a", 0.85);
      lamp(s, 0, V(-2, 6, 3), "#ffb8a0", 12, 10);
    }),
  });
  const miloStands = (s: S, c: Ctx, mood: Mood, o: FaceO = {}) => {
    put(s.milo, c.t, 5.55, -4.4, -0.25, { head: [0.02, 0, 0], armL: [0.05, 0, -0.14], armR: [0.05, 0, 0.14] }, mood, { br: 1.3, ...o });
    s.milo.hands("fist");
  };
  on("n7", 8, {
    set: "kitchen", env: "morning", cam: { p: [4.2, 3.2, -0.2], t: [5.55, 4.25, -4.4], fov: 33 }, to: { p: [4.5, 3.2, -0.9], t: [5.55, 4.35, -4.4], fov: 31 }, ease: "linear",
    sfx: [["swell", 0, 0.6]], fx: { dof: 9, sharp: [5.55, 4.5, -3.7], captionY: 0.84 },
    run: run((s, c) => { dayDoor(s, c, 1); miloStands(s, c, "determined", { lookY: 0.1 }); portrait(c, s.milo, 0.4, 7.8, { rise: -0.9, drop: 0 }); }),
  });
  on("n8", 0, {
    set: "kitchen", env: "morning", cam: { p: [7.9, 5.2, -0.2], t: [4.1, 4.3, -4.3], fov: 33 }, to: { p: [7.5, 5.1, -0.8], t: [4.0, 4.35, -4.35], fov: 31 }, ease: "linear",
    fx: { dof: 8, sharp: [3.9, 4.5, -4.2], captionY: 0.82 },
    run: run((s, c) => {
      dayDoor(s, c, 0.85);
      put(s.wren, c.t, 3.65, -4.35, PI / 2 - 0.25, { head: [-0.06, 0, 0], armL: [-0.3, 0, -0.1], armR: [-0.1, 0, 0.1] }, "waver", { open: wrenTalk(c.t), tear: 0.5, lookX: 0.2, br: 1.2 });
      put(s.milo, c.t, 6.7, -5.0, -PI / 2 - 0.1, { head: [0.04, 0, 0] }, "determined");
      portrait(c, s.wren, -0.5, 8.0, { push: 0.1 });
    }),
  });
  on("n8", 4, {
    set: "kitchen", env: "storm", cam: { p: [6.6, 4.6, 2.8], t: [7.3, 3.9, -8], fov: 36 }, to: { p: [6.8, 4.5, 2.2], t: [7.3, 3.9, -8], fov: 35 }, ease: "linear",
    sfx: [["thunder", 0.02, 0.7], ["whoosh", 0, 0.5]], fx: { sat: 0.35, sepia: 0.3, dof: 3, sharp: [7.3, 3.4, -7], flash: 0.7, flashColor: "#e8f0ff", vignette: 0.66 },
    run: run((s, c) => {
      const t = c.t, z = -7.2 - c.lt * 1.3;
      stormRoom(s, c, { door: 1, lampOn: false });
      put(s.father, t, 7.35, z, PI, { ...walk(t * 6, 0.45), armR: [-0.55, 0, 0.3], foreR: [-0.5, 0, 0] }, "calm", { br: 0 });
      s.father.wind = 1.1; s.father.animate(t);
      const h = s.father.handPos("R");
      s.familyLamp.root.visible = true; s.familyLamp.root.scale.setScalar(0.72);
      s.familyLamp.root.position.set(h.x + 0.35, h.y - 0.9, h.z);
      s.familyLamp.update(t, 1);
      lamp(s, 0, h.clone().add(V(-0.2, -0.3, 0.3)), "#ffb060", 16, 13);
      lamp(s, 2, V(6.0, 5.6, -2.6), "#ffb070", 22, 12);
    }),
  });
  on("n9", 0, {
    set: "kitchen", env: "morning", cam: { p: [4.8, 2.6, -0.4], t: [5.6, 4.35, -4.4], fov: 34 }, to: { p: [5.1, 2.7, -1.4], t: [5.6, 4.5, -4.4], fov: 31 }, ease: "out",
    sfx: [["boom", 0.02, 0.8], ["swell", 0.1, 0.9]], fx: { dof: 9, sharp: [5.55, 4.5, -3.7], captionY: 0.86, bloom: 0.75, shake: 0.22, hit: 0.02 },
    run: run((s, c) => {
      dayDoor(s, c, 1);
      miloStands(s, c, "determined", { open: miloTalk(c.t) });
      s.milo.wind = 0.55; s.milo.animate(c.t);
      lamp(s, 3, V(7.6, 5.6, -5.4), "#ffd9a0", 7, 8);
      portrait(c, s.milo, -0.12, 7.6, { rise: -1.3, drop: -0.1, push: 0.15 });
    }),
  });

  // ---------------- which one ----------------
  const atHandle = (s: S, c: Ctx, turn: number, mood: Mood, o: FaceO = {}, glance = 0) => {
    put(s.milo, c.t, 7.55, -5.7, PI - turn * (PI - 0.35), { armL: [-1.0 * (1 - turn), 0, 0.12 * (1 - turn) - 0.07], foreL: [-0.45 * (1 - turn), 0, 0], head: [0.1 * glance, glance, 0] }, mood, { br: 1.2, ...o });
  };
  on("q1", 0, {
    set: "kitchen", env: "morning", cam: { p: [1.7, 5.2, -1.3], t: [7.5, 4.5, -5.7], fov: 31 }, to: { p: [2.4, 5.1, -1.8], t: [7.5, 4.6, -5.7], fov: 29 }, ease: "linear",
    sfx: [["heartbeat", Math.max(0.3, T.s("q1", 4) - T.s("q1", 0)), 0.9]], fx: { dof: 6, sharp: [7.6, 3.8, -5.7], captionY: 0.82 },
    run: run((s, c) => {
      const k = smooth((c.t - T.s("q1", 4) + 0.25) / 0.8);
      morningRoom(s, c, { chairs: false });
      atHandle(s, c, 0, k > 0.5 ? "worried" : "determined", {}, 0.6 + 0.9 * k);
    }),
  });
  on("q2", 0, {
    set: "kitchen", env: "morning", cam: { p: [5.0, 4.7, 1.8], t: [7.5, 3.85, -5.7], fov: 31 }, to: { p: [5.3, 4.6, 1.0], t: [7.52, 3.95, -5.7], fov: 30 }, ease: "linear",
    sfx: [["swish", 0, 0.35]], fx: { dof: 9, sharp: [7.5, 4.5, -5.2], captionY: 0.84 },
    run: run((s, c) => { morningRoom(s, c); atHandle(s, c, smooth(c.lt / 0.5), "worried", { open: miloTalk(c.t) }); }),
  });
  on("q2", 2, {
    set: "kitchen", env: "storm", cam: OVER(11.6, 0.35, 34), to: OVER(10.8, 0.35, 33), ease: "linear",
    sfx: [["whoosh", 0, 0.5], ["sting", 0.05, 0.35]], fx: { sat: 0.4, sepia: 0.25, flash: 0.75, flashColor: "#ffffff", dof: 4, sharp: [0, TABLE + 0.5, -2.0], vignette: 0.66, captionY: 0.91 },
    run: run((s, c) => { stormRoom(s, c); twins(s, c.t, 1.3, { a: { mood: "asleep", kick: 0.3 }, b: { mood: "asleep", kick: 0.3 } }); }),
  });
  on("q2", 6, {
    set: "kitchen", env: "morning", cam: { p: [6.2, 4.6, -1.6], t: [7.55, 4.25, -5.7], fov: 27 }, to: { p: [6.4, 4.55, -2.2], t: [7.55, 4.3, -5.7], fov: 26 }, ease: "linear",
    sfx: [["sub", 0.0, 0.4]], fx: { dof: 10, sharp: [7.5, 4.5, -5.2], captionY: 0.84 },
    run: run((s, c) => { morningRoom(s, c); atHandle(s, c, 1, "waver", { open: miloTalk(c.t), tear: 0.25 }); portrait(c, s.milo, -0.3, 8.0, { push: 0.12 }); }),
  });
  /** her, across the room, looking back at him */
  const wrenFacing = (s: S, c: Ctx, mood: Mood, o: FaceO = {}) => put(s.wren, c.t, 2.9, -4.2, 1.95 - 0.75, { head: [0.04, 0.1, 0], armL: [-0.15, 0, -0.08], armR: [-0.15, 0, 0.08] }, mood, { br: 1.3, ...o });
  on("q3", 0, {
    set: "kitchen", env: "morning", cam: { p: [6.6, 4.9, -2.3], t: [2.9, 4.45, -4.2], fov: 29 }, to: { p: [5.0, 4.75, -3.1], t: [2.9, 4.55, -4.2], fov: 26 }, ease: "linear",
    sfx: [["heartbeat", 0.3, 0.7], ["heartbeat", 1.5, 0.8]], fx: { dof: 10, sharp: [3.5, 4.6, -3.9], captionY: 0.84, vignette: 0.55 },
    run: run((s, c) => { morningRoom(s, c); wrenFacing(s, c, "waver", { lookX: 0.15, tear: smooth(c.lt / Math.max(0.5, c.len)) * 0.7 }); portrait(c, s.wren, -0.5, 8.0, { push: 0.16 }); }),
  });
  on("q4", 0, {
    set: "kitchen", env: "storm", cam: { p: [1.5, 6.6, 2.0], t: [-0.3, 2.9, -2.5], fov: 32 }, to: { p: [1.2, 6.4, 1.6], t: [-0.4, 3.2, -2.8], fov: 31 }, ease: "linear",
    sfx: [["shimmer", 0.0, 0.5]], fx: { sepia: 0.18, sat: 0.8, flash: 0.5, flashColor: "#fff6e0", dof: 7, sharp: [-0.6, 3.1, -2.6], vignette: 0.62, captionY: 0.86 },
    run: run((s, c) => {
      const t = c.t, up = smooth((c.t - T.s("q4", 1) - 0.1) / 1.2);
      stormRoom(s, c);
      s.cover.visible = true; s.cover.position.set(0, TABLE, -2.0);
      put(s.young, t, -0.75, -3.95, 0.12, blend({ torso: [0.4, 0, 0], head: [0.3, 0, 0], armL: [-0.85, 0, -0.1], armR: [-0.85, 0, 0.1], foreL: [-0.35, 0, 0.3], foreR: [-0.35, 0, -0.3] }, CRADLE, up), "sad", { lookY: -0.7, br: 0 });
      cradled(s, s.babyA, s.young, t, { mood: "wail", open: 0.55 + 0.35 * Math.abs(Math.sin(t * 9)), kick: 0.8 });
      // the other one, still on the blanket, is crying too
      s.babyB.root.visible = true; s.babyB.root.position.set(1.45, TABLE + 0.02, -1.55); s.babyB.root.rotation.y = 0.25;
      s.babyB.set(t + 0.7, { mood: "wail", open: 0.55 + 0.35 * Math.abs(Math.cos(t * 8)), kick: 0.9 });
    }),
  });
  const behind = (s: S, c: Ctx, green: number, reveal: number, open = 0) => {
    const t = c.t;
    s.kitchen.set(t, { fire: 0.3, glass: green > 0 ? "#35c98a" : "#d8ecff", glassA: 0.07 + green * 0.08, trees: green < 0.5 });
    s.frameGlow.visible = green > 0.01; s.frameGlow.position.set(0.1, 5.6, -8.2); s.frameGlow.scale.setScalar(9);
    (s.frameGlow.material as THREE.SpriteMaterial).opacity = 0.34 * green;
    if (green > 0.01) {
      s.man.show(0.55, -8.9, -0.02);
      manArms(s, { armR: [-1.45, 0, 0.5], foreR: [-1.55, 0, -0.1] });
      s.man.head.rotation.set(0.04, 0, 0.09);
      s.man.face(reveal, open > 0.45 ? "open" : "smile", open);
      s.man.animate(t, { power: 0.6 + 0.4 * green, wind: 0.25 });
      lamp(s, 0, V(1.6, 5.8, -7.8), "#4dffb0", 16 * green, 12);
      s.fx.fog.show(t, 0, -9.5, 0.09 * green);
    }
  };
  const wrenByWindow = (s: S, c: Ctx, mood: Mood, o: FaceO = {}) => put(s.wren, c.t, -1.05, -3.7, 0.55, { head: [0.04, -0.1, 0], armL: [-0.15, 0, -0.08], armR: [-0.15, 0, 0.08] }, mood, { br: 1.2, ...o });
  on("q5", 0, {
    set: "kitchen", env: "morning", cam: { p: [1.4, 5.2, 4.4], t: [-0.2, 4.9, -5], fov: 36 }, to: { p: [1.1, 5.2, 3.4], t: [-0.1, 5.1, -6], fov: 34 }, ease: "linear",
    sfx: [["powerdown", Math.max(0.1, T.s("q5", 4) - T.s("q5", 0) - 0.1), 0.6]], fx: { dof: 4, sharp: [-0.9, 4.4, -3.4], captionY: 0.84 },
    run: run((s, c) => {
      const g = smooth((c.t - T.s("q5", 4) + 0.1) / 0.35);
      behind(s, c, g, 0);
      s.atmos.hemi.intensity *= 1 - 0.6 * g; s.atmos.sun.intensity *= 1 - 0.75 * g;
      wrenByWindow(s, c, g > 0.5 ? "fear" : "sad", { lookX: -0.2, tear: 0.6 });
    }),
  });
  on("q6", 0, {
    set: "kitchen", env: "reveal", cam: { p: [0.75, 5.8, 0.0], t: [0.5, 6.55, -8.9], fov: 32 }, to: { p: [0.6, 6.3, -4.6], t: [0.52, 6.7, -8.9], fov: 31 }, ease: "smooth",
    sfx: [["sting", 0.02, 0.8], ["whisper", 0.05, 0.8], ["hum", 0, 0.8]], fx: { dof: 6, sharp: [0.52, 6.7, -8.2], captionY: 0.86, bloom: 1.0 },
    run: run((s, c) => behind(s, c, 1, smooth(c.lt / Math.max(0.6, (T.e("q6") - T.s("q6", 0)) * 0.6)), mouth(WORDS, c.t, "L"))),
  });
  list.push({
    at: T.e("q6") + 0.55, set: "black", env: "black", cam: { p: [0, 4, 10], t: [0, 4, 0], fov: 40 },
    sfx: [["boom", 0.0, 1.0], ["sub", 0.0, 1.0], ["shimmer", 0.35, 0.6]], fx: { black: true, hideCaptions: true, card: "SHADOWLESS\nPART 3\nwhich one did she keep?" },
  });
  return list;
}

/** Lying on the back, flat (poses.LIE without the loose limbs). */
const LIEFLAT: Pose = { rx: -PI / 2, lift: 0.56, armL: [0, 0, -0.2], armR: [0, 0, 0.2], legL: [0, 0, -0.05], legR: [0, 0, 0.05], head: [0.06, 0.3, 0.08] };

const video: VideoDef = {
  id: "ep2",
  data: data as Data,
  build: (root) => makeStage(root) as unknown as StageBase,
  shots: shots as unknown as VideoDef["shots"],
};
export default video;
