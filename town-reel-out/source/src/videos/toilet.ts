// BUILD A TOILET THAT DOESN'T SMELL: one fix, one new problem, one more fix, until it is an S-bend.
import * as THREE from "three";
import data from "../data/toilet.json";
import { Shot, StageBase, Stickers, VideoDef, Times, Ctx, Cam, Hud } from "../engine/director";
import { group, V3, clamp, smooth, lerp, backOut, pulse, ball, cyl, cone, canvasTex } from "../engine/kit";
import { toy, block } from "../engine/look";
import { Person, SKIN } from "../engine/rig2";
import { Puff, Twinkle, Snow } from "../engine/fx2";
import { Confetti } from "../engine/fx";
import * as A from "../engine/poses2";
import {
  SOIL_Z, PIPE_Z, CutPipe, Stink, Flies, Stinker, soil, Pit, sewer, house, neighbourHouse,
  privy, bowl, cistern, modernToilet, shovel, magicDoor, drink, workshop, backyard,
} from "../engine/plumbing";

type P2 = [number, number];
type SetName = "world" | "yard" | "show" | "study";

// ---------------------------------------------------------------- the pipe's shapes
const N = 15;
const STRAIGHT: P2[] = Array.from({ length: N }, (_, i) => [0, lerp(-0.2, -9.8, i / (N - 1))]);
const BENT: P2[] = [[0, -0.2], [0, -1.4], [0, -2.9], [0.1, -4.0], [0.7, -4.75], [1.6, -4.85], [2.3, -4.3], [2.55, -3.1], [2.65, -2.3], [3.15, -1.45], [4.1, -1.45], [4.65, -2.3], [4.8, -4.5], [4.8, -7.0], [4.8, -9.8]];
const DOWN: P2[] = [...BENT.slice(0, 6), [2.2, -5.0], [2.7, -5.45], [3.0, -5.9], [3.2, -6.45], [3.3, -7.1], [3.35, -7.7], [3.35, -8.4], [3.35, -9.1], [3.35, -9.8]];
const UP: P2[] = [...BENT.slice(0, 11), [5.1, -1.45], [6.2, -1.45], [7.3, -1.45], [8.4, -1.45]];
const mixPts = (a: P2[], b: P2[], k: number): P2[] => a.map((p, i) => [lerp(p[0], b[i][0], k), lerp(p[1], b[i][1], k)]);
const spring = (t: number) => { t = clamp(t); const s = 1.25, u = t - 1; return u * u * ((s + 1) * u + s) + 1; };
/** Straight, then down, then up, then down again. */
const bent = (a: number, b = 0, c = 0) => mixPts(mixPts(mixPts(STRAIGHT, DOWN, spring(a)), UP, spring(b)), BENT, spring(c));
const FULL = -3.5; // how high the water stands in the dip
const DRY = -5.6;
const VENT_X = 3.62;
const VENT: P2[] = [[VENT_X, -0.95], [VENT_X, 3], [VENT_X, 7], [VENT_X, 11.5], [VENT_X, 15.6]];

function build(root: THREE.Group) {
  const sets = {} as Record<SetName, THREE.Group>;
  for (const k of ["world", "yard", "show", "study"] as SetName[]) sets[k] = group(root);
  const world = sets.world;

  soil(world);
  house(world);
  block(world, 140, 0.5, 58, "#57a536", 0, -0.62, -33);
  const sew = sewer(world);
  const pit = new Pit(); world.add(pit.root);

  const seat = privy(world);
  const pot = bowl(world);
  const tank = cistern(world);
  const feed = new CutPipe(0.2, -0.95, 60, "#e9eef6", "#2b3356", 0.13); world.add(feed.root);
  const drain = new CutPipe(); world.add(drain.root);
  const vent = new CutPipe(0.42, PIPE_Z + 0.02, 110, "#f4ead8", "#2b3356", 0.18); world.add(vent.root);
  // the opening where the vent joins the top of the bend
  const joint = group(world, VENT_X, -0.77, PIPE_Z + 0.08);
  block(joint, 0.82, 0.34, 0.1, toy("#2b3356", { rim: false }), 0, 0, 0, 0.02, false);
  const cap = group(world, VENT_X, 15.75, PIPE_Z);
  block(cap, 1.55, 0.24, 1.3, "#3a3f55", 0, 0.42, 0, 0.1);
  for (const x of [-0.48, 0.48]) block(cap, 0.12, 0.42, 0.12, "#3a3f55", x, 0.15, 0, 0.03);

  // next door, for the whole-city view
  const city = group(world);
  neighbourHouse(city, -11.6, "#b9e3c6", "#3f8f7a");
  neighbourHouse(city, 11.6, "#f7c7d2", "#8a5ac2");
  for (let i = 0; i < 12; i++) {
    const x = -46 + i * 8.4, h = 4 + ((i * 7) % 5), z = -26 - (i % 3) * 6;
    block(city, 5.6, h, 3, toy(["#f2c48d", "#a9c8ee", "#d9b0d8", "#b7d99b"][i % 4]), x, h / 2 - 0.3, z, 0.2);
    cone(city, 4.4, 2.6, toy(["#c9483c", "#46618f", "#8a5ac2"][i % 3]), x, h + 0.9, z, 4).rotation.y = Math.PI / 4;
  }
  const pipeW = new CutPipe(0.42, PIPE_Z, 80, "#f4ead8", "#2b3356", 0.18), pipeE = new CutPipe(0.42, PIPE_Z, 80, "#f4ead8", "#2b3356", 0.18);
  city.add(pipeW.root, pipeE.root);
  const WEST = -10, EAST = 13.2;

  // people
  const folk = group(root);
  const you = new Person({ skin: SKIN[1], hair: "#3b2416", hairStyle: "curly", outfit: "hoodie", top: "#ffc928", pants: "#33508f", shoes: "#f4f2ee", sole: "#c8ccd6", size: 0.8, head: 1.14 }, folk, 5);
  const bro = new Person({ skin: SKIN[1], hair: "#3b2416", hairStyle: "swoop", outfit: "sweater", top: "#e5484d", inner: "#ffffff", accent: "#b8343a", pants: "#4a4f66", size: 0.6, head: 1.2 }, folk, 6);
  const sandy = new Person({ skin: SKIN[0], hair: "#efece4", hairStyle: "waves", outfit: "coat", top: "#2b5a6e", accent: "#d9b45a", inner: "#f4efe6", pants: "#3a2c24", shoes: "#1d1714", brow: "#b8b0a2", size: 0.92, head: 1.08 }, folk, 7);
  const n1 = new Person({ skin: SKIN[3], hair: "#2a1a12", hairStyle: "bun", outfit: "cardigan", top: "#8a55b8", inner: "#f4efe6", pants: "#3c4058", size: 0.7 }, folk, 8);
  const n2 = new Person({ skin: SKIN[4], hair: "#c9702a", hat: "beanie", hatColor: "#2f9e62", outfit: "puffer", top: "#e07a2a", pants: "#34405e", size: 0.7 }, folk, 9);
  // the watchmaker's tied-back wig and pocket watch
  ball(sandy.head, 0.3, toy("#efece4"), 0, 0.55, -0.92, 12);
  ball(sandy.head, 0.22, toy("#efece4"), 0, 0.2, -1.0, 12);
  block(sandy.head, 0.62, 0.2, 0.2, "#1d1714", 0, 0.66, -0.86, 0.06);
  const watch = group(sandy.handR, 0, -0.2, 0.2);
  for (let i = 0; i < 5; i++) ball(watch, 0.05, toy("#d8b04a"), 0, -i * 0.11, 0, 8);
  const face = cyl(watch, 0.36, 0.36, 0.14, "#d8b04a", 0, -0.86, 0, 24); face.rotation.x = Math.PI / 2;
  const dial = cyl(watch, 0.28, 0.28, 0.16, "#fbf3df", 0, -0.86, 0.005, 24); dial.rotation.x = Math.PI / 2;
  block(watch, 0.04, 0.2, 0.02, "#24161a", 0, -0.79, 0.1, 0.01, false);
  block(watch, 0.15, 0.04, 0.02, "#24161a", 0.06, -0.86, 0.1, 0.01, false);

  const spade = shovel(you.handR);
  spade.position.set(-0.15, -0.1, 0.35);
  you.extra.spade = spade;

  // loose things
  const fx = group(root);
  const stinkA = new Stink(12, 1), stinkB = new Stink(12, 2), stinkC = new Stink(10, 3), boom = new Stink(14, 4), boom2 = new Stink(14, 5);
  for (const s of [stinkA, stinkB, stinkC, boom, boom2]) fx.add(s.root);
  const flies = new Flies(6); fx.add(flies.root);
  const blob = new Stinker(1); fx.add(blob.root);
  const gas = Array.from({ length: 72 }, (_, i) => {
    const g = group(fx);
    const m = toy("#a8d438", { emissive: "#456000", ei: 0.55 });
    ball(g, 0.25, m, 0, 0, 0, 12, false);
    ball(g, 0.15, m, 0.2, 0.13, 0, 10, false);
    ball(g, 0.13, m, -0.19, -0.08, 0.02, 10, false);
    g.userData.spin = i;
    return g;
  });
  const air = Array.from({ length: 9 }, () => {
    const g = group(fx);
    const m = toy("#ffffff", { emissive: "#8fd8ff", ei: 0.7, rim: false });
    block(g, 0.14, 0.45, 0.1, m, 0, 0.2, 0, 0.04, false);
    cone(g, 0.24, 0.34, m, 0, -0.14, 0, 4, false).rotation.z = Math.PI;
    return g;
  });
  const drops = Array.from({ length: 26 }, () => ball(fx, 0.12, toy("#4fc0ff", { emissive: "#0a5a99", ei: 0.5, rim: false }), 0, 0, 0, 8, false));
  const dust = new Puff("#d8cdbb", 60), dirt = new Puff("#7a4a2c", 60), white = new Puff("#ffffff", 54), green = new Puff("#9fca2c", 50);
  for (const p of [dust, dirt, white, green]) fx.add(p.root);
  const twinkle = new Twinkle(); fx.add(twinkle.root);
  const confetti = new Confetti(260); fx.add(confetti.root);
  const door = magicDoor(fx);
  const glass = drink(fx);
  const mound = group(world, 3.4, 0, 0.5);
  cone(mound, 1.0, 1.1, "#7a4a2c", 0, 0.55, 0, 12);
  cone(mound, 0.6, 0.6, "#8a5a34", 0.7, 0.3, 0.3, 10);

  // the wish: a dashed outline of the toilet, and a struck-through cloud
  const plane = (w: number, h: number, tex: THREE.Texture) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.renderOrder = 6;
    fx.add(m);
    return m;
  };
  const ghost = plane(3.6, 4.2, canvasTex(360, 420, (g) => {
    g.strokeStyle = "#ffd23f"; g.lineWidth = 13; g.lineCap = "round"; g.lineJoin = "round"; g.setLineDash([26, 24]);
    g.beginPath(); g.roundRect(92, 24, 176, 130, 22); g.stroke();
    g.beginPath(); g.moveTo(40, 176); g.lineTo(320, 176); g.quadraticCurveTo(312, 296, 232, 322); g.lineTo(252, 396); g.lineTo(108, 396); g.lineTo(128, 322); g.quadraticCurveTo(48, 296, 40, 176); g.stroke();
  }));
  const nope = plane(2.6, 2.6, canvasTex(320, 320, (g) => {
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(160, 160, 150, 0, 7); g.fill();
    g.fillStyle = "#9fca2c";
    for (const [x, y, r] of [[160, 186, 56], [112, 190, 40], [210, 192, 42], [132, 146, 38], [190, 144, 40]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.strokeStyle = "#5d7f17"; g.lineWidth = 11; g.lineCap = "round";
    for (const x of [126, 162, 198]) { g.beginPath(); g.moveTo(x, 116); g.bezierCurveTo(x - 18, 96, x + 18, 82, x, 58); g.stroke(); }
    g.strokeStyle = "#ff3b30"; g.lineWidth = 30;
    g.beginPath(); g.arc(160, 160, 134, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(66, 66); g.lineTo(254, 254); g.stroke();
  }));
  const arrow = group(fx);
  block(arrow, 0.36, 1.1, 0.2, toy("#ff4d43", { emissive: "#7a0f0a", ei: 0.6 }), 0, 0.55, 0, 0.08, false);
  cone(arrow, 0.52, 0.66, toy("#ff4d43", { emissive: "#7a0f0a", ei: 0.6 }), 0, -0.3, 0, 16, false).rotation.z = Math.PI;

  const bird = group(fx);
  const feather = toy("#4f9be8");
  ball(bird, 0.55, feather, 0, 0, 0, 18).scale.set(1.25, 1, 1);
  ball(bird, 0.4, feather, -0.6, 0.3, 0, 16);
  cone(bird, 0.16, 0.42, "#ff9d2e", -1.06, 0.28, 0, 10).rotation.z = Math.PI / 2;
  ball(bird, 0.1, "#ffffff", -0.74, 0.44, 0.34, 10);
  ball(bird, 0.05, "#17141c", -0.77, 0.45, 0.43, 8);
  const wing = group(bird, 0.1, 0.15, 0.45);
  block(wing, 0.75, 0.14, 0.7, "#2f6fc0", 0.05, 0, 0.3, 0.06);

  const show = modernToilet(sets.show);
  {
    const sky = canvasTex(64, 512, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 512);
      gr.addColorStop(0, "#2f4a8f"); gr.addColorStop(1, "#7fd3d6");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ map: sky }));
    back.position.set(0, 8, -9);
    sets.show.add(back);
    cyl(sets.show, 5.2, 5.4, 0.6, "#f4efe4", 0, -0.32, 0, 48);
    cyl(sets.show, 7.4, 7.6, 0.5, "#d9785a", 0, -0.8, 0, 48);
  }
  const shop = workshop(sets.study);
  const yard = backyard(sets.yard);
  const snow = new Snow(700, [26, 20, 16]); sets.yard.add(snow.root);
  // the same you, woken at two in the morning
  const sleepy = new Person({ skin: SKIN[1], hair: "#3b2416", hairStyle: "curly", hat: "beanie", hatColor: "#e5564d", pom: "#ffffff", outfit: "sweater", top: "#6f8fd6", inner: "#ffffff", accent: "#4a68b0", pants: "#6f8fd6", shoes: "#e5564d", sole: "#8a2f2a", size: 0.8, head: 1.14 }, folk, 5);

  const stickers = new Stickers();
  return {
    sets, cast: [you, bro, sandy, n1, n2, sleepy], stickers,
    yard, snow, sleepy,
    you, bro, sandy, n1, n2, sew, pit, seat, pot, tank, feed, drain, vent, joint, cap, city, pipeW, pipeE, WEST, EAST,
    stinkA, stinkB, stinkC, boom, boom2, flies, blob, gas, air, drops, dust, dirt, white, green, twinkle, confetti, door, glass, mound, ghost, nope, arrow, bird, wing, show, shop,
    used: { gas: 0 },
    clear() {
      for (const p of [drain, vent, feed, pipeW, pipeE]) p.clear();
      pit.show(0, 0);
      sew.show(0, false);
      seat.root.visible = false; seat.lid(0); seat.lidOn(true); seat.root.position.set(0, 0, 0.2); seat.root.scale.set(1, 1, 1);
      pot.root.visible = false; pot.lid(1); pot.water(0); pot.root.scale.set(1, 1, 1);
      tank.root.visible = false; tank.fill(1); tank.pull(0); tank.root.position.set(0, 6.35, -1.7);
      for (const o of [joint, cap, city, mound, ghost, nope, arrow, bird, door, glass.root, blob.root, flies.root, confetti.root, twinkle.root, dust.root, dirt.root, white.root, green.root, ...gas, ...air, ...drops]) o.visible = false;
      for (const s of [stinkA, stinkB, stinkC, boom, boom2]) s.hide();
      for (const o of [door, mound, arrow, bird, ...gas]) { o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0); }
      glass.root.scale.set(1, 1, 1);
      show.glow(0);
      shop.unroll(0);
      yard.night(false); yard.door(0); yard.shed.position.y = 0; snow.root.visible = false;
      this.used.gas = 0;
    },
  };
}
type S = ReturnType<typeof build> & StageBase;

// ---------------------------------------------------------------- small helpers
const on = (t: V3, d: number, yaw = 0.09, pitch = 0.07, fov?: number): Cam => ({ p: [t[0] + d * Math.sin(yaw), t[1] + d * pitch, t[2] + d * Math.cos(yaw)], t, fov });
const k01 = (t: number, a: number, b: number) => clamp((t - a) / Math.max(0.01, b - a));

/** Stink blobs travelling inside a pipe from s0 to s1. */
function gasFlow(s: S, pipe: CutPipe, s0: number, s1: number, t: number, o: { n?: number; speed?: number; size?: number; bounce?: boolean; fade?: number } = {}) {
  const { n = 8, speed = 0.45, size = 1, bounce = false, fade = 1 } = o;
  for (let i = 0; i < n; i++) {
    const g = s.gas[s.used.gas++];
    if (!g) return;
    let u = (t * speed + i / n) % 1;
    let squash = 1;
    if (bounce && u > 0.8) { const q = (u - 0.8) / 0.2; u = 0.8 + 0.2 * Math.sin(q * Math.PI * 0.5) - 0.06 * Math.sin(q * Math.PI); squash = 1 + 0.35 * Math.sin(q * Math.PI); }
    g.visible = true;
    g.position.copy(pipe.at(lerp(s0, s1, u), Math.sin(t * 2.6 + i * 1.9) * 0.38, 0.08));
    const q = size * (0.8 + 0.25 * ((i * 0.618) % 1)) * fade * clamp(u * 6);
    g.scale.set(q * squash, q / squash, q);
    g.rotation.z = t * 1.5 + i;
  }
}

/** Water thrown up from p. */
function splash(s: S, age: number, p: V3, power = 1) {
  if (age < 0 || age > 0.9) return;
  s.drops.forEach((d, i) => {
    const a = i * 2.39996, v = 1.6 + ((i * 0.37) % 1) * 2.4;
    d.visible = true;
    d.position.set(p[0] + Math.cos(a) * v * age * power, p[1] + (3.2 + ((i * 0.71) % 1) * 3.4) * age * power - 9 * age * age, p[2] + Math.sin(a) * v * age * 0.5);
    d.scale.setScalar(Math.max(0.05, 1 - age / 0.9));
  });
}

/** Pinch your nose. */
function pinch(p: Person, k = 1) {
  p.armR.rotation.set(-2.0 * k, 0, -0.62 * k);
  p.foreR.rotation.set(-1.45 * k, 0, -0.5 * k);
  p.head.rotation.x -= 0.14 * k;
}
function thumbsUp(p: Person) {
  p.armR.rotation.set(-1.75, 0, 0.25);
  p.foreR.rotation.set(-0.95, 0, 0);
}

/** Everything that is finished: bowl, tank, feed pipe, bend with water, vent. */
function plumbed(s: S, o: { level?: number | null; shape?: P2[]; vent?: number; lid?: number; water?: number } = {}) {
  const { level = FULL, shape = BENT, vent = 0, lid = 1, water = 1 } = o;
  s.sew.show(0, true);
  s.pot.root.visible = true; s.pot.lid(lid); s.pot.water(water);
  s.tank.root.visible = true;
  s.feed.root.visible = true; s.feed.set([[0, 5.6], [0, 3.6], [0, 1.6]]);
  s.drain.root.visible = true; s.drain.set(shape).water(level);
  if (vent > 0) {
    s.vent.root.visible = true; s.vent.set(VENT, vent);
    s.joint.visible = true;
    s.cap.visible = vent > 0.985;
  }
}

// ---------------------------------------------------------------- the story
function shots(w: Times): Shot<S>[] {
  const at = (l: number, i = 0) => Math.max(0, w.s(l, i) - 0.07);
  const list: Shot<S>[] = [];
  const add = (start: number, env: Shot["env"], cam: Cam, run: (c: Ctx, s: S) => void, more: Partial<Shot<S>> = {}) => {
    list.push({ at: start, set: "world", env, cam, run, ...more, fx: { dof: 0, ...(more.fx ?? {}) } });
  };
  const DAY = "spring" as const;
  const red = "rgba(255,30,20,0.13)";

  // ---- the hook
  add(0, DAY, on([-0.7, 2.5, 0.4], 17.8, 0.14), (c, s) => {
    s.seat.root.visible = true; s.seat.lid(1);
    s.pit.show(c.t, 1, 0.85);
    s.stinkA.rise(c.t + 3, [0.1, 1.9, 0.9], 1, { height: 6.5, size: 2.7, rate: 0.5, wide: 1.1 });
    s.stinkB.rise(c.t + 1.3, [0.5, 1.7, 1.2], 1, { height: 5, size: 2.0, rate: 0.72, wide: 1.6, drift: -2.4 });
    s.flies.show(c.t, [0.3, 3.4, 1.6], 2.0, 1.4);
    s.you.show(-2.2, 0.8, 0.3).face(c.lt % 0.8 < 0.4 ? "dizzy" : "strain", { t: c.t });
    A.idle(s.you, c.t); pinch(s.you);
    s.you.torso.rotation.z = 0.12 + Math.sin(c.t * 5) * 0.03;
    s.you.armL.rotation.set(-0.3, 0, -0.5 + Math.sin(c.t * 22) * 0.25);
  }, { to: on([-0.7, 2.6, 0.4], 16.6, 0.08), ease: "linear", sfx: [["poof", 0], ["flies", 0.05, 1.1]] });

  add(at(0, 2), DAY, on([0, 2.9, 0], 21, 0.08), (c, s) => {
    s.dust.show(c.lt, [0, 1.2, 0.8], 3, 2.4);
    s.green.show(c.lt, [0, 2.4, 0.8], 3.4, 2);
    s.you.show(-3.2, 0.8, 0.45).face("o", { t: c.t, lookX: 1 });
    A.idle(s.you, c.t);
    const k = k01(c.lt, 0.15, 0.45);
    s.ghost.visible = k > 0; s.ghost.position.set(0, 2.15, 0.7); s.ghost.scale.setScalar(Math.max(0.05, backOut(k)));
  }, { to: on([0, 2.9, 0], 22.5, 0.05), sfx: [["whoosh", 0], ["pop", 0.18]] });

  add(at(0, 4), DAY, on([0, 3.6, 0], 20.5, -0.05), (c, s) => {
    s.ghost.visible = true; s.ghost.position.set(0, 2.15, 0.7); s.ghost.scale.setScalar(1 + 0.02 * Math.sin(c.t * 9));
    const k = k01(c.lt, 0.05, 0.3);
    s.nope.visible = k > 0; s.nope.position.set(0, 5.7, 1); s.nope.scale.setScalar(Math.max(0.05, backOut(k))); s.nope.rotation.z = 0.2 * (1 - k);
    s.you.show(-2.9, 0.8, 0.35).face("grin", { t: c.t });
    A.idle(s.you, c.t); thumbsUp(s.you);
  }, { to: on([0, 3.6, 0], 19, -0.02), sfx: [["ding", 0.12]] });

  // ---- 1: a hole with a seat
  add(at(1, 0), DAY, on([-0.5, 0.3, 0], 21, 0.1), (c, s) => {
    const start = w.s(1, 1) - 0.05, swing = Math.max(0, c.t - start);
    const dug = smooth(k01(c.t, start + 0.12, start + 1.0));
    s.pit.show(c.t, dug, 0, false);
    s.mound.visible = dug > 0.05; s.mound.scale.setScalar(Math.max(0.05, dug));
    s.you.show(-3.2, 0.9, 0.75).face("determined", { t: c.t });
    s.you.use("spade");
    const ph = (swing * 2.6) % 1, dip = c.t > start ? Math.sin(ph * Math.PI) : 0;
    s.you.torso.rotation.x = 0.12 + 0.3 * dip;
    s.you.armR.rotation.set(-0.5 - 0.85 * dip, 0, -0.15);
    s.you.armL.rotation.set(-0.6 - 0.75 * dip, 0, 0.75);
    s.you.foreL.rotation.set(-0.7, 0, 0.35);
    for (let i = 0; i < 3; i++) {
      const hit = start + 0.16 + i * 0.36;
      if (c.t >= hit && c.t < hit + 0.36) s.dirt.show(c.t - hit, [-0.4 + i * 0.5, -0.6 - i * 0.7, 2.4], 2.2, 3);
    }
  }, { to: on([-0.3, -0.5, 0], 20.5, 0.06), sfx: [["dig", w.s(1, 1) - at(1, 0) + 0.1], ["dig", w.s(1, 1) - at(1, 0) + 0.46], ["dig", w.s(1, 1) - at(1, 0) + 0.82]] });

  const land = Math.max(0.12, w.s(1, 4) - at(1, 3));
  add(at(1, 3), DAY, on([-0.2, 2.1, 0], 20, 0.12), (c, s) => {
    s.pit.show(c.t, 1, 0);
    s.seat.root.visible = true;
    const fall = k01(c.lt, 0, land);
    s.seat.root.position.y = 8 * (1 - fall * fall);
    s.seat.lidOn(false);
    s.dust.show(c.lt - land, [0, 0.2, 1.3], 3.4, 1.2);
    const hop = k01(c.lt, land + 0.08, Math.max(land + 0.42, w.s(1, 5) - at(1, 3) + 0.15));
    if (hop <= 0) {
      s.you.show(-3.0, 0.8, 0.5).face("happy", { t: c.t });
      A.idle(s.you, c.t);
    } else {
      const x = lerp(-3.0, 0, smooth(hop)), z = lerp(0.8, 0.45, smooth(hop)), y = lerp(0, 0.72, smooth(hop)) + Math.sin(hop * Math.PI) * 1.7;
      s.you.show(x, z, lerp(0.5, 0, hop), y).face(hop >= 1 ? "bliss" : "happy", { t: c.t });
      if (hop >= 1) { A.sit(s.you); s.you.armL.rotation.set(-0.2, 0, -0.5); s.you.armR.rotation.set(-0.2, 0, 0.5); }
      else A.cheer(s.you, c.t);
    }
  }, { sfx: [["whoosh", 0, 0.7], ["thud", land], ["pop", land + 0.45]] });

  // ---- 2: it fills up
  const sitting = (s: S, t: number, mood: Parameters<Person["face"]>[0]) => {
    s.you.show(0, 0.45, 0, 0.72).face(mood, { t });
    A.sit(s.you);
    s.you.armL.rotation.set(-0.2, 0, -0.5); s.you.armR.rotation.set(-0.2, 0, 0.5);
  };
  add(at(2, 0), DAY, on([0, -1.0, 0], 23, -0.07), (c, s) => {
    const level = smooth(k01(c.t, w.s(2, 1), w.s(2, 3) + 0.45));
    s.seat.root.visible = true; s.seat.lidOn(false);
    s.pit.show(c.t, 1, level * 0.95);
    sitting(s, c.t, level > 0.55 ? "worried" : "smug");
    if (level > 0.5) { s.you.head.rotation.x += 0.25; s.stinkC.rise(c.t, [0, -5.8 + level * 4.6, 2.3], (level - 0.5) * 2, { height: 2.2, size: 1.2, wide: 0.9, rate: 0.8 }); }
    s.flies.show(c.t, [0, -5.2 + level * 4.2, 2.6], 1.5, 0.8, k01(c.t, w.s(2, 1), w.s(2, 3)));
  }, { to: on([0, -1.3, 0], 21, -0.04), sfx: [["buzz", 0.02, 1.4], ["gurgle", w.s(2, 1) - at(2, 0)], ["flies", w.s(2, 2) - at(2, 0), 0.9]], fx: { tint: red } });

  add(at(2, 4), DAY, on([-0.6, 2.4, 0.4], 18, 0.12), (c, s) => {
    s.seat.root.visible = true; s.seat.lidOn(false);
    s.pit.show(c.t, 1, 0.95);
    s.boom.burst(c.lt, [0, 2.6, 1.6], { spread: 3.6, size: 2.6, up: 1.2, life: 2.2 });
    s.stinkA.rise(c.t, [0, 1.8, 1], 0.9, { height: 5, size: 2.2, wide: 1.0 });
    const jump = smooth(k01(c.lt, 0.05, 0.5));
    s.you.show(lerp(0, -3.0, jump), lerp(0.45, 1.2, jump), 0.3 * jump, lerp(0.72, 0, jump) + Math.sin(jump * Math.PI) * 2.0).face(jump < 1 ? "shocked" : "dizzy", { t: c.t });
    if (jump < 1) { A.cheer(s.you, c.t * 1.4); s.you.body.rotation.z = 0.35 * jump; } else { pinch(s.you); s.you.torso.rotation.z = 0.1 + Math.sin(c.t * 7) * 0.05; }
    const near = w.s(2, 6) - at(2, 4);
    s.boom2.burst(c.lt - near, [0.2, 2.8, 2], { spread: 2.4, size: 4.2, up: 0.4, toward: 8, life: 1.5 });
  }, { to: on([-0.7, 2.4, 0.4], 16.5, 0.06), sfx: [["poof", 0, 1.4], ["gasp", 0.08], ["poof", w.s(2, 6) - at(2, 4), 1.2], ["whoosh", w.s(2, 6) - at(2, 4)], ["flies", 1.1, 1.2]], fx: { shake: 0.09, tint: red } });

  // ---- 3: a lid
  add(at(3, 0), DAY, on([-0.7, 2.5, 0.2], 16, 0.14), (c, s) => {
    s.seat.root.visible = true; s.seat.lid(1);
    s.pit.show(c.t, 1, 0.95);
    s.stinkA.rise(c.t, [0.2, 1.9, 0.9], 0.55, { height: 4, size: 1.7 });
    s.you.show(-2.6, 0.0, 0.55).face("determined", { t: c.t });
    A.idle(s.you, c.t);
    s.you.armR.rotation.set(-2.2 * smooth(c.u), 0, -0.55);
    s.you.foreR.rotation.x = -0.4;
  }, { sfx: [["pop", 0.02]] });

  const slam = Math.max(0.1, w.s(3, 2) - at(3, 2) + 0.1);
  add(at(3, 2), DAY, on([-0.6, 2.6, 0.2], 17.5, 0.06), (c, s) => {
    s.seat.root.visible = true;
    const shut = k01(c.lt, 0, slam);
    s.seat.lid((1 - shut * shut) + (c.lt > slam ? 0.07 * pulse(c.lt - slam, 0.2) : 0));
    s.pit.show(c.t, 1, 0.95);
    if (c.lt < slam) s.stinkA.rise(c.t, [0.2, 1.9, 0.9], 0.55 * (1 - shut), { height: 4, size: 1.7 });
    s.white.show(c.lt - slam, [0, 1.8, 1.1], 3, 1.5);
    s.you.show(-2.6, 0.2, 0.45).face(c.lt < slam ? "strain" : "smug", { t: c.t });
    A.idle(s.you, c.t);
    if (c.lt < slam + 0.1) { s.you.armR.rotation.set(-2.2 + 1.3 * shut, 0, -0.55); }
    else { s.you.armR.rotation.set(-1.0, 0, -0.55 + Math.sin(c.t * 16) * 0.2); s.you.armL.rotation.set(-1.0, 0, 0.55 - Math.sin(c.t * 16) * 0.2); s.you.foreL.rotation.x = -0.8; s.you.foreR.rotation.x = -0.8; }
    s.stickers.show("fixed", "FIXED!", [1.2, 4.0, 1.5], 1.05, c.t - (w.s(3, 3) - 0.05), "#ffffff", "#14572a", "#2fbf5b");
  }, { to: on([-0.6, 2.6, 0.2], 16.5, 0.04), sfx: [["thud", slam, 1.3], ["click", slam], ["ding", w.s(3, 3) - at(3, 2)]] });

  // ---- 4: your brother
  add(at(4, 0), DAY, on([0.3, 2.3, 0.3], 19.5, -0.08), (c, s) => {
    s.seat.root.visible = true;
    s.pit.show(c.t, 1, 0.95);
    s.you.show(-3.1, 0.5, 0.5).face("smug", { t: c.t });
    A.idle(s.you, c.t); A.flex(s.you, 0.25);
    const k = k01(c.lt, 0.05, Math.max(0.6, w.s(4, 2) - at(4, 0) + 0.3));
    s.bro.show(lerp(5.6, 2.6, k), 1.1, k < 1 ? -Math.PI / 2 : -0.45).face("o", { t: c.t });
    if (k < 1) A.walk(s.bro, c.t, 1); else A.idle(s.bro, c.t);
    s.stickers.show("bro", "BROTHER", [1.9, 4.7, 1.2], 0.74, c.t - (w.s(4, 1) - 0.05), "#ffffff", "#7a1520", "#e5484d");
  }, { sfx: [["buzz", 0.02, 1.2], ["whistle", 0.2, 1.2], ["steps", 0.15, 0.8]], fx: { tint: red } });

  const lift = Math.max(0.1, w.s(4, 4) - at(4, 3));
  add(at(4, 3), DAY, on([0.2, 2.5, 0.3], 17.5, 0.1), (c, s) => {
    const open = smooth(k01(c.lt, lift - 0.18, lift + 0.08));
    s.seat.root.visible = true; s.seat.lid(open);
    s.pit.show(c.t, 1, 0.95);
    if (open > 0.4) {
      s.boom.burst(c.lt - lift, [0, 2.4, 1.4], { spread: 2.6, size: 2.2, up: 1.6, life: 1.8 });
      s.stinkA.rise(c.t, [0.1, 1.9, 0.9], k01(c.lt, lift, lift + 0.4), { height: 5.5, size: 2.3, wide: 1.1 });
      s.flies.show(c.t, [0, 3.6, 1.4], 1.6, 1.1);
    }
    const leave = k01(c.lt, lift + 0.35, lift + 1.5);
    s.bro.show(lerp(2.4, 7.6, leave), 1.0, leave > 0 ? Math.PI / 2 : -0.9).face("o", { t: c.t });
    if (leave > 0) A.walk(s.bro, c.t, 1);
    else { s.bro.armL.rotation.set(-1.5 - 0.5 * open, 0, 0.75); s.bro.armR.rotation.set(0, 0, 0.05); }
    if (c.lt < lift + 0.35) s.stickers.show("bro", "BROTHER", [1.9, 4.7, 1.2], 0.74, c.t - (w.s(4, 1) - 0.05), "#ffffff", "#7a1520", "#e5484d");
    const palm = smooth(k01(c.lt, lift + 0.15, lift + 0.45));
    s.you.show(-3.0, 0.6, 0.35).face(palm > 0.5 ? "glare" : "shocked", { t: c.t });
    A.idle(s.you, c.t); pinch(s.you, palm);
  }, { sfx: [["creak", lift - 0.2], ["poof", lift, 1.3], ["flies", lift + 0.1], ["whistle", lift + 0.45]] });

  // ---- move it outside
  const thump = Math.max(0.2, w.s(5, 2) - at(5, 0));
  list.push({
    at: at(5, 0), set: "yard", env: "spring", cam: on([0.1, 3.0, 0], 20.5, 0.16, 0.09), to: on([0.3, 2.8, 0], 18.5, 0.08, 0.08), fx: { dof: 0 },
    sfx: [["whoosh", thump - 0.35], ["thud", thump, 0.8], ["ding", w.e(5, 3) - at(5, 0) + 0.06, 0.5]],
    run: (c, s) => {
      const fall = k01(c.lt, thump - 0.3, thump);
      s.yard.shed.position.y = 12 * (1 - fall * fall) + (c.lt > thump ? 0.3 * pulse(c.lt - thump, 0.24) : 0);
      s.yard.door(smooth(k01(c.lt, thump + 0.2, thump + 0.55)));
      s.dust.show(c.lt - thump, [1.3, 0.2, 1.3], 3.6, 1.2);
      s.you.show(-2.3, 0.9, 0.55).face(c.lt > thump + 0.3 ? "grin" : "determined", { t: c.t });
      A.idle(s.you, c.t);
      if (c.lt > thump + 0.3) thumbsUp(s.you); else A.point(s.you, "R", -1.3, -0.2);
    },
  });
  list.push({
    at: at(6, 0), set: "yard", env: "bedroom", cam: on([-0.4, 2.8, 0.4], 20, -0.06, 0.09), to: on([0.2, 2.6, 0.4], 17.5, -0.02, 0.08), fx: { dof: 0, flash: 0.3 },
    sfx: [["buzz", 0.02, 1.2], ["wind", 0.1, 1.5], ["tick", w.s(6, 2) - at(6, 0), 1.6], ["tock", w.s(6, 4) - at(6, 0), 1.6], ["wind", w.s(6, 6) - at(6, 0), 1.3]],
    run: (c, s) => {
      s.yard.night(true);
      s.snow.root.visible = true;
      s.snow.update(c.t, [0, -2, 0], 1);
      s.yard.door(1);
      const k = k01(c.t, at(6, 0) + 0.1, w.s(6, 7) + 0.4);
      const x = lerp(-3.7, -0.3, k), z = lerp(2.0, 1.5, k);
      s.sleepy.show(x, z, lerp(1.25, 0.65, k)).face(c.t % 1.3 < 0.2 ? "sleep" : "worried", { t: c.t });
      A.walk(s.sleepy, c.t, 0.6);
      s.sleepy.root.position.x += Math.sin(c.t * 43) * 0.035;
      s.sleepy.armL.rotation.set(-0.95, 0, 0.85); s.sleepy.armR.rotation.set(-0.95, 0, -0.85);
      s.sleepy.foreL.rotation.set(-1.15, 0, 0.75); s.sleepy.foreR.rotation.set(-1.15, 0, -0.75);
      s.sleepy.head.rotation.x += 0.14;
      s.stickers.pin("clock", "2:00 AM", 0.2, 0.062, c.t - (w.s(6, 2) - 0.05), "#ffe236", "#10142e", "#28336e");
      s.stinkA.rise(c.t, [1.3, 1.8, 0.2], 0.75, { height: 3.2, size: 1.5, wide: 0.6 });
    },
  });

  // ---- 5: send it away
  add(at(7, 0), DAY, on([0.4, 0.4, 0], 21, 0.1), (c, s) => {
    const fill = smooth(k01(c.t, w.s(7, 4) - 0.1, w.s(7, 4) + 0.4));
    const grow = smooth(k01(c.t, w.s(7, 4) + 0.25, w.s(7, 7) + 0.45));
    s.seat.root.visible = true; s.seat.lid(1);
    s.pit.show(c.t, 1 - fill, 0.95 * (1 - fill), false);
    s.dirt.show(c.t - w.s(7, 4), [0, -2.4, 2.2], 2.8, 1.6);
    s.sew.show(c.t, true);
    if (grow > 0.02) { s.drain.root.visible = true; s.drain.set(STRAIGHT, grow); gasFlow(s, s.drain, 0, 1, c.t, { n: 5, speed: 0.9, size: 0.9 }); }
    if (fill < 0.5) s.stinkA.rise(c.t, [0.1, 1.9, 0.9], 1 - fill * 2, { height: 5, size: 2.0 });
    s.you.show(-2.7, 0.7, 0.45).face("determined", { t: c.t });
    A.idle(s.you, c.t);
    if (c.t < w.s(7, 2)) A.shakeHead(s.you, c.t); else A.point(s.you, "R", -0.55, -0.25);
  }, { to: on([0.6, -3.6, 0], 22, 0.06), ease: "smooth", sfx: [["whoosh", w.s(7, 4) - at(7, 0)], ["swish", w.s(7, 5) - at(7, 0), 1.2]] });

  add(at(7, 7), DAY, on([0.7, -6.6, 0], 21, -0.06), (c, s) => {
    s.seat.root.visible = true;
    s.sew.show(c.t, true);
    s.drain.root.visible = true; s.drain.set(STRAIGHT);
    gasFlow(s, s.drain, 0, 1, c.t, { n: 6, speed: 0.9, size: 0.95 });
    splash(s, c.t - (w.s(7, 9) - 0.05), [0, -11.4, PIPE_Z + 0.4], 0.75);
    s.stickers.show("sewer", "THE SEWER", [-0.9, -8.55, 3], 0.8, c.t - (w.s(7, 9) - 0.05), "#ffffff", "#3a1d18", "#9a5446");
  }, { to: on([0.8, -8.0, 0], 19, 0.02), sfx: [["gurgle", 0.1, 0.8], ["splash", w.s(7, 9) - at(7, 7), 0.8]] });

  // ---- 6: the whole city's sewer
  const neighbours = (s: S, t: number, gasK: number, stink: number) => {
    s.city.visible = true;
    s.pipeW.root.visible = true; s.pipeW.set([[s.WEST, -0.2], [s.WEST, -3.4], [s.WEST, -6.6], [s.WEST, -9.8]]);
    s.pipeE.root.visible = true; s.pipeE.set([[s.EAST, -0.2], [s.EAST, -3.4], [s.EAST, -6.6], [s.EAST, -9.8]]);
    s.drain.root.visible = true; s.drain.set(STRAIGHT);
    s.seat.root.visible = true; s.seat.lid(1);
    s.sew.show(t, true);
    if (gasK > 0) for (const p of [s.pipeW, s.drain, s.pipeE]) gasFlow(s, p, 1, 1 - gasK, t, { n: 9, speed: 0.75, size: 2.5 });
    if (stink > 0) {
      s.stinkA.rise(t, [0, 1.9, 0.9], stink, { height: 5, size: 2.4, wide: 1.2 });
      s.stinkB.rise(t + 0.4, [s.WEST, 1.6, 0.9], stink, { height: 5, size: 2.4 });
      s.stinkC.rise(t + 0.8, [s.EAST, 1.6, 0.9], stink, { height: 5, size: 2.4 });
    }
    s.n1.show(-13.2, 0.6, 0.4).face(stink > 0.3 ? "dizzy" : "happy", { t });
    s.n2.show(10.6, 0.6, -0.3).face(stink > 0.3 ? "shocked" : "smile", { t });
    A.idle(s.n1, t); A.idle(s.n2, t);
    if (stink > 0.3) { pinch(s.n1); pinch(s.n2); }
    s.you.show(-3.1, 0.7, 0.35).face(stink > 0.3 ? "dizzy" : "worried", { t });
    A.idle(s.you, t);
    if (stink > 0.3) pinch(s.you);
  };
  const out6 = w.s(8, 4) - at(8, 0);
  add(at(8, 0), DAY, on([0.6, -8.4, 0], 22, 0.02), (c, s) => {
    neighbours(s, c.t, 0, 0);
    for (let i = 0; i < 22; i++) {
      const g = s.gas[s.used.gas++], ph = (c.t * 0.9 + i * 0.173) % 1;
      if (!g) break;
      g.visible = c.lt > 0.25;
      g.position.set(-15 + ((i * 7.3) % 30), -11.7 + ph * 1.6, SOIL_Z + 0.5);
      g.scale.setScalar(Math.max(0.05, Math.sin(ph * Math.PI) * 1.5));
    }
    s.stickers.show("city", "EVERY HOUSE", [0.6, 13.4, 2], 2.3, c.t - (w.s(8, 2) - 0.05), "#ffe236", "#1a1a26");
  }, { to: on([0.8, -0.2, -1], 72, 0.02, 0.11), ease: "out", sfx: [["buzz", 0.02, 1.2], ["whoosh", 0.3], ["riser", Math.max(0.2, out6 - 0.6), 0.8]], fx: { tint: red } });

  add(at(8, 5), DAY, on([0.8, -0.2, -1], 70, 0.02, 0.11), (c, s) => {
    const up = smooth(k01(c.t, w.s(8, 5), w.s(8, 7) + 0.2));
    neighbours(s, c.t, up, k01(c.t, w.s(8, 6) + 0.15, w.s(8, 7) + 0.3));
    s.stickers.show("city", "EVERY HOUSE", [0.6, 13.4, 2], 2.3, c.t - (w.s(8, 2) - 0.05), "#ffe236", "#1a1a26");
  }, { to: on([0.8, -0.4, -1], 60, 0.04, 0.11), sfx: [["wind", 0, 1.2], ["poof", w.s(8, 7) - at(8, 5), 1]] });

  add(at(8, 8), DAY, on([-0.5, 2.3, 0.3], 18, 0.1), (c, s) => {
    neighbours(s, c.t, 1, 1);
    s.boom.burst(c.lt, [0, 2.6, 1.4], { spread: 3.4, size: 3, up: 1.4, life: 2 });
    s.bro.show(2.9, 0.9, -0.5).face("dizzy", { t: c.t });
    A.idle(s.bro, c.t); pinch(s.bro);
  }, { to: on([-0.5, 2.3, 0.3], 15.5, 0.05), sfx: [["poof", 0, 1.3], ["gasp", 0.15]], fx: { shake: 0.07, tint: red } });

  // ---- 7: a tank of water
  add(at(9, 0), DAY, on([-0.5, 3.7, 0], 23, -0.09), (c, s) => {
    s.sew.show(c.t, true);
    s.drain.root.visible = true; s.drain.set(STRAIGHT);
    s.pot.root.visible = true; s.pot.lid(1);
    s.pot.root.scale.setScalar(Math.max(0.05, backOut(k01(c.lt, 0, 0.28))));
    s.white.show(c.lt, [0, 1.2, 1], 3.2, 2);
    const drop = w.s(9, 1) - at(9, 0) + 0.2, k = k01(c.lt, drop - 0.3, drop);
    s.tank.root.visible = k > 0;
    s.tank.root.position.y = 6.35 + 7 * (1 - k * k) + (c.lt > drop ? 0.18 * pulse(c.lt - drop, 0.22) : 0);
    s.tank.fill(smooth(k01(c.t, w.s(9, 2) - 0.05, w.s(9, 2) + 0.6)));
    if (c.lt > drop + 0.05) { s.feed.root.visible = true; s.feed.set([[0, 5.6], [0, 3.6], [0, 1.6]], smooth(k01(c.lt, drop + 0.05, drop + 0.35))); }
    s.dust.show(c.lt - drop, [0, 5.7, -1], 2.8, 0.6);
    s.you.show(-3.4, 0.7, 0.5).face("awe", { t: c.t, lookY: -1 });
    A.idle(s.you, c.t); s.you.head.rotation.x -= 0.22;
  }, { sfx: [["pop", 0.05, 1.2], ["thud", w.s(9, 1) - at(9, 0) + 0.2, 1.2], ["splash", w.s(9, 2) - at(9, 0), 0.5]] });

  const tug = Math.max(0.2, w.s(9, 4) - at(9, 3) + 0.05);
  add(at(9, 3), DAY, on([-1.0, 3.9, -0.5], 17, -0.13), (c, s) => {
    plumbed(s, { shape: STRAIGHT, level: null, water: 0.35 });
    s.sew.show(c.t, true);
    const k = smooth(k01(c.lt, tug, tug + 0.16));
    s.tank.pull(k);
    s.you.show(-3.17, -1.15, 0.05).face(k > 0.5 ? "strain" : "determined", { t: c.t });
    s.you.armR.rotation.set(-3.36 + 0.22 * k, 0, 0.04);
    s.you.armR.scale.y = 1.06 - 0.3 * k;
    s.you.body.position.y = -0.1 * k;
    s.you.head.rotation.x = -0.2;
  }, { sfx: [["click", tug, 1.4], ["creak", tug - 0.05, 0.7]] });

  const rush = w.s(9, 6) - 0.05;
  add(at(9, 6), DAY, on([0, 3.0, 0], 19, 0.1), (c, s) => {
    plumbed(s, { shape: STRAIGHT, level: null, water: 1 });
    s.sew.show(c.t, true);
    s.tank.pull(1 - smooth(k01(c.lt, 0.3, 0.6)));
    s.tank.fill(1 - smooth(k01(c.t, rush, rush + 0.5)));
    const a = k01(c.t, rush, rush + 0.32), b = k01(c.t, rush + 0.3, rush + 1.3);
    s.feed.slug(a * 1.35 - 0.35, a * 1.35).slug(clamp(a * 1.35 - 0.7), a * 1.35 - 0.5, 1);
    s.drain.slug(b * 1.5 - 0.5, b * 1.5).slug(b * 1.5 - 0.82, b * 1.5 - 0.62, 1);
    splash(s, c.t - (rush + 0.28), [0, 1.75, 0.9], 0.8);
  }, { to: on([0.3, -2.6, 0], 22, 0.05), ease: "smooth", sfx: [["flush", 0.02, 0.8], ["splash", 0.28, 0.6]] });

  // ---- 8: clean bowl, open pipe
  add(at(10, 0), DAY, on([0, 1.7, 0.3], 11.5, 0.2, 0.2), (c, s) => {
    plumbed(s, { shape: STRAIGHT, level: null });
    s.sew.show(c.t, true);
    for (let i = 0; i < 3; i++) {
      const from = w.s(10, 1) - 0.05 + i * 0.22;
      if (c.t >= from && c.t < from + 0.6) s.twinkle.show(c.t - from, [[-0.95, 1.75, 1.3], [0.9, 1.35, 1.4], [0.1, 2.3, 1.2]][i] as V3, 0.55);
    }
    s.stickers.show("clean", "SPARKLING", [0, 3.55, 1.2], 0.62, c.t - (w.s(10, 1) - 0.05), "#ffffff", "#134a6e", "#2fa8e0");
  }, { to: on([0, 1.6, 0.3], 10.4, 0.12, 0.18), sfx: [["buzz", 0.02, 0.9], ["sparkle", w.s(10, 1) - at(10, 0)]] });

  add(at(10, 5), DAY, on([0, 0.2, 0], 18, -0.08), (c, s) => {
    plumbed(s, { shape: STRAIGHT, level: null });
    s.sew.show(c.t, true);
    const reach = smooth(k01(c.lt, 0.1, 1.3));
    gasFlow(s, s.drain, 1, 1 - reach, c.t, { n: 11, speed: 0.6, size: 1.15 });
    s.stinkA.rise(c.t, [0, 1.8, 1.2], k01(c.lt, 1.1, 1.5), { height: 4, size: 1.9 });
    const k = k01(c.t, w.s(10, 7) - 0.05, w.s(10, 7) + 0.2);
    s.arrow.visible = k > 0;
    s.arrow.position.set(-1.85, -3.3 + Math.sin(c.t * 9) * 0.18, 2.4);
    s.arrow.rotation.z = Math.PI / 2;
    s.arrow.scale.setScalar(Math.max(0.05, backOut(k)) * 1.15);
    s.stickers.show("open", "WIDE OPEN!", [-1.7, -1.9, 2.4], 0.66, c.t - (w.s(10, 7) - 0.05), "#ffffff", "#7a0f0a", "#ff4d43");
  }, { to: on([0, -3.4, 0], 19, -0.04), ease: "smooth", sfx: [["whoosh", 0], ["wind", 0.2, 0.9], ["sting", w.s(10, 7) - at(10, 5), 0.8]] });

  // ---- 9: the impossible door
  const gate = (c: Ctx, s: S, bonk: boolean) => {
    plumbed(s, { shape: STRAIGHT, level: null });
    s.sew.show(c.t, true);
    const k = k01(c.t, w.s(11, 1) - 0.05, w.s(11, 1) + 0.22);
    s.door.visible = k > 0;
    s.door.position.set(0, -3.3, PIPE_Z + 0.35);
    s.door.scale.setScalar(Math.max(0.05, backOut(k)));
    if (bonk) s.door.rotation.z = Math.sin(c.t * 30) * 0.035;
    // water drips down through it
    if (c.t > w.s(11, 3) - 0.1)
      s.drops.slice(0, 8).forEach((d, i) => {
        const ph = ((c.t - w.s(11, 3)) * 0.85 + i / 8) % 1;
        d.visible = true;
        d.position.set(Math.sin(i * 2.7) * 0.28, lerp(-0.6, -6.6, ph), PIPE_Z + 0.05);
        d.scale.set(1.3, 2.1, 1.3);
      });
    // smell comes up and is stopped under the door
    gasFlow(s, s.drain, 1, 0.47, c.t, { n: 7, speed: 0.55, size: 1.05, bounce: true });
  };
  add(at(11, 0), DAY, on([0.3, -2.6, 0], 16, 0.12), (c, s) => {
    gate(c, s, false);
    s.white.show(c.t - (w.s(11, 1) - 0.05), [0, -3.3, PIPE_Z + 0.6], 2, 1);
    s.stickers.pin("need", "WATER: YES", 0.36, 0.042, c.t - (w.s(11, 3) - 0.05), "#ffffff", "#0c3f66", "#2fa8e0", 0.76);
  }, { sfx: [["pop", w.s(11, 1) - at(11, 0), 1.2], ["plop", w.s(11, 3) - at(11, 0)], ["plop", w.s(11, 5) - at(11, 0), 0.8]] });

  add(at(11, 6), DAY, on([0.35, -4.4, 0], 14, -0.1), (c, s) => {
    gate(c, s, c.t > w.s(11, 7));
    const bounce = Math.abs(Math.sin((c.t - w.s(11, 7)) * 7));
    s.blob.show([0, -5.35 + bounce * 0.55, PIPE_Z + 0.6], bounce > 0.8 ? "strain" : "glare", { squash: bounce > 0.85 ? 0.22 : 0 });
    s.blob.root.scale.setScalar(0.95);
    s.stickers.pin("need", "WATER: YES", 0.25, 0.042, 1, "#ffffff", "#0c3f66", "#2fa8e0", 0.76);
    s.stickers.pin("no", "SMELL: NO", 0.55, 0.042, c.t - (w.s(11, 7) - 0.05), "#ffffff", "#7a0f0a", "#ff4d43", 0.77);
  }, { sfx: [["thud", w.s(11, 7) - at(11, 6) + 0.1, 0.8], ["bounce", w.s(11, 8) - at(11, 6)]] });

  // ---- 10: bend it
  add(at(12, 0), DAY, on([0.6, -3.2, 0], 18.5, 0.08), (c, s) => {
    const a = k01(c.t, w.s(12, 3) - 0.04, w.s(12, 3) + 0.3), b = k01(c.t, w.s(12, 4) - 0.04, w.s(12, 4) + 0.34), d = k01(c.t, w.s(12, 6) - 0.04, w.s(12, 6) + 0.38);
    plumbed(s, { shape: bent(a, b, d), level: null });
    s.sew.show(c.t, true);
    s.white.show(c.lt, [0, -3.3, PIPE_Z + 0.5], 2.4, 1.4);
  }, { to: on([2.3, -3.6, 0], 22.5, 0.02), ease: "smooth", sfx: [["whoosh", 0, 0.7], ["creak", w.s(12, 3) - at(12, 0)], ["creak", w.s(12, 4) - at(12, 0)], ["creak", w.s(12, 6) - at(12, 0)], ["bounce", w.s(12, 6) - at(12, 0) + 0.3]] });

  // ---- 11: the dip holds water
  add(at(13, 0), DAY, on([1.7, -3.3, 0], 18.5, 0.12), (c, s) => {
    const fillFrom = w.s(13, 2) - 0.15, level = lerp(DRY, FULL, smooth(k01(c.t, fillFrom + 0.3, w.s(13, 5) + 0.25)));
    plumbed(s, { level: c.t > fillFrom + 0.3 ? level : null });
    s.sew.show(c.t, true);
    const pour = k01(c.t, fillFrom, fillFrom + 0.75);
    if (pour > 0 && pour < 1) s.drain.slug(pour * 0.45 - 0.17, pour * 0.45).slug(pour * 0.45 - 0.3, pour * 0.45 - 0.22, 1);
    s.twinkle.show(c.t - (w.s(13, 5) - 0.05), [1.25, FULL, PIPE_Z + 0.7], 1.5);
  }, { to: on([1.9, -3.7, 0], 16.5, 0.08), sfx: [["gurgle", w.s(13, 2) - at(13, 0), 1.2], ["plop", w.s(13, 5) - at(13, 0)]] });

  add(at(13, 6), DAY, on([2.3, -2.9, 0.6], 10, -0.1, 0.1), (c, s) => {
    plumbed(s, {});
    s.sew.show(c.t, true);
    const face = s.drain.waterFace(FULL);
    gasFlow(s, s.drain, 1, face + 0.07, c.t, { n: 9, speed: 0.3, size: 0.9, bounce: true });
    const spot = s.drain.at(face);
    const tryIt = w.s(13, 9) - 0.15;
    const dive = pulse(c.t - tryIt, 0.55);
    s.blob.show([spot.x, FULL + 0.5 - dive * 0.22 + Math.sin(c.t * 4) * 0.05, PIPE_Z + 0.55], c.t < tryIt ? "nervous" : c.t < tryIt + 0.5 ? "shocked" : "pout",
      { ring: true, squash: dive * 0.18, tilt: Math.sin(c.t * 3.1) * 0.12 });
    s.blob.root.scale.setScalar(0.82);
    splash(s, c.t - tryIt - 0.18, [spot.x, FULL, PIPE_Z + 0.6], 0.3);
    s.stickers.show("swim", "CAN'T SWIM", [spot.x - 0.15, -1.2, 2.4], 0.42, c.t - (w.s(13, 9) - 0.05), "#ffffff", "#2e4200", "#6f9418");
  }, { to: on([2.4, -3.0, 0.6], 9, -0.05, 0.08), sfx: [["plop", w.s(13, 9) - at(13, 6), 1.2], ["bounce", w.s(13, 9) - at(13, 6) + 0.3, 0.8], ["gurgle", 1.12, 0.7]] });

  // ---- 12: it gets sucked dry
  add(at(14, 0), DAY, on([0.2, 1.6, 0], 25, -0.1), (c, s) => {
    plumbed(s, {});
    s.sew.show(c.t, true);
    const pull = w.s(14, 2) - 0.1;
    const k = smooth(k01(c.t, pull, pull + 0.14));
    s.tank.pull(k);
    s.tank.fill(1 - smooth(k01(c.t, pull + 0.1, pull + 0.6)));
    const a = k01(c.t, pull + 0.08, pull + 0.4);
    if (a > 0 && a < 1) s.feed.slug(a * 1.35 - 0.35, a * 1.35);
    splash(s, c.t - (pull + 0.36), [0, 1.75, 0.9], 0.7);
    s.you.show(-3.17, -1.15, 0.05).face(k > 0.5 ? "smug" : "happy", { t: c.t });
    s.you.armR.rotation.set(-3.36 + 0.22 * k, 0, 0.04);
    s.you.armR.scale.y = 1.06 - 0.3 * k;
    s.you.head.rotation.x = -0.15;
  }, { to: on([0.6, 0.4, 0], 23, -0.06), sfx: [["buzz", 0.02, 1.2], ["click", w.s(14, 2) - at(14, 0), 1.2], ["flush", w.s(14, 2) - at(14, 0) + 0.1, 1.2]], fx: { tint: red } });

  const suck = w.s(14, 5) - 0.05;
  add(at(14, 3), DAY, on([2.2, -2.9, 0], 17.5, 0.1), (c, s) => {
    const from = w.s(14, 3) - 0.1;
    const b = k01(c.t, from, suck + 0.75);
    const level = lerp(FULL, DRY, smooth(k01(c.t, suck + 0.1, w.s(14, 7) + 0.25)));
    plumbed(s, { level: level > DRY + 0.15 ? level : null });
    s.sew.show(c.t, true);
    if (b > 0 && b < 1) s.drain.slug(b * 1.45 - 0.45, b * 1.45).slug(b * 1.45 - 0.72, b * 1.45 - 0.55, 1).slug(b * 1.45 - 0.9, b * 1.45 - 0.82, 2);
    s.stickers.pin("dry", "SUCKED DRY", 0.175, 0.05, c.t - (w.s(14, 5) - 0.05), "#ffffff", "#7a0f0a", "#ff4d43");
  }, { to: on([2.5, -3.2, 0], 16, 0.04), sfx: [["flush", w.s(14, 3) - at(14, 3), 1], ["slurp", suck - at(14, 3) + 0.15, 1.3]], fx: { shake: 0.03 } });

  add(at(14, 8), DAY, on([2.4, -1.7, 0], 20.5, -0.06), (c, s) => {
    plumbed(s, { level: null });
    s.sew.show(c.t, true);
    const k = k01(c.lt, 0, 0.28);
    s.glass.root.visible = true;
    s.glass.root.position.set(3.35, 0.06, 0.9);
    s.glass.root.scale.setScalar(Math.max(0.05, backOut(k)) * 1.05);
    s.glass.level(1 - smooth(k01(c.lt, 0.15, 1.0)));
    const up = k01(c.lt, 0.35, 1.5);
    gasFlow(s, s.drain, 1, 1 - smooth(up) * 0.98, c.t, { n: 9, speed: 0.8, size: 1 });
    if (up > 0) { const p = s.drain.at(1 - smooth(up) * 0.93); s.blob.show([p.x, p.y, PIPE_Z + 0.6], "laugh", { tilt: Math.sin(c.t * 9) * 0.2 }); s.blob.root.scale.setScalar(0.8); }
    s.stinkA.rise(c.t, [0, 1.8, 1.2], k01(c.lt, 1.1, 1.5), { height: 3.5, size: 1.8 });
  }, { sfx: [["slurp", 0.05, 1.2], ["whoosh", 0.4], ["bounce", 0.95, 0.8], ["bounce", 1.25, 0.7], ["bounce", 1.55, 0.6]] });

  // ---- 13: one more pipe
  add(at(15, 0), DAY, on([2.0, -1.2, 0], 22, 0.13), (c, s) => {
    const grow = smooth(k01(c.t, w.s(15, 1) - 0.05, w.s(15, 6) + 0.3));
    plumbed(s, { vent: Math.max(0.001, grow), level: FULL });
    s.sew.show(c.t, true);
    if (grow > 0.03 && grow < 0.98) { const p = s.vent.at(1); s.twinkle.show((c.t * 2) % 0.9, [p.x, p.y + 0.3, PIPE_Z + 0.5], 0.7); }
    s.white.show(c.t - (w.s(15, 6) + 0.3), [VENT_X, 15.6, PIPE_Z + 0.5], 2.2, 1.2);
    s.you.show(-3.2, 0.6, 0.5).face("awe", { t: c.t, lookY: -1 });
    A.idle(s.you, c.t); s.you.head.rotation.x -= 0.25;
    s.stickers.pin("vent", "THE VENT", 0.2, 0.048, c.t - (w.s(15, 3) - 0.05), "#ffffff", "#1c3a54", "#3f8fb8");
  }, { to: on([2.2, 9.0, 0], 31, 0.07), ease: "smooth", sfx: [["riser", w.s(15, 1) - at(15, 0), 0.8], ["whoosh", w.s(15, 4) - at(15, 0)], ["thud", w.s(15, 6) - at(15, 0) + 0.3]] });

  const airIn = (s: S, t: number) => {
    s.air.forEach((a, i) => {
      const ph = (t * 0.55 + i / s.air.length) % 1;
      a.visible = true;
      a.position.set(VENT_X + Math.sin(i * 2.4) * 0.1, lerp(9.5, -1.35, ph), PIPE_Z + 0.55);
      a.scale.setScalar(clamp(ph * 5) * clamp((1 - ph) * 9) * 1.05);
    });
  };
  add(at(16, 0), DAY, on([2.8, -0.6, 0], 18, -0.09), (c, s) => {
    plumbed(s, { vent: 1 });
    s.sew.show(c.t, true);
    airIn(s, c.t);
    s.stickers.pin("air", "FRESH AIR IN", 0.2, 0.045, c.t - (w.s(16, 1) - 0.05), "#ffffff", "#0c3f66", "#2fa8e0");
  }, { sfx: [["wind", 0, 1.1], ["swish", w.s(16, 1) - at(16, 0)]] });

  add(at(16, 2), DAY, on([2.3, -2.6, 0], 18.5, 0.1), (c, s) => {
    const from = w.s(16, 2) - 0.05;
    const b = k01(c.t, from, from + 1.25);
    const wob = c.t > from + 0.45 && c.t < from + 1.35 ? Math.sin((c.t - from) * 17) * 0.13 : 0;
    plumbed(s, { vent: 1, level: FULL + wob });
    s.sew.show(c.t, true);
    airIn(s, c.t);
    if (b > 0 && b < 1) s.drain.slug(b * 1.45 - 0.45, b * 1.45).slug(b * 1.45 - 0.72, b * 1.45 - 0.55, 1);
    s.twinkle.show(c.t - (w.s(16, 5) + 0.05), [1.2, FULL + 0.2, PIPE_Z + 0.7], 1.1);
    if (c.t < w.s(16, 5) - 0.05) s.stickers.pin("air", "FRESH AIR IN", 0.2, 0.045, c.t - (w.s(16, 1) - 0.05), "#ffffff", "#0c3f66", "#2fa8e0");
    s.stickers.pin("stays", "WATER STAYS", 0.2, 0.052, c.t - (w.s(16, 5) - 0.05), "#ffffff", "#14572a", "#2fbf5b");
  }, { to: on([2.3, -2.9, 0], 16.5, 0.05), sfx: [["flush", 0.02, 1], ["ding", w.s(16, 5) - at(16, 2), 1.2]] });

  add(at(16, 6), DAY, on([3.4, 13.6, 0], 21, -0.12, -0.02), (c, s) => {
    plumbed(s, { vent: 1 });
    s.sew.show(c.t, true);
    gasFlow(s, s.drain, 1, s.drain.waterFace(FULL) + 0.07, c.t, { n: 8, speed: 0.4, size: 0.9, bounce: true });
    gasFlow(s, s.vent, 0, 1, c.t, { n: 14, speed: 0.55, size: 0.9 });
    s.stinkA.rise(c.t + 2, [VENT_X, 16.3, PIPE_Z], 1, { height: 3.2, size: 1.7, drift: 4.2, rate: 0.6, wide: 0.5 });
    const hit = w.s(16, 9) - 0.05, fly = k01(c.t, hit - 0.95, hit);
    const fall = Math.max(0, c.t - hit);
    s.bird.visible = fly > 0;
    s.bird.position.set(lerp(10.5, 5.6, fly) + fall * 0.5, 17.0 + Math.sin(c.t * 9) * 0.12 * (1 - clamp(fall * 3)) - fall * fall * 7, PIPE_Z + 0.4);
    s.bird.rotation.z = fall * 6.5;
    s.wing.rotation.x = Math.sin(c.t * 24) * 0.8 * (fall > 0 ? 0.2 : 1);
    s.green.show(c.t - hit, [5.6, 17, PIPE_Z + 0.6], 1.8, 1.2);
  }, { to: on([3.6, 13.9, 0], 19.5, -0.08, -0.02), sfx: [["wind", 0, 1], ["chirp", Math.max(0, w.s(16, 9) - at(16, 6) - 0.7), 1.2], ["poof", w.s(16, 9) - at(16, 6), 1], ["chirp", w.s(16, 9) - at(16, 6) + 0.18, 1]] });

  // ---- the sniff test
  add(at(17, 0), DAY, on([-0.9, 2.5, 0.4], 14.5, 0.16), (c, s) => {
    plumbed(s, { vent: 1 });
    s.sew.show(c.t, true);
    const lean = smooth(k01(c.t, w.s(17, 1) - 0.05, w.s(17, 3) + 0.15));
    const good = c.t >= w.s(17, 4) - 0.05;
    s.you.show(-2.25, 1.15, 0.6).face(good ? "bliss" : lean > 0.5 ? "serene" : "nervous", { t: c.t });
    A.idle(s.you, c.t);
    const up = good ? smooth(k01(c.t, w.s(17, 4), w.s(17, 4) + 0.3)) : 0;
    s.you.torso.rotation.z = -0.27 * lean * (1 - up);
    s.you.head.rotation.x = -0.12 * lean;
    if (good) thumbsUp(s.you); else { s.you.armL.rotation.set(0.35, 0, 0.1); s.you.armR.rotation.set(0.35, 0, -0.1); }
    for (let i = 0; i < 3; i++) {
      const from = w.s(17, 4) + i * 0.18;
      if (c.t >= from && c.t < from + 0.6) s.twinkle.show(c.t - from, [[-0.6, 2.9, 1.5], [1.0, 2.1, 1.5], [-0.2, 4.3, 1.4]][i] as V3, 0.6);
    }
    s.stickers.pin("nothing", "NOTHING!", 0.2, 0.058, c.t - (w.s(17, 4) - 0.05), "#ffffff", "#14572a", "#2fbf5b");
  }, { to: on([-0.9, 2.4, 0.4], 13, 0.1), sfx: [["wind", w.s(17, 3) - at(17, 0) - 0.2, 0.9], ["ding", w.s(17, 4) - at(17, 0), 1.3], ["sparkle", w.s(17, 4) - at(17, 0) + 0.1]] });

  // ---- 15: look at your own toilet
  const pointer = (s: S, t: number, mood: Parameters<Person["face"]>[0]) => {
    s.you.show(-2.75, 1.7, 0.75).face(mood, { t });
    A.idle(s.you, t); A.point(s.you, "R", -1.75, -0.15);
  };
  list.push({
    at: at(18, 0), set: "show", env: "dentist", cam: on([-0.45, 2.5, 0], 21.5, 0.3, 0.09), to: on([-0.35, 2.3, 0], 19, 0.04, 0.08), fx: { dof: 0 },
    sfx: [["whoosh", 0], ["shimmer", w.s(18, 1) - at(18, 0), 0.9], ["ding", w.s(18, 4) - at(18, 0)]],
    run: (c, s) => {
      const grow = smooth(k01(c.t, w.s(18, 1) - 0.05, w.s(18, 4) + 0.2));
      s.show.glow(grow > 0 ? 0.75 + 0.25 * Math.sin(c.t * 9) : 0, grow);
      pointer(s, c.t, grow > 0.6 ? "awe" : "o");
      s.stickers.show("this", "THIS BIT", [1.55, 5.6, 1.2], 0.78, c.t - (w.s(18, 2) - 0.05), "#24161a", "#ffffff", "#ffd23f");
    },
  });
  list.push({
    at: at(18, 7), set: "show", env: "dentist", cam: on([-0.1, 1.7, 0.4], 13.5, -0.1, 0.1), to: on([-0.1, 1.6, 0.4], 12, -0.04, 0.09), fx: { dof: 0, flash: 0.35 },
    sfx: [["sting", 0, 0.45], ["sparkle", w.e(18, 8) - at(18, 7) + 0.05]],
    run: (c, s) => {
      s.show.glow(1, 1);
      s.stickers.pin("bend", "THE BEND", 0.21, 0.055, c.lt, "#24161a", "#ffffff", "#ffd23f");
      for (let i = 0; i < 3; i++) if (c.lt > i * 0.2 && c.lt < i * 0.2 + 0.6) s.twinkle.show(c.lt - i * 0.2, [[1.3, 1.9, 1.4], [-0.4, 1.7, 1.5], [-1.4, 0.7, 1.4]][i] as V3, 0.5);
    },
  });

  // ---- 16: 1775
  list.push({
    at: at(19, 0), set: "study", env: "sepia", cam: on([-1.3, 3.5, 0], 17.5, 0.18, 0.07), to: on([-1.3, 3.7, 0], 15.5, 0.1, 0.06), fx: { dof: 0, flash: 0.5 },
    sfx: [["swell", 0, 0.5], ["tick", 0.25, 1.3], ["tock", 0.75, 1.3], ["tick", 1.25, 1.3]],
    run: (c, s) => {
      s.shop.show(c.t);
      s.sandy.show(-1.6, 0.4, 0.2).face("smile", { t: c.t });
      A.idle(s.sandy, c.t);
      s.sandy.armR.rotation.set(-1.3, 0, -0.1);
      s.sandy.foreR.rotation.set(-0.55, 0, 0);
      s.stickers.pin("sandy", "ALEXANDER CUMMING", 0.195, 0.042, c.t - (w.s(19, 0) + 0.05), "#fff6e0", "#3c2814", "#7c5130");
    },
  });
  const press = Math.max(0.3, w.s(19, 4) - at(19, 2));
  list.push({
    at: at(19, 2), set: "study", env: "sepia", cam: on([0.1, 3.8, 0], 19.5, -0.08, 0.06), to: on([0.38, 3.8, 0], 17.8, -0.03, 0.05), fx: { dof: 0 },
    sfx: [["swish", 0.05, 1.2], ["stamp", press, 1.4], ["ding", press + 0.12, 0.8]],
    run: (c, s) => {
      s.shop.show(c.t);
      s.shop.unroll(smooth(k01(c.lt, 0.02, 0.5)));
      s.shop.seal.scale.setScalar(c.lt < press ? 0.01 : 1 + 0.8 * Math.max(0, 1 - (c.lt - press) / 0.16));
      s.sandy.show(-1.95, 0.6, 0.55).face(c.lt > press ? "grin" : "smile", { t: c.t });
      A.idle(s.sandy, c.t); A.point(s.sandy, "R", -1.7, -0.25);
      s.white.show(c.lt - press, [3.3, 2.7, 0.2], 1.6, 0.8);
      s.stickers.pin("sandy", "ALEXANDER CUMMING", 0.195, 0.042, c.t - (w.s(19, 0) + 0.05), "#fff6e0", "#3c2814", "#7c5130");
    },
  });

  // ---- 17: you built it
  const finished = (c: Ctx, s: S, o: { lid?: number } = {}) => {
    plumbed(s, { vent: 1, ...o });
    s.sew.show(c.t, true);
    airIn(s, c.t);
    gasFlow(s, s.drain, 1, s.drain.waterFace(FULL) + 0.09, c.t, { n: 7, speed: 0.35, size: 0.8, bounce: true });
  };
  add(at(20, 0), DAY, on([0.6, -0.6, 0], 24.5, 0.14), (c, s) => {
    finished(c, s);
    s.you.show(-2.3, 0.9, 0.3, Math.abs(Math.sin(c.t * 7)) * 0.55).face("laugh", { t: c.t });
    A.cheer(s.you, c.t);
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, -1, 1.5], 14, 13);
  }, { to: on([0.8, -1.8, 0], 28, 0.06), sfx: [["cheer", 0.02, 0.9], ["sparkle", 0.3]] });

  add(at(20, 5), DAY, on([0.8, -2.2, 0], 27.5, 0.04), (c, s) => {
    finished(c, s);
    s.you.show(-2.55, 0.9, 0.3).face("grin", { t: c.t });
    A.idle(s.you, c.t); thumbsUp(s.you);
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, -1, 1.5], 14, 13);
    s.stickers.show("sbend", "THE S-BEND", [0.9, -6.75, 3], 1.65, c.t - (w.s(20, 5) - 0.02), "#24161a", "#ffffff", "#ffd23f");
  }, { to: on([0.9, -2.2, 0], 25.5, 0.01), fx: { hideCaptions: true, flash: 0.3 }, sfx: [["boom", 0.02, 0.7], ["cheer", 0.05, 0.6]] });

  const up = w.s(21, 3) - 0.05;
  add(at(21, 1), DAY, on([0.55, 1.2, 0.3], 20.5, -0.07), (c, s) => {
    const open = smooth(k01(c.t, up, up + 0.22));
    finished(c, s, { lid: 0.02 + 0.98 * open });
    const spot = s.drain.at(s.drain.waterFace(FULL));
    s.blob.show([spot.x, FULL + 0.5 + Math.sin(c.t * 4) * 0.05, PIPE_Z + 0.55], "pout", { ring: true });
    s.blob.root.scale.setScalar(0.8);
    const walk = k01(c.t, at(21, 0), up - 0.15);
    s.bro.show(lerp(6.8, 2.1, walk), 0.9, walk < 1 ? -Math.PI / 2 : -0.7).face("o", { t: c.t });
    if (walk < 1) A.walk(s.bro, c.t, 1.5); else s.bro.armL.rotation.set(-1.4 - 0.6 * open, 0, 0.7);
    s.you.show(-2.5, 0.9, 0.35).face(open > 0.5 ? "smug" : "shocked", { t: c.t });
    A.idle(s.you, c.t);
  }, { to: on([0.55, 0.9, 0.3], 19.5, -0.03), sfx: [["whistle", 0.1, 1.2], ["steps", 0.05, 0.8], ["creak", up - at(21, 1)], ["pop", up - at(21, 1) + 0.2, 0.7]] });

  add(at(21, 5), DAY, on([0.05, 2.3, 0.4], 18, 0.09), (c, s) => {
    finished(c, s, { lid: 1 });
    s.bro.show(2.1, 0.9, -0.5).face("happy", { t: c.t });
    A.idle(s.bro, c.t); thumbsUp(s.bro);
    s.you.show(-2.3, 0.9, 0.4).face("laugh", { t: c.t });
    A.laughAt(s.you, c.t, -0.3);
  }, { to: on([0.05, 2.2, 0.4], 16.8, 0.05), sfx: [["ding", 0.05, 1.1], ["sparkle", 1.0, 0.8]] });

  return list;
}

// ---------------------------------------------------------------- the gauge and the opening title
function hud(t: number, w: Times): Hud {
  const marks: [number, number][] = [
    [0, 1], [w.s(0, 4), 0], [w.s(1, 1) + 0.3, 0.3], [w.s(1, 5), 0.45], [w.s(2, 2), 0.75], [w.s(2, 4), 1], [w.s(3, 2) + 0.15, 0.35],
    [w.s(4, 4), 0.95], [w.s(5, 1), 0.1], [w.s(7, 2), 0.9], [w.s(7, 7), 0.3], [w.s(8, 6), 1], [w.s(9, 6) + 0.3, 0.4], [w.s(10, 6), 0.8],
    [w.s(13, 5), 0], [w.s(14, 6), 0.9], [w.s(16, 4), 0],
  ];
  let i = 0;
  while (i + 1 < marks.length && marks[i + 1][0] <= t) i++;
  const [when, to] = marks[i], from = i ? marks[i - 1][1] : to;
  const value = lerp(from, to, smooth((t - when) / 0.45));
  const bump = from === to ? 0 : pulse(t - when, 0.35);
  const end = w.s(0, 4) + 0.35;
  return {
    meter: { label: "SMELL", value, bump },
    title: t < end + 0.25 ? { top: "WHY DOESN'T", bottom: "IT STINK?", alpha: 1 - clamp((t - end) / 0.25), scale: 1 + 0.06 * Math.max(0, 1 - t / 0.25) } : undefined,
  };
}

const video: VideoDef<S> = {
  id: "toilet",
  data,
  hot: ["doesn't it stink", "a sewer", "s-bend", "the bend", "1775", "congratulations", "the smell", "smell", "the dip", "the roof", "down", "up", "down again"],
  alarm: ["problem"],
  captionY: 0.715,
  build: build as unknown as (root: THREE.Group) => S,
  shots,
  hud,
};
export default video;
