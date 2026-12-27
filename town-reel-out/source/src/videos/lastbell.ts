// THE LAST BELL: "In this town, everybody quits their resolution on January second. Except me."
import * as THREE from "three";
import data from "../data/lastbell.json";
import { Shot, StageBase, Stickers, VideoDef, Times, Ctx, Cam } from "../engine/director";
import { group, V3, clamp, smooth, lerp, rng } from "../engine/kit";
import { toy, cloth, block } from "../engine/look";
import type { EnvName } from "../engine/atmos";
import { makeCast } from "../engine/cast";
import { townSquare, ROPE_X, ROPE_Z, bright } from "../engine/town";
import { livingRoom, dentistOffice, garden, grandpaRoom, yard, bedroom, calendarCard } from "../engine/rooms";
import { Snow, Fireworks, Burst, Shockwave, Puff, Twinkle } from "../engine/fx2";
import { Confetti } from "../engine/fx";
import { lollipop } from "../engine/props";
import * as A from "../engine/poses2";
import { Person } from "../engine/rig2";

type SetName = "square" | "living" | "dentist" | "garden" | "home" | "yard" | "bedroom";

function build(root: THREE.Group) {
  const sets = {} as Record<SetName, THREE.Group>;
  for (const k of ["square", "living", "dentist", "garden", "home", "yard", "bedroom"] as SetName[]) sets[k] = group(root);
  const square = townSquare(sets.square);
  livingRoom(sets.living);
  const dentistSet = dentistOffice(sets.dentist);
  const rosaGarden = garden(sets.garden);
  const home = grandpaRoom(sets.home);
  const back = yard(sets.yard);
  const bed = bedroom(sets.bedroom);

  const cast = makeCast(group(root));

  // effects and loose props shared by every place
  const fx = group(root);
  const snow = new Snow(850, [30, 20, 30]); fx.add(snow.root);
  const fireworks = new Fireworks(16); fx.add(fireworks.root);
  const shock = new Shockwave(); fx.add(shock.root);
  const puffSnow = new Puff("#f4f7ff"), puffSoil = new Puff("#7a4a2c", 60), puffDust = new Puff("#cfc6b8", 60), puffCandy = new Puff("#ff6f9f", 40), puffBrick = new Puff("#c46a4a", 34);
  for (const p of [puffSnow, puffSoil, puffDust, puffCandy, puffBrick]) fx.add(p.root);
  const twinkle = new Twinkle(); fx.add(twinkle.root);
  const confetti = new Confetti(300); fx.add(confetti.root);

  // the calendar page that falls on the square
  const page = group(fx);
  const sheet = document.createElement("canvas"); sheet.width = 512; sheet.height = 760;
  {
    const g = sheet.getContext("2d")!;
    g.fillStyle = "#fffaf0"; g.fillRect(0, 0, 512, 760);
    g.fillStyle = "#e0453f"; g.fillRect(0, 0, 512, 150);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ffffff"; g.font = "900 82px Nunito, sans-serif"; g.fillText("JANUARY", 256, 80);
    g.fillStyle = "#20222e"; g.font = "900 330px Nunito, sans-serif"; g.fillText("2", 256, 344);
    g.fillStyle = "#8a8f9e"; g.font = "900 60px Nunito, sans-serif"; g.fillText("SATURDAY", 256, 580);
    g.strokeStyle = "#c9c2b0"; g.lineWidth = 6; g.strokeRect(14, 164, 484, 582);
  }
  const art = new THREE.CanvasTexture(sheet); art.colorSpace = THREE.SRGBColorSpace; art.anisotropy = 8;
  const face = new THREE.MeshLambertMaterial({ map: art });
  const side = toy("#e8e0d0");
  const slab = new THREE.Mesh(new THREE.BoxGeometry(7.4, 11, 1.0), [side, side, side, side, face, side]);
  slab.castShadow = true; slab.receiveShadow = true; page.add(slab);
  for (const x of [-2.4, 2.4]) block(page, 0.34, 1.2, 1.16, toy("#3a3f55"), x, 5.5, 0, 0.14);

  // a folding chair for grandpa at the foot of the tower
  const chair = group(fx);
  block(chair, 2.0, 0.24, 1.8, cloth("#7a4a34"), 0, 0.95, 0, 0.1);
  block(chair, 2.0, 2.0, 0.24, cloth("#7a4a34"), 0, 2.1, -0.9, 0.1);
  for (const x of [-0.85, 0.85]) for (const z of [-0.75, 0.75]) block(chair, 0.16, 1.0, 0.16, toy("#4f3020"), x, 0.45, z, 0.05);

  // two hands, pinky linked: the promise
  const pinky = group(fx);
  const mitt = (dir: number, sleeve: string, skin: string) => {
    const g = group(pinky);
    const flesh = toy(skin), crease = toy("#b57650");
    block(g, 1.6, 0.9, 0.86, cloth(sleeve), dir * 2.05, 0.12, 0, 0.3);
    block(g, 0.3, 1.02, 0.98, cloth(sleeve), dir * 1.22, 0.12, 0, 0.12);
    block(g, 0.86, 0.94, 0.72, flesh, dir * 0.72, 0.14, 0, 0.3); // a closed fist
    for (const y of [0.26, 0.04]) block(g, 0.5, 0.028, 0.03, crease, dir * 0.6, y, 0.365, 0.01, false); // curled fingers
    const thumb = block(g, 0.7, 0.3, 0.34, flesh, dir * 0.64, 0.56, 0.26, 0.14);
    thumb.rotation.z = dir * 0.16;
    return g;
  };
  const left = mitt(-1, "#f5781c", "#f6cba4"), right = mitt(1, "#8a5a2a", "#e6a97c");
  // the two little fingers hooked through each other: one curls up, one curls down
  const hook = (g: THREE.Group, pts: [number, number, number][], skin: string) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.145, 16), toy(skin));
    m.castShadow = true; g.add(m);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), toy(skin)); tip.position.set(...pts[pts.length - 1]); g.add(tip);
  };
  hook(left, [[-0.5, -0.18, 0.18], [-0.12, -0.33, 0.3], [0.2, -0.27, 0.34], [0.22, 0.04, 0.3], [0.03, 0.14, 0.24]], "#f6cba4");
  hook(right, [[0.5, 0.0, 0.36], [0.12, 0.02, 0.46], [-0.17, -0.12, 0.46], [-0.13, -0.42, 0.36], [0.07, -0.5, 0.28]], "#e6a97c");

  // cobwebs on the silent bell
  const webPts: THREE.Vector3[] = [];
  const corner = (cx: number, cy: number, cz: number, from: number, to: number, size: number) => {
    const spokes = 6, at = (i: number, r: number) => { const a = from + ((to - from) * i) / (spokes - 1); return new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz); };
    for (let i = 0; i < spokes; i++) webPts.push(at(i, 0), at(i, size * (1 + (i % 2) * 0.14)));
    for (let k = 1; k <= 5; k++) for (let i = 0; i < spokes - 1; i++) {
      const r = (size * k) / 5.4, mid = at(i, r).add(at(i + 1, r)).multiplyScalar(0.5).lerp(at(i, 0), 0.13);
      webPts.push(at(i, r), mid, mid, at(i + 1, r));
    }
  };
  corner(2.95, 22.45, -9.0, Math.PI, Math.PI * 1.5, 2.3);
  corner(-2.95, 22.45, -9.0, Math.PI * 1.5, Math.PI * 2, 1.4);
  const web = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(webPts), new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.75 }));
  fx.add(web);

  // a thrown lollipop, a water stream and a tape measure
  const thrown = group(fx); lollipop(thrown, 0.9);
  const water = group(fx);
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), bright("#9fe2ff", 1.15)); water.add(m); }
  const tape = group(fx);
  block(tape, 0.22, 4.3, 0.12, toy("#ffd23f", { emissive: "#6a4f00" }), 0, 2.15, 0, 0.04);
  for (let i = 0; i <= 12; i++) block(tape, i % 4 ? 0.34 : 0.66, 0.08, 0.14, toy("#2a2228"), i % 4 ? 0.04 : 0.2, 0.05 + i * 0.35, 0.02, 0.02, false);

  const stickers = new Stickers();
  const homeGloves = home.gloves.position.clone();
  return {
    sets, cast: cast.all, stickers, ...cast, square, dentistSet, rosaGarden, home, back, bed,
    snow, fireworks, shock, puffSnow, puffSoil, puffDust, puffCandy, puffBrick, twinkle, confetti, page, chair, pinky, web, thrown, water, tape,
    clear() {
      for (const o of [snow.root, fireworks.root, confetti.root, page, chair, pinky, web, thrown, water, tape]) o.visible = false;
      // every frame must stand on its own: put loose props back where they were built
      for (const o of [page, chair, pinky, web, thrown, water, tape, ...pinky.children]) { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); }
      shock.hide(); twinkle.root.visible = false;
      for (const p of [puffSnow, puffSoil, puffDust, puffCandy, puffBrick]) p.root.visible = false;
      square.tower.setTime(11, 59, 0); square.tower.swing(0); square.tower.rope.rotation.set(0, 0, 0); square.tower.rope.visible = true;
      square.lit(true); square.happy.visible = true;
      rosaGarden.season("winter"); rosaGarden.blooms.forEach((b) => b.scale.setScalar(1)); rosaGarden.big.scale.setScalar(1);
      back.season("winter"); back.rope.rotation.set(0, 0, 0); back.rope.visible = true;
      dentistSet.pile.visible = true; dentistSet.sign.visible = true;
      home.gloves.visible = true; home.gloves.position.copy(homeGloves);
    },
  };
}
type S = StageBase & ReturnType<typeof build>;

// ---------------- framing helpers ----------------
/** Camera looking at a point from distance d; the point sits `high` of the frame above the middle. */
function on(pt: V3, d: number, o: { yaw?: number; rise?: number; fov?: number; high?: number; x?: number } = {}): Cam {
  const fov = o.fov ?? 34, H = 2 * d * Math.tan((fov * Math.PI) / 360), yaw = o.yaw ?? 0;
  return { p: [pt[0] + Math.sin(yaw) * d + (o.x ?? 0), pt[1] + (o.rise ?? 0), pt[2] + Math.cos(yaw) * d], t: [pt[0] + (o.x ?? 0), pt[1] - (o.high ?? 0.12) * H, pt[2]], fov };
}
const cam = (p: V3, t: V3, fov = 38): Cam => ({ p, t, fov });
/** Height of someone's face above the ground they stand on. */
const fy = (p: Person, ground = 0) => ground + (3.9 + 0.75 * (p.look.head ?? 1)) * p.size;

/** Where neighbours stand in the square: x, z, turn. */
const SPOTS: [number, number, number][] = [
  [-3.9, -1.2, 0.3], [-1.3, -3.2, 0.1], [1.4, -3.4, -0.1], [-3.0, -4.0, 0.25], [3.1, -4.2, -0.25], [-5.2, -3.6, 0.4], [5.1, -3.9, -0.4], [-2.0, -5.8, 0.1],
  [0.2, -6.0, 0], [2.3, -5.9, -0.1], [-6.4, -1.0, 0.55], [6.3, -1.4, -0.55], [-4.2, -6.0, 0.25], [4.4, -6.2, -0.25], [-7.2, -4.6, 0.6], [7.2, -4.8, -0.6],
];

/** Fireworks popping behind the tower, one every `every` seconds. */
function sky(t: number, o: { every?: number; seed?: number; y?: number; z?: number; spread?: number; r?: number; x?: number } = {}): Burst[] {
  const every = o.every ?? 0.42, cols = ["#ff5f8f", "#ffd24a", "#4fd1ff", "#7dff9b", "#c58cff", "#ff8a3d"], out: Burst[] = [];
  for (let i = Math.floor((t - 1.8) / every); i <= Math.floor((t + 0.5) / every); i++) {
    const r = rng(((i + 1000) * 97 + (o.seed ?? 1) * 7919) >>> 0);
    r();
    out.push({ at: i * every, p: [(o.x ?? 0) + (r() - 0.5) * (o.spread ?? 34), (o.y ?? 24) + (r() - 0.5) * 10, (o.z ?? -30) - r() * 8], color: cols[Math.floor(r() * cols.length)], r: (o.r ?? 6) * (0.8 + r() * 0.45) });
  }
  return out;
}
const boom = (s: S, t: number, list: Burst[]) => { s.fireworks.root.visible = true; s.fireworks.show(t, list); };
const flakes = (s: S, t: number, c: V3 = [0, 0, 0], amount = 0.7) => { s.snow.root.visible = true; s.snow.update(t, c, amount, s.stickers.view?.p); };

function shots(w: Times): Shot<S>[] {
  const list: Shot<S>[] = [];
  type More = Omit<Shot<S>, "at" | "set" | "env" | "cam" | "run">;
  const add = (at: number, set: SetName, env: EnvName, c: Cam, run: (c: Ctx, s: S) => void, o: More = {}) => list.push({ at, set, env, cam: c, run, ...o });

  // ---- shared staging ----
  const beatsBy = (l: number, t: number) => w.beats(l).filter((b) => t >= b - 1e-3).length;
  /** 0, 1, 2 ... stepping on every shout, for one move per "huss" */
  const stepOn = (l: number, t: number) => Math.max(0, beatsBy(l, t) - 1) + smooth(clamp(w.since(l, t) / 0.17));
  const huss = (p: Person, l: number, t: number) => p.face("huss", { open: w.since(l, t) < 0.14 ? 1 : 0.2 });
  const gloves = (p: Person) => p.use("gloveL").use("gloveR");
  /** on the tower rope, facing the square; h = height of the feet */
  const onTower = (p: Person, h: number, ph: number, lotus = false) => {
    p.show(ROPE_X, ROPE_Z - 0.86, 0, h);
    (lotus ? A.lotusClimb : A.climb)(p, ph);
  };
  const onTree = (p: Person, h: number, ph: number, lotus = false) => {
    p.show(0, -0.86, 0, h);
    (lotus ? A.lotusClimb : A.climb)(p, ph);
  };

  /** the neighbours in their places; each(person, index) acts them */
  const crowd = (s: S, t: number, each: (p: Person, i: number) => void, o: { party?: boolean; n?: number; push?: number } = {}) => {
    s.town.forEach((p, i) => {
      if (i >= (o.n ?? 16)) return;
      const [x, z, ry] = SPOTS[i];
      p.show(x * (1 + (o.push ?? 0)), z, ry);
      A.idle(p, t);
      if (o.party && i % 2 === 0) p.use("year");
      each(p, i);
    });
  };
  /** Benny, the dentist and Rosa in the front row */
  const friends = (s: S, t: number, each: (p: Person, i: number) => void, spots: [number, number, number][] = [[-2.1, -0.7, 0.2], [2.0, -0.9, -0.2], [3.9, -2.0, -0.35]]) => {
    [s.benny, s.dentist, s.rosa].forEach((p, i) => {
      const [x, z, ry] = spots[i];
      p.show(x, z, ry);
      A.idle(p, t);
      if (p === s.dentist) p.use("mirror");
      each(p, i);
    });
  };
  const holdUp = (p: Person, t: number) => { p.armR.rotation.set(-2.7 + Math.sin(t * 9 + p.phase) * 0.16, 0, 0.25); p.foreR.rotation.x = -0.2; };

  // ================= HOOK =================
  const hookCrowd = (s: S, t: number, dropped: number) => {
    const k = dropped < 0 ? 0 : dropped;
    const fall = (p: Person, name: string) => {
      const item = p.extra[name];
      if (!item) return;
      p.use(name);
      if (dropped >= 0) { item.position.y -= Math.min(2.3 / p.size, k * k * 34); item.rotation.z = Math.min(1.5, k * 7) * (p.phase > 3 ? 1 : -1); }
    };
    const act = (p: Person) => {
      if (dropped < 0) { holdUp(p, t); p.face(p.phase > 3 ? "grin" : "happy", { t }); p.body.position.y = Math.abs(Math.sin(t * 8 + p.phase)) * 0.2; }
      else { A.slump(p, smooth(k / 0.3)); p.face(k < 0.12 ? "o" : p.phase > 3 ? "blank" : "sad"); }
    };
    crowd(s, t, (p) => { act(p); fall(p, "item"); }, { n: 14, party: true });
    friends(s, t, (p) => { act(p); fall(p, p === s.benny ? "weight" : p === s.dentist ? "lolly" : "can"); });
  };
  add(0, "square", "nye", cam([4.5, 13, 30], [0, 8.0, -6], 40), (c, s) => {
    s.hero.show(0, 2.6, 0); A.idle(s.hero, c.t); s.hero.face("determined", { t: c.t });
    hookCrowd(s, c.t, -1);
    boom(s, c.t, sky(c.t, { every: 0.3, y: 27, spread: 30 }));
    flakes(s, c.t, [0, 0, 2]);
  }, { to: cam([0.5, 5.0, 13.6], [0, 3.6, 0], 38), ease: "out", sfx: [["whoosh", 0, 0.8], ["crowd", 0.1, 0.5]], fx: { dof: 5, sharp: [0, 3.5, 2.6] } });

  add(w.s(0, 3), "square", "nye", cam([-1.6, 4.0, 11.6], [0.0, 3.3, -0.6], 40), (c, s) => {
    s.hero.show(0, 2.6, 0); A.idle(s.hero, c.t); s.hero.face("neutral", { t: c.t, lookX: c.lt > 0.25 ? -1 : 1 });
    hookCrowd(s, c.t, c.lt);
    flakes(s, c.t, [0, 0, 2]);
  }, { to: cam([-1.2, 3.5, 10.8], [0.0, 3.1, -0.6], 40), sfx: [["powerdown", 0, 0.9], ["thud", 0.24, 1.3], ["thud", 0.34, 0.9]], fx: { shake: 0.012, sharp: [0, 3.5, 2.6] } });

  add(w.s(0, 7), "square", "jan2", cam([0.3, 5.6, 14.5], [0, 4.2, -1], 40), (c, s) => {
    s.hero.show(0, 2.6, 0); A.idle(s.hero, c.t); s.hero.face("pout", { t: c.t });
    hookCrowd(s, c.t, 3);
    crowd(s, c.t, (p, i) => { A.walk(p, c.t, 0.5); A.slump(p); p.root.rotation.y = (i % 2 ? 1 : -1) * (Math.PI / 2); p.root.position.x += (i % 2 ? 1 : -1) * c.lt * 1.4; p.face("blank"); }, { n: 14 });
    s.stickers.card("jan2", 512, 588, calendarCard("JANUARY", "2"), 0.5, 0.2, 0.2, c.lt - 0.04, -0.08);
  }, { sfx: [["buzz", 0.02, 0.8], ["thud", 0.02, 1.0]], fx: { sat: 0.55, vignette: 0.5 } });

  add(w.s(1), "square", "nye", on([0, fy(s0.hero), 2.6], 6.4, { rise: -0.5, fov: 32, high: 0.1 }), (c, s) => {
    s.hero.show(0, 2.6, 0); A.idle(s.hero, c.t); s.hero.face(c.lt > 0.2 ? "smug" : "determined");
    crowd(s, c.t, (p) => { A.slump(p); p.face("blank"); }, { n: 10, push: 0.15 });
    boom(s, c.t, sky(c.t, { every: 0.35, y: 17, z: -36, spread: 26 }));
    flakes(s, c.t, [0, 0, 2]);
    s.twinkle.show(c.lt - 0.18, [0.75, 4.55, 3.4], 0.5);
  }, { to: on([0, fy(s0.hero), 2.6], 5.6, { rise: -0.5, fov: 32, high: 0.1 }), ease: "out", sfx: [["shing", 0.14, 0.9]], fx: { flash: 0.5, sat: 1.18 } });

  // ================= CHANT: a glimpse of the climb =================
  const climbShot = (l: number, c: Ctx, s: S, base: number, rise: number) => {
    const n = stepOn(l, c.t);
    onTower(s.hero, base + n * rise, n);
    gloves(s.hero);
    huss(s.hero, l, c.t);
    s.square.tower.rope.rotation.z = Math.sin(c.t * 9) * 0.004;
    flakes(s, c.t, [2, base, -6]);
  };
  const b2 = w.beats(2);
  add(b2[0], "square", "nye", cam([-0.6, 4.2, 1.6], [1.9, 9.0, -8], 42), (c, s) => {
    climbShot(2, c, s, 4.6, 0.55);
    crowd(s, c.t, (p) => p.face("o"), { n: 9 });
    boom(s, c.t, sky(c.t, { y: 28, seed: 3 }));
  }, { sfx: [["shout_hit", 0, 0.8]], fx: { flash: 0.3, shake: 0.03, glow: { p: [2, 9, -4], color: "#ffd9a0", i: 26 } } });
  add(b2[2], "square", "nye", on([ROPE_X, 9.3, ROPE_Z - 0.86], 8.0, { yaw: -0.85, rise: 0.6, high: 0.04 }), (c, s) => {
    climbShot(2, c, s, 4.6, 0.55);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.035, glow: { p: [3, 10, -5], color: "#ffd9a0", i: 18 } } });
  add(b2[3], "square", "nye", cam([13.5, 9.5, 3.5], [0.6, 10.2, -9], 40), (c, s) => {
    climbShot(2, c, s, 5.0, 0.6);
    crowd(s, c.t, (p) => { p.head.rotation.x = -0.35; p.face("awe"); });
    friends(s, c.t, (p) => { p.head.rotation.x = -0.35; p.face("o"); });
    boom(s, c.t, sky(c.t, { y: 22, seed: 5, z: -34, x: -8 }));
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.035 } });

  // ================= THE TOWN MAKES PROMISES =================
  add(w.s(3), "square", "nye", cam([-2.2, 11.8, 6.2], [0, 14.1, -9.25], 30), (c, s) => {
    const k = clamp((c.t - w.s(3)) / (w.s(3, 4) - w.s(3)));
    s.square.tower.setTime(11, 59, 55 + Math.min(5, Math.floor(k * 6))); s.square.happy.visible = false;
    boom(s, c.t, k >= 1 ? sky(c.t, { every: 0.2, y: 20, z: -22, seed: 11, spread: 22, r: 5 }) : []);
    flakes(s, c.t, [0, 8, -6], 0.4);
  }, { to: cam([-1.4, 12.4, 3.8], [0, 14.1, -9.25], 30), sfx: [["tick", 0, 1], ["tock", 0.25, 1], ["tick", 0.5, 1], ["bong", 0.74, 1.4]], fx: { dof: 6 } });

  add(w.s(3, 4), "square", "nye", cam([0.6, 4.6, 15.5], [0, 6.2, -2], 44), (c, s) => {
    s.square.tower.setTime(12, 0, c.lt);
    s.hero.show(0.2, 2.2, 0); A.cheer(s.hero, c.t); s.hero.face("happy");
    crowd(s, c.t, (p) => { A.cheer(p, c.t); p.face(p.phase > 3 ? "laugh" : "happy"); }, { party: true });
    friends(s, c.t, (p) => { A.cheer(p, c.t + 0.3); p.face("happy"); });
    boom(s, c.t, sky(c.t, { every: 0.22, y: 17, z: -18, spread: 24, seed: 2 }));
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 1, 0], 16, 12);
  }, { sfx: [["cheer", 0, 0.7], ["pop", 0.05, 0.8], ["pop", 0.3, 0.8], ["boom", 0.1, 0.5]], fx: { flash: 0.45, sat: 1.2, dof: 4 } });

  add(w.s(3, 7), "square", "nye", cam([0, 5.0, 13.0], [0, 4.05, -1.2], 36), (c, s) => {
    const k = smooth(c.lt / 0.22);
    crowd(s, c.t, (p) => { A.oath(p, k); p.face("determined"); }, { party: true, n: 10 });
    friends(s, c.t, (p) => { A.oath(p, k); p.face("determined", { t: c.t }); }, [[-2.15, 0.2, 0.14], [0.05, -0.9, 0], [2.15, 0.1, -0.16]]);
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 0, -1], 15, 10);
    flakes(s, c.t, [0, 0, 0], 0.4);
  }, { sfx: [["swish_air", 0, 0.9], ["ding", 0.12, 0.6]] });

  // ---- Benny
  add(w.s(4), "square", "nye", on([0, 4.33, 1.4], 12, { high: 0.12 }), (c, s) => {
    s.benny.show(0, 1.4, 0); A.idle(s.benny, c.t);
    A.flex(s.benny, smooth(c.lt / 0.2)); s.benny.body.position.y += c.lt > 0.3 ? Math.abs(Math.sin(c.t * 10)) * 0.06 : 0;
    s.benny.face(c.lt > 0.35 ? "smug" : "grin", { t: c.t });
    crowd(s, c.t, (p) => { p.face("smile"); }, { n: 8, party: true, push: 0.2 });
    s.stickers.show("benny", "BENNY", [0, 6.35, 1.4], 0.62, c.t - w.s(4, 3), "#ffffff", "#1a1030", "#7b52cc");
    flakes(s, c.t, [0, 0, 1], 0.5);
  }, { sfx: [["pop", 0.02, 0.9], ["ding", 0.44, 0.7]] });
  add(w.s(4, 4), "square", "nye", on([0, 4.3, 1.4], 7.2, { yaw: -0.42, high: 0.06 }), (c, s) => {
    s.benny.show(0, 1.4, -0.15); A.idle(s.benny, c.t);
    const curl = 0.5 - 0.5 * Math.cos(c.lt * 11);
    s.benny.armR.rotation.set(-0.35, 0, 0.3); s.benny.foreR.rotation.x = -0.6 - curl * 1.7;
    A.point(s.benny, "L", -0.3, -0.3);
    s.benny.use("weight");
    s.benny.face(c.t > w.s(4, 5) ? "grin" : "strain");
    crowd(s, c.t, () => {}, { n: 6, push: 0.3 });
    flakes(s, c.t, [0, 0, 1], 0.5);
    s.twinkle.show(c.t - w.s(4, 5), [0.6, 2.6, 2.6], 0.9);
  }, { sfx: [["shing", 0.4, 0.9]] });

  // ---- the dentist
  add(w.s(5), "dentist", "dentist", on([1.2, fy(s0.dentist), 0.8], 10.4, { yaw: 0.12, high: 0.16, x: 0.3 }), (c, s) => {
    s.dentistSet.pile.visible = false;
    s.dentist.show(0.9, 0.8, -0.05); A.idle(s.dentist, c.t); s.dentist.use("mirror").use("lolly");
    s.dentist.armR.rotation.set(-1.5, 0, -0.12); s.dentist.foreR.rotation.x = -0.55;
    s.dentist.armL.rotation.set(-0.6, 0, 0.35); s.dentist.foreL.rotation.set(-1.35, 0, 0.6);
    s.dentist.face("determined", { t: c.t });
  }, { sfx: [["pop", 0.03, 0.7]] });
  add(w.s(5, 3), "dentist", "dentist", on([0.9, fy(s0.dentist), 0.8], 9.2, { yaw: -0.12, high: 0.14, x: 0.35 }), (c, s) => {
    s.dentistSet.pile.visible = false;
    s.dentist.show(0.9, 0.8, 0.05); A.idle(s.dentist, c.t); s.dentist.use("mirror");
    const k = clamp(c.lt / 0.55);
    s.dentist.armR.rotation.set(-1.4 - 1.5 * smooth(c.lt / 0.14), 0, 0.3);
    s.dentist.armL.rotation.set(-0.6, 0, 0.35); s.dentist.foreL.rotation.set(-1.35, 0, 0.6);
    s.dentist.face(c.lt > 0.2 ? "smug" : "strain"); A.nod(s.dentist, c.t);
    s.thrown.visible = c.lt < 0.7;
    s.thrown.position.set(lerp(1.9, 4.4, k), 6.2 + Math.sin(k * Math.PI) * 1.3 - k * 3.4, 0.8 - k * 2.5);
    s.thrown.rotation.z = c.lt * 14;
  }, { sfx: [["swish_air", 0.05, 1.2], ["thud", 0.55, 0.6]] });

  // ---- Miss Rosa
  const fiddle = (s: S, t: number, x: number, z: number, ry: number) => {
    s.rosa.show(x, z, ry); A.idle(s.rosa, t); s.rosa.use("violin").use("bow");
    const saw = Math.sin(t * 12);
    s.rosa.armL.rotation.set(-1.7, 0, -0.12); s.rosa.foreL.rotation.x = -0.62;
    s.rosa.armR.rotation.set(-1.05, 0, -0.35 - saw * 0.14); s.rosa.foreR.rotation.set(-0.85, 0, -0.45 - saw * 0.35);
    s.rosa.head.rotation.z = 0.16;
  };
  const notes = (s: S, t: number, c0: V3) => {
    for (let i = 0; i < 4; i++) {
      const k = (t * 1.1 + i * 0.27) % 1;
      s.stickers.show("note" + i, i % 2 ? "♪" : "♫", [c0[0] + (i % 2 ? 1 : -1) * (0.9 + k * 0.7), c0[1] + k * 1.8, c0[2]], 0.55 * (1 - k * 0.3), k, ["#ffe066", "#8ff0ff", "#ff9ec4", "#b7ff8a"][i]);
    }
  };
  add(w.s(6), "garden", "winter", on([0.2, fy(s0.rosa), 1.4], 9.4, { yaw: 0.2, high: 0.12 }), (c, s) => {
    fiddle(s, c.t, 0.2, 1.4, 0.15); s.rosa.face("happy", { t: c.t });
    notes(s, c.t, [0.2, 4.8, 2.0]);
    flakes(s, c.t, [0, 0, 1], 0.45);
    s.stickers.show("rosa", "MISS ROSA", [0.2, 6.75, 1.4], 0.52, c.t - w.s(6, 1), "#ffffff", "#2a0f20", "#c94e78");
  }, { sfx: [["sparkle", 0.05, 0.7], ["scratch", 0.55, 0.7]] });
  add(w.s(6, 3), "garden", "winter", on([0.2, fy(s0.rosa), 1.4], 6.0, { yaw: -0.28, high: 0.08 }), (c, s) => {
    fiddle(s, c.t, 0.2, 1.4, 0.0); s.rosa.face("bliss");
    notes(s, c.t, [0.2, 4.4, 2.0]);
    flakes(s, c.t, [0, 0, 1], 0.45);
  }, { sfx: [["scratch", 0.05, 0.6], ["scratch", 0.45, 0.5]] });

  /** send a neighbour out to the sides of the square */
  const aside = (p: Person, i: number) => { const [x, z] = SPOTS[i]; p.root.position.set((x < 0 ? -1 : 1) * (4.3 + Math.abs(x) * 0.4), 0, z); };

  // ================= JANUARY SECOND =================
  const landing = w.s(7, 2);
  add(w.s(7), "square", "jan2", cam([0.4, 2.2, 17.5], [0, 7.4, -4], 46), (c, s) => {
    const k = clamp((c.t - (landing - 0.4)) / 0.4);
    s.page.visible = true; s.page.position.set(0, lerp(36, 5.5, k * k), -3.4); s.page.rotation.z = (1 - k) * 0.25;
    s.hero.show(-2.5, 4.2, 0.3); A.idle(s.hero, c.t); s.hero.face("worried"); s.hero.head.rotation.x = -0.2;
    const up = (p: Person) => { p.head.rotation.x = -0.34; p.face("worried"); if (c.t > landing) { p.body.position.y = Math.max(0, Math.sin((c.t - landing) * 14)) * 0.45 * Math.max(0, 1 - (c.t - landing) * 2.5); p.face("shocked"); } };
    crowd(s, c.t, (p, i) => { up(p); aside(p, i); });
    friends(s, c.t, up, [[-4.1, 1.6, 0.45], [4.0, 1.2, -0.45], [5.4, -0.6, -0.55]]);
    s.puffSnow.show(c.t - landing, [-2.5, 0.4, -2.6], 5, 2.5);
    s.puffDust.show(c.t - landing, [2.5, 0.4, -2.6], 5, 2.5);
  }, { sfx: [["riser", -0.1, 0.8], ["boom", 0.49, 1.6], ["sting", 0.49, 0.7]], fx: { sat: 0.6, shake: 0.02, vignette: 0.5 } });
  add(w.s(7, 2) + 0.14, "square", "jan2", cam([1.4, 3.0, 13.4], [0.1, 5.3, -2], 40), (c, s) => {
    s.page.visible = true; s.page.position.set(0, 5.5, -3.4);
    const look = (p: Person) => { p.head.rotation.x = -0.1; p.face(p === s.benny ? "nervous" : p === s.dentist ? "shocked" : "worried"); A.slump(p, smooth(c.lt / 0.7) * 0.6); };
    friends(s, c.t, look, [[-2.05, 1.2, 0.22], [2.1, 1.3, -0.22], [3.9, -0.4, -0.4]]);
    s.puffDust.show(c.lt + 0.25, [0, 0.4, -3.8], 6, 2);
  }, { to: cam([1.0, 3.0, 12.4], [0.1, 5.2, -2], 40), sfx: [["gasp", 0.05, 0.9]], fx: { sat: 0.5, vignette: 0.55, shake: 0.008 } });

  // ---- what January second does
  const couch = (s: S, t: number, abs: boolean) => {
    s.benny.show(0, -2.65, 0); A.sit(s.benny);
    s.benny.head.rotation.z = Math.sin(t * 2.2) * 0.05;
    s.benny.armR.rotation.set(-1.0, 0, -0.1); s.benny.foreR.rotation.x = -1.5; s.benny.use("slice");
    s.benny.armL.rotation.set(-0.4, 0, -0.5); s.benny.foreL.rotation.x = -0.4;
    if (abs) s.benny.use("pizza");
  };
  add(w.s(8), "living", "living", cam([0.6, 4.6, 9.2], [0, 3.2, -2.6], 36), (c, s) => {
    const poof = w.s(8, 2);
    couch(s, c.t, c.t >= poof);
    s.benny.face(c.t < poof ? "soft" : "chew", { open: Math.sin(c.t * 16) * 0.5 + 0.5 });
    s.puffCandy.show(c.t - poof, [0, 2.2, -1.7], 1.6, 1.2);
    s.twinkle.show(c.t - poof, [0, 2.1, -1.5], 1.4);
  }, { to: cam([0.4, 4.3, 8.2], [0, 3.1, -2.6], 36), sfx: [["pop", 0.43, 1.2], ["sparkle", 0.45, 0.8]] });
  add(w.s(8, 4), "living", "living", cam([0.35, 3.1, 7.0], [0, 2.75, -2.1], 30), (c, s) => {
    couch(s, c.t, true);
    s.benny.face("bliss");
    s.benny.armR.rotation.set(-0.5, 0, 0.5); s.benny.armL.rotation.set(-0.4, 0, -0.55);
    s.twinkle.show(c.lt - 0.1, [0.5, 2.6, -1.5], 0.6);
  }, { to: cam([0.2, 3.0, 6.0], [0, 2.75, -2.1], 30), sfx: [["shing", 0.08, 1.0]], fx: { dof: 9, flash: 0.2 } });

  add(w.s(9), "dentist", "dentist", cam([0.4, 6.0, 14.5], [0.2, 2.6, -0.7], 36), (c, s) => {
    if (c.lt > 0.25) s.puffCandy.show(c.lt - 0.25, [0.9, 3.0, -0.4], 0.8, 1);
  }, { to: cam([0.3, 5.6, 12.6], [0.2, 2.6, -0.7], 36), sfx: [["click", 0.25, 1], ["click", 0.34, 0.8]] });
  add(w.s(9, 2), "dentist", "dentist", cam([0.5, 5.4, 9.6], [0.2, 3.5, -0.7], 34), (c, s) => {
    s.dentistSet.sign.visible = false;
    const rise = c.lt < 0.24 ? Math.min(1.08, c.lt / 0.2) : 1;
    s.dentist.show(0.2, -0.7, 0, lerp(-4.6, -0.75, rise)); s.dentist.use("mirror").use("lolly");
    s.dentist.shadow.visible = false;
    s.dentist.armR.rotation.set(-2.5 + Math.sin(c.t * 7) * 0.18, 0, 0.5); s.dentist.armL.rotation.set(-2.4 - Math.sin(c.t * 7) * 0.18, 0, -0.55);
    s.dentist.head.rotation.z = Math.sin(c.t * 5) * 0.1;
    s.dentist.face("bliss");
    s.puffCandy.show(c.lt - 0.03, [0.2, 3.2, -0.4], 3.4, 3.2);
  }, { sfx: [["pop", 0, 1.4], ["sparkle", 0.1, 0.8]], fx: { flash: 0.25 } });

  add(w.s(10), "garden", "winter", cam([1.2, 5.2, 11.0], [-0.85, 3.25, 0], 36), (c, s) => {
    s.rosa.show(-2.15, -0.25, 0.8); A.idle(s.rosa, c.t); s.rosa.use("can");
    s.rosa.armR.rotation.set(-1.45, 0, -0.1); s.rosa.foreR.rotation.x = -0.35;
    s.rosa.armL.rotation.set(-0.5, 0, 0.3); s.rosa.foreL.rotation.x = -1.2;
    s.rosa.head.rotation.x = 0.16; s.rosa.face("happy", { t: c.t });
    s.water.visible = true;
    const from = new THREE.Vector3(-0.55, 3.55, 0.15), to = new THREE.Vector3(0.05, 2.85, 0.3);
    s.water.children.forEach((m, i) => { const k = (c.t * 1.9 + i / 14) % 1; m.position.lerpVectors(from, to, k); m.position.y += Math.sin(k * Math.PI) * 0.35 - k * k * 0.2; });
    flakes(s, c.t, [0, 0, 1], 0.45);
  }, { to: cam([0.9, 5.0, 10.0], [-0.75, 3.2, 0], 36), sfx: [["splash", 0.1, 0.6]] });
  add(w.s(10, 4), "garden", "winter", cam([0.35, 4.7, 6.6], [0, 3.15, 0.1], 32), (c, s) => {
    s.rosaGarden.blooms.forEach((b, i) => { const k = clamp((c.lt - i * 0.035) / 0.22); b.scale.setScalar(Math.max(0.01, k < 1 ? k * (1.6 - 0.6 * k) : 1)); b.rotation.x = Math.sin(c.t * 3 + i) * 0.06; });
    flakes(s, c.t, [0, 0, 1], 0.3);
    s.twinkle.show(c.lt - 0.35, [0.45, 3.9, 0.8], 0.8);
  }, { to: cam([0.2, 4.6, 5.7], [0, 3.2, 0.1], 32), sfx: [["pop", 0.02, 0.6], ["pop", 0.12, 0.6], ["pop", 0.22, 0.7], ["sparkle", 0.35, 0.9]], fx: { dof: 12, sharp: [0, 3.2, 0.2] } });

  // ================= BUT NOT ME =================
  add(w.s(11), "square", "nye", on([0, fy(s0.hero), 2.6], 5.6, { rise: -1.1, yaw: -0.18, fov: 34, high: 0.1 }), (c, s) => {
    s.hero.show(0, 2.6, -0.08); A.idle(s.hero, c.t); s.hero.face("glare");
    flakes(s, c.t, [0, 0, 2]);
    boom(s, c.t, sky(c.t, { every: 0.5, y: 20, z: -34, seed: 8 }));
  }, { to: on([0, fy(s0.hero), 2.6], 4.6, { rise: -0.9, yaw: -0.12, fov: 34, high: 0.1 }), ease: "out", sfx: [["sub", 0, 1.6], ["whoosh", 0, 0.7]], fx: { flash: 0.4, vignette: 0.55 } });

  // ================= THE PROMISE =================
  const fireside = (c: Ctx, s: S) => { s.home.animate(c.t); };
  const seated = (s: S, t: number, mood: Parameters<Person["face"]>[0] = "soft") => {
    s.grandpa.show(1.7, -1.75, -0.18); A.sit(s.grandpa, 0.62); s.grandpa.use("iceL").use("iceR");
    s.grandpa.head.rotation.z = Math.sin(t * 1.4) * 0.03;
    s.grandpa.face(mood, { t });
  };
  const fire = { p: [-1.9, 1.6, -3.0] as V3, color: "#ff8a30", i: 24, reach: 22 };
  add(w.s(12), "home", "cozy", cam([-0.4, 5.7, 12.4], [0.6, 3.35, -1.4], 38), (c, s) => {
    fireside(c, s);
    seated(s, c.t);
    s.hero.show(-0.45, -0.3, 0.62); A.idle(s.hero, c.t); s.hero.face("smile", { t: c.t, lookX: 0.5 });
  }, { to: cam([-0.3, 5.3, 11.0], [0.6, 3.35, -1.4], 38), sfx: [["shimmer", 0, 0.7]], fx: { glow: fire, flash: 0.35 } });
  add(w.s(12, 2), "home", "cozy", cam([0.25, 3.5, 8.4], [0, 3.02, 1.0], 30), (c, s) => {
    fireside(c, s);
    s.pinky.visible = true; s.pinky.position.set(0, 3.0, 1.0);
    const k = smooth(c.lt / 0.3);
    s.pinky.children[0].position.x = -(1 - k) * 0.9; s.pinky.children[1].position.x = (1 - k) * 0.9;
    s.pinky.position.y = 3.0 + (c.lt > 0.34 ? Math.sin((c.lt - 0.34) * 17) * 0.09 * Math.max(0, 1 - (c.lt - 0.34) * 2) : 0);
    s.twinkle.show(c.lt - 0.3, [0, 3.05, 1.5], 0.95);
  }, { sfx: [["ding", 0.3, 0.9], ["sparkle", 0.32, 0.7]], fx: { glow: fire, dof: 14, sharp: [0, 3.0, 1.0] } });

  // ---- fifty years
  add(w.s(13), "square", "sepia", cam([3.8, 20.3, 1.4], [1.0, 19.8, -10], 36), (c, s) => {
    const hit = w.s(13, 3) - 0.05, a = c.t - hit;
    s.square.tower.rope.visible = false; s.square.happy.visible = false;
    s.young.show(2.35, -9.15, -1.95, 17.2); gloves(s.young); s.young.shadow.visible = false;
    const swing = a < 0 ? smooth((a + 0.3) / 0.3) : 1;
    s.young.armR.rotation.set(a < 0 ? 0.7 - swing * 0.2 : lerp(0.5, -1.75, smooth(a / 0.09)), 0, 0.15);
    s.young.armL.rotation.set(-0.7, 0, 0.3); s.young.foreL.rotation.x = -0.9;
    s.young.legL.rotation.x = -0.35; s.young.legR.rotation.x = 0.35;
    s.young.face(a > 0 ? "happy" : "determined");
    s.square.tower.swing(a > 0 ? -Math.sin(a * 9) * 0.3 * Math.max(0, 1 - a * 0.6) : 0);
    s.twinkle.show(a, [1.5, 20.2, -9.6], 1.6);
    s.shock.show(a, [1.0, 20.0, -9.0], 8);
    flakes(s, c.t, [2, 14, -8], 0.5);
  }, { sfx: [["bong", 0.5, 1.6]], fx: { sat: 0.55, tint: "rgba(120,80,20,0.16)", vignette: 0.6, flash: 0.45 } });
  add(w.s(13, 4), "home", "cozy", cam([-1.9, 6.6, 5.2], [-1.9, 6.15, -4.6], 30), (c, s) => {
    fireside(c, s);
    s.stickers.pin("fifty", "50 YEARS", 0.2, 0.062, c.t - w.s(13, 5), "#ffe9a8", "#2a1408", "#8a4a22");
  }, { to: cam([-1.9, 6.55, 3.6], [-1.9, 6.15, -4.6], 30), sfx: [["pop", 0.18, 0.8]], fx: { glow: fire, dof: 6 } });

  add(w.s(14), "square", "jan2", cam([2.4, 18.6, 0.6], [0.3, 20.5, -10.6], 36), (c, s) => {
    s.web.visible = true; s.square.lit(false);
    flakes(s, c.t, [1, 14, -8], 0.35);
  }, { to: cam([1.8, 19.0, -0.6], [0.3, 20.5, -10.6], 36), sfx: [["wind", 0, 1.2]], fx: { sat: 0.45, vignette: 0.6 } });
  add(w.s(14, 2), "square", "nye", cam([0.3, 3.2, 13.5], [0, 7.2, -3], 46), (c, s) => {
    s.square.lit(false);
    const sad = (p: Person) => { p.head.rotation.x = -0.36; p.face(p.phase > 3 ? "sad" : "worried"); };
    crowd(s, c.t, sad, { n: 10 });
    friends(s, c.t, sad, [[-2.3, 1.6, 0.2], [0.4, -0.2, 0], [2.6, 1.3, -0.25]]);
    boom(s, c.t, [{ at: w.s(14, 2) + 0.28, p: [0.4, 9.4, -6], color: "#8a90b0", r: 1.3 }]);
    s.puffDust.show(c.t - (w.s(14, 2) + 0.3), [0.4, 9.2, -5.6], 0.8, 0.5);
    s.stickers.show("pfft", "pfft.", [1.6, 8.5, -5], 1.05, c.t - (w.s(14, 2) + 0.32), "#c9cde0", "#20243a");
    flakes(s, c.t, [0, 0, 0], 0.35);
  }, { sfx: [["airhiss", 0.25, 0.9], ["click", 0.3, 1.2]], fx: { sat: 0.5, vignette: 0.55 } });

  // ---- his knees quit
  add(w.s(15), "home", "cozy", cam([0.3, 4.6, 11.2], [1.5, 3.5, -1.2], 36), (c, s) => {
    fireside(c, s);
    const up = smooth(c.lt / 0.55);
    s.grandpa.show(lerp(1.7, 1.45, up), lerp(-1.75, -0.7, up), -0.15);
    A.sit(s.grandpa, 0.62 * (1 - up));
    for (const l of [s.grandpa.legL, s.grandpa.legR]) l.rotation.x = -1.5 * (1 - up);
    for (const l of [s.grandpa.shinL, s.grandpa.shinR]) l.rotation.x = 1.4 * (1 - up);
    s.grandpa.torso.rotation.x = Math.sin(up * Math.PI) * 0.45;
    s.grandpa.use("cane"); s.grandpa.armR.rotation.set(-0.45, 0, 0.12); s.grandpa.foreR.rotation.x = -0.35;
    s.grandpa.face("strain");
  }, { sfx: [["riser", -0.3, 0.5]], fx: { glow: fire } });
  add(w.s(15, 3), "home", "cozy", cam([0.3, 3.9, 8.0], [1.5, 2.9, -1.3], 34), (c, s) => {
    fireside(c, s);
    const down = clamp(c.lt / 0.22);
    s.grandpa.show(lerp(1.45, 1.7, down), lerp(-0.7, -1.75, down), -0.15);
    A.sit(s.grandpa, 0.62 * down);
    const wob = Math.sin(c.t * 40) * 0.1 * (1 - down);
    for (const l of [s.grandpa.legL, s.grandpa.legR]) l.rotation.x = -1.5 * down + wob;
    for (const l of [s.grandpa.shinL, s.grandpa.shinR]) l.rotation.x = 1.4 * down - wob * 2;
    s.grandpa.use("iceL").use("iceR");
    s.grandpa.armL.rotation.set(-1.6 + down * 0.9, 0, -0.5); s.grandpa.armR.rotation.set(-1.6 + down * 0.9, 0, 0.5);
    s.grandpa.face(c.lt < 0.35 ? "shocked" : "strain");
    s.stickers.show("crack", "CRACK!", [1.55, 4.45, 0], 0.55, c.lt - 0.02, "#ffef5a", "#3a0d0d");
    s.puffDust.show(c.lt - 0.2, [1.7, 1.2, -1.2], 2, 0.8);
  }, { sfx: [["creak", 0.02, 1.6], ["thud", 0.22, 1.2]], fx: { glow: fire, shake: 0.05, flash: 0.18 } });

  // ---- so I took his gloves
  add(w.s(16), "home", "cozy", cam([-1.2, 5.3, 7.0], [-1.5, 2.85, -0.2], 34), (c, s) => {
    fireside(c, s);
    const lift = smooth((c.t - w.s(16, 1)) / 0.45);
    s.home.gloves.position.y += lift * 0.85;
    s.hero.show(-1.55, -0.95, 0.05); A.idle(s.hero, c.t); A.hold(s.hero, smooth(c.lt / 0.25), -1.05 - lift * 0.5, 0.16);
    s.hero.head.rotation.x = 0.24; s.hero.face("awe");
  }, { to: cam([-1.25, 5.1, 6.2], [-1.5, 3.0, -0.2], 34), sfx: [["shimmer", 0.15, 0.8]], fx: { glow: fire } });
  add(w.s(16, 4), "home", "cozy", on([0, fy(s0.hero), 0.9], 6.6, { yaw: -0.16, rise: -0.5, high: 0.14 }), (c, s) => {
    fireside(c, s); s.home.gloves.visible = false;
    s.hero.show(0, 0.9, -0.1); A.idle(s.hero, c.t); gloves(s.hero);
    const k = smooth(c.lt / 0.2);
    s.hero.armL.rotation.set(-1.15 * k, 0, 0.32); s.hero.armR.rotation.set(-1.15 * k, 0, -0.32);
    s.hero.foreL.rotation.x = -1.1 * k; s.hero.foreR.rotation.x = -1.1 * k;
    s.hero.face("determined");
    s.twinkle.show(c.lt - 0.14, [0, 2.7, 2.2], 1.1);
  }, { sfx: [["thud", 0.14, 0.9], ["shing", 0.16, 0.8]], fx: { glow: fire, flash: 0.2 } });
  add(w.s(16, 6), "home", "cozy", on([1.7, (3.9 + 0.79 - 0.62) * 0.95, -1.75], 5.6, { yaw: -0.3, high: 0.08 }), (c, s) => {
    fireside(c, s);
    seated(s, c.t, c.lt < 0.16 ? "o" : "soft");
  }, { sfx: [["sparkle", 0.2, 0.6]], fx: { glow: fire } });

  // ================= TRAINING =================
  const b17 = w.beats(17);
  const trainee = (s: S) => { gloves(s.hero); };
  add(b17[0], "yard", "dusk", on([0, fy(s0.hero), 1.4], 7.6, { rise: -1.9, high: 0.08, fov: 38 }), (c, s) => {
    s.hero.show(0, 1.4, 0); A.jab(s.hero, stepOn(17, c.t) * 1 + 0.45); trainee(s); huss(s.hero, 17, c.t);
    flakes(s, c.t, [0, 0, 0], 0.6);
    s.puffSnow.show(w.since(17, c.t), [0, 0.2, 1.8], 2.2, 0.7);
  }, { sfx: [["shout_hit", 0, 0.7], ["whoosh", 0, 0.5]], fx: { shake: 0.035, flash: 0.3 } });
  add(b17[3] - 0.57, "yard", "dusk", cam([3.6, 2.6, 10.6], [-0.1, 1.45, 1.9], 35), (c, s) => {
    const k = 0.5 - 0.5 * Math.cos(c.lt * 16);
    s.hero.show(0, 1.6, 0.25); A.pushup(s.hero, k); trainee(s); s.hero.face(k > 0.5 ? "strain" : "huss");
    s.grandpa.show(-2.6, -1.2, 0.6); A.sit(s.grandpa, 0.62); s.grandpa.face("smile"); A.fist(s.grandpa, c.lt % 0.4, "R");
    s.chair.visible = true; s.chair.position.set(-2.6, 0, -1.2); s.chair.rotation.y = 0.6;
    flakes(s, c.t, [0, 0, 0], 0.6);
  }, { sfx: [["thud", 0.2, 0.5]] });
  add(b17[3], "yard", "dusk", cam([5.6, 1.4, 6.6], [0, 5.4, -0.4], 46), (c, s) => {
    const n = stepOn(17, c.t) - 3;
    onTree(s.hero, 1.1 + Math.max(0, n) * 0.75, n); trainee(s); huss(s.hero, 17, c.t);
    flakes(s, c.t, [0, 0, 0], 0.6);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.035 } });

  // ---- the year
  const month = (c: Ctx, s: S, name: string, day: string, color = "#e0453f") => s.stickers.card("m" + name, 512, 588, calendarCard(name, day, color), 0.22, 0.13, 0.13, c.lt - 0.02, 0.1);
  add(w.s(18), "yard", "winter", cam([7.4, 3.8, 8.8], [-0.1, 4.2, -0.4], 36), (c, s) => {
    const hop = Math.abs(Math.sin(c.lt * 9.5));
    onTree(s.hero, hop * 0.22, 0.0);
    s.hero.legL.rotation.x = -0.15; s.hero.legR.rotation.x = 0.15; s.hero.shinL.rotation.x = (1 - hop) * 0.9; s.hero.shinR.rotation.x = (1 - hop) * 0.9;
    s.hero.legL.position.x = -0.48; s.hero.legR.position.x = 0.48; s.hero.shadow.visible = true;
    trainee(s); s.hero.face("strain");
    s.back.rope.rotation.z = Math.sin(c.t * 19) * 0.012;
    month(c, s, "JAN", "3", "#3f8fd2");
    flakes(s, c.t, [0, 0, 0], 0.8);
  }, { sfx: [["airhiss", 0.1, 0.5], ["bounce", 0.33, 0.6], ["bounce", 0.66, 0.5]] });
  add(w.s(18, 3), "yard", "winter", cam([1.6, 7.2, 8.8], [-0.1, 0.9, 0.6], 36), (c, s) => {
    const k = clamp(c.lt / 0.25);
    s.hero.show(0, 1.8, 0); A.flop(s.hero, k); trainee(s); s.hero.face(c.lt < 0.25 ? "shocked" : "dizzy");
    s.puffSnow.show(c.lt - 0.2, [0, 0.4, 0.4], 3.6, 2.2);
    flakes(s, c.t, [0, 0, 0], 0.8);
  }, { sfx: [["thud", 0.22, 1.5], ["airhiss", 0.25, 0.5]], fx: { shake: 0.02 } });

  add(w.s(19), "garden", "spring", cam([0.4, 4.4, 13.5], [0, 5.2, 0], 46), (c, s) => {
    s.rosaGarden.season("spring");
    const k = clamp(c.lt / (w.s(19, 3) - w.s(19)));
    s.hero.show(lerp(-4.5, -0.6, k), 0.9, 0, lerp(8.2, 3.6, k * k) + Math.sin(k * Math.PI) * 1.6); trainee(s); s.hero.shadow.visible = false;
    s.hero.body.rotation.z = -k * 2.4; s.hero.body.position.set(0, 0, 0);
    s.hero.armL.rotation.z = -2.2 + Math.sin(c.t * 24) * 0.5; s.hero.armR.rotation.z = 2.2 + Math.cos(c.t * 21) * 0.5;
    s.hero.legL.rotation.x = Math.sin(c.t * 19) * 0.6; s.hero.legR.rotation.x = -Math.sin(c.t * 19) * 0.6;
    s.hero.face("shocked");
    s.rosa.show(2.4, -1.2, -0.45); A.idle(s.rosa, c.t); s.rosa.use("can"); s.rosa.head.rotation.x = -0.25; s.rosa.head.rotation.y = -0.3; s.rosa.face("o");
    month(c, s, "APR", "9", "#3fae6a");
  }, { sfx: [["whoosh", 0.05, 1.3], ["whoosh", 0.4, 0.8]], fx: { flash: 0.3 } });
  add(w.s(19, 3), "garden", "spring", cam([0.6, 6.0, 12.0], [0.2, 2.9, 0.2], 38), (c, s) => {
    s.rosaGarden.season("spring");
    const hit = Math.max(0, 1 - c.lt * 5);
    s.rosaGarden.big.scale.set(1 + hit * 0.12, 1 - hit * 0.18, 1 + hit * 0.12);
    s.hero.show(0, 0.95, 0.15, 3.9); trainee(s); s.hero.shadow.visible = false;
    s.hero.body.rotation.z = Math.PI + Math.sin(c.t * 7) * 0.05;
    s.hero.legL.rotation.x = Math.sin(c.t * 11) * 0.5; s.hero.legR.rotation.x = -Math.sin(c.t * 11) * 0.5; s.hero.shinL.rotation.x = 0.4; s.hero.shinR.rotation.x = 0.4;
    s.hero.legL.rotation.z = -0.2; s.hero.legR.rotation.z = 0.2;
    s.hero.face("dizzy");
    s.rosa.show(2.7, -0.4, -0.55); A.idle(s.rosa, c.t); s.rosa.armL.rotation.set(-1.8, 0, 0.5); s.rosa.foreL.rotation.x = -1.6; s.rosa.armR.rotation.set(-1.8, 0, -0.5); s.rosa.foreR.rotation.x = -1.6; s.rosa.face("shocked");
    s.puffSoil.show(c.lt - 0.0, [0, 2.0, 1.1], 3.4, 2.6);
  }, { sfx: [["thud", 0, 1.6], ["scratch", 0.02, 1.3], ["pop", 0.1, 1.0]], fx: { shake: 0.06, flash: 0.4 } });

  add(w.s(20), "yard", "summer", cam([6.4, 5.8, 7.6], [-0.2, 5.7, -0.4], 38), (c, s) => {
    s.back.season("summer");
    const brick = c.t >= w.s(20, 2);
    onTree(s.hero, 2.2 + Math.sin(c.t * 6) * 0.22, Math.sin(c.t * 6) * 0.12);
    if (brick) s.hero.use("brickL").use("brickR"); else trainee(s);
    s.hero.face(brick ? "shocked" : "strain", { lookY: brick ? -1 : 0 });
    s.puffBrick.show(c.t - w.s(20, 2), [-0.42, 6.6, 0.3], 1.8, 1);
    month(c, s, "JUL", "4", "#e0453f");
  }, { sfx: [["pop", 0.54, 1.3], ["thud", 0.56, 0.8]], fx: { sat: 1.18 } });
  add(w.s(20, 3), "yard", "summer", on([0, fy(s0.hero), 1.6], 6.4, { rise: -0.2, high: 0.12 }), (c, s) => {
    s.back.season("summer"); s.back.rope.visible = false;
    const clap = c.t - w.s(20, 5), k = clap < 0 ? smooth(1 + clap / 0.2) : 1 - smooth(clap / 0.25) * 0.35;
    s.hero.show(0, 1.6, 0); A.idle(s.hero, c.t); s.hero.use("brickL").use("brickR");
    s.hero.armL.rotation.set(-0.8, 0, lerp(0.02, 0.6, k)); s.hero.armR.rotation.set(-0.8, 0, -lerp(0.02, 0.6, k));
    s.hero.foreL.rotation.x = -0.85; s.hero.foreR.rotation.x = -0.85;
    s.hero.head.rotation.x = 0.16;
    s.hero.face(clap > 0 ? "awe" : "o");
    s.puffBrick.show(clap, [0, 2.9, 3.0], 1.5, 0.8);
  }, { sfx: [["thud", 0.33, 1.2], ["click", 0.33, 1.6]], fx: { sat: 1.18, shake: 0.012 } });

  add(w.s(21), "bedroom", "bedroom", cam([1.8, 8.4, 6.0], [-2.3, 2.3, -2.3], 36), (c, s) => {
    s.hero.show(-2.6, -1.0, 0, 1.95); s.hero.body.rotation.x = -Math.PI / 2; s.hero.shadow.visible = false;
    trainee(s);
    const a = Math.sin(c.t * 7);
    s.hero.armL.rotation.set(-1.9 - a * 0.8, 0, 0.3); s.hero.armR.rotation.set(-1.9 + a * 0.8, 0, -0.3);
    s.hero.legL.rotation.x = -0.4 - a * 0.35; s.hero.legR.rotation.x = -0.4 + a * 0.35; s.hero.shinL.rotation.x = 0.7; s.hero.shinR.rotation.x = 0.7;
    s.hero.face("sleep", { open: Math.sin(c.t * 4) * 0.5 + 0.5 });
    for (let i = 0; i < 3; i++) { const k = (c.t * 0.9 + i / 3) % 1; s.stickers.show("z" + i, "z", [-2.2 + k * 1.3, 3.4 + k * 2.4, -2.8], 0.4 + k * 0.5, k, "#bfe4ff"); }
    month(c, s, "OCT", "31", "#ff8a3d");
  }, { sfx: [["airhiss", 0.1, 0.5]] });
  add(w.s(21, 3), "bedroom", "bedroom", cam([0.2, 3.4, 13.0], [0, 6.5, -0.6], 46), (c, s) => {
    const a = 0.35 + c.lt * 1.5, R = 2.7;
    s.bed.rotor.rotation.y = a;
    const hx = Math.cos(a) * R, hz = s.bed.fanZ - Math.sin(a) * R;
    s.hero.show(hx, hz, 0, 5.55); A.hang(s.hero, c.t); trainee(s);
    s.hero.body.rotation.z = Math.sin(c.t * 3) * 0.14;
    s.hero.face("sleep", { open: Math.sin(c.t * 4) * 0.5 + 0.5 });
    s.grandpa.show(1.3, 1.8, -0.35); A.idle(s.grandpa, c.t); s.grandpa.use("cane"); s.grandpa.armR.rotation.set(-0.45, 0, 0.12);
    s.grandpa.head.rotation.x = -0.45; s.grandpa.face("shocked");
    for (let i = 0; i < 3; i++) { const k = (c.t * 0.9 + i / 3) % 1; s.stickers.show("zz" + i, "z", [hx + 0.8 + k, 9.0 + k * 1.6, hz], 0.35 + k * 0.45, k, "#bfe4ff"); }
  }, { sfx: [["wind", 0, 0.8], ["gasp", 0.25, 0.7]] });

  add(w.s(22), "yard", "dusk", cam([6.8, 4.6, 8.2], [-0.2, 7.6, -0.6], 40), (c, s) => {
    onTree(s.hero, 3.0 + c.lt * 1.3, c.lt * 0.9, true); trainee(s); s.hero.face("serene");
    s.back.rope.rotation.z = Math.sin(c.t * 5) * 0.006;
    month(c, s, "DEC", "24", "#2f8a5a");
    flakes(s, c.t, [0, 2, 0], 0.7);
  }, { to: cam([6.0, 5.6, 7.6], [-0.2, 8.4, -0.6], 40), sfx: [["shimmer", 0.1, 0.9]] });
  add(w.s(22, 3), "yard", "dusk", on([1.9, fy(s0.benny), 1.6], 7.4, { yaw: -0.2, rise: -0.3, high: 0.1 }), (c, s) => {
    onTree(s.hero, 4.6 + c.lt * 1.2, c.lt * 2.6, true); trainee(s); s.hero.face("serene");
    s.benny.show(1.9, 1.6, -0.35); A.idle(s.benny, c.t); s.benny.use("slice");
    s.benny.armR.rotation.set(-1.0, 0, 0.0); s.benny.foreR.rotation.x = -1.3;
    s.benny.head.rotation.x = -0.34; s.benny.head.rotation.y = -0.25;
    s.benny.face(c.lt < 0.15 ? "chew" : "shocked");
    flakes(s, c.t, [0, 2, 0], 0.7);
  }, { sfx: [["gasp", 0.05, 0.9]] });

  const b23 = w.beats(23);
  const speed = (c: Ctx, base: number) => base + stepOn(23, c.t) * 0.75;
  add(b23[0], "yard", "dusk", cam([-4.6, 1.0, 3.4], [0.2, 8.2, -0.8], 50), (c, s) => {
    onTree(s.hero, speed(c, 2.2), stepOn(23, c.t)); trainee(s); huss(s.hero, 23, c.t);
    flakes(s, c.t, [0, 2, 0], 0.7);
  }, { sfx: [["shout_hit", 0, 0.8], ["whoosh", 0, 0.7]], fx: { shake: 0.04, lines: true, flash: 0.3 } });
  add(b23[2], "yard", "dusk", cam([-6.2, 9.3, 2.4], [0.1, 8.6, -0.7], 34), (c, s) => {
    onTree(s.hero, 3.9 + stepOn(23, c.t) * 0.25, stepOn(23, c.t)); trainee(s); huss(s.hero, 23, c.t);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.04, lines: true, dof: 10 } });
  add(b23[3], "yard", "dusk", cam([4.8, 15.4, 2.4], [-0.3, 8.4, -0.6], 40), (c, s) => {
    onTree(s.hero, speed(c, 2.4), stepOn(23, c.t)); trainee(s); huss(s.hero, 23, c.t);
    s.grandpa.show(-2.0, 2.4, 0.4); A.fist(s.grandpa, w.since(23, c.t)); s.grandpa.head.rotation.x = -0.5; s.grandpa.face("happy");
    flakes(s, c.t, [0, 2, 0], 0.7);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.035 } });
  add(b23[5], "yard", "dusk", on([0, fy(s0.hero, 7.4) - 0.2, -0.86], 7.0, { yaw: 0.85, high: 0.05 }), (c, s) => {
    onTree(s.hero, 7.4, stepOn(23, c.t)); trainee(s); huss(s.hero, 23, c.t);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.04, lines: true } });

  // ================= NEW YEAR'S EVE =================
  const gathered = (s: S, t: number, mood: (p: Person, i: number) => void, o: { n?: number; party?: boolean; push?: number } = { party: true }) => { crowd(s, t, mood, o); friends(s, t, mood); };
  add(w.s(24), "square", "nye", cam([19, 34, 46], [0, 8.5, -8], 40), (c, s) => {
    s.square.tower.setTime(11, 58, c.lt * 8);
    gathered(s, c.t, (p) => { p.head.rotation.x = -0.2; p.face("happy"); });
    s.grandpa.show(0.6, 0.6, 0.1); s.chair.visible = true; s.chair.position.set(0.6, 0, 0.6); A.sit(s.grandpa, 0.62); s.grandpa.use("blanket"); s.grandpa.face("smile");
    boom(s, c.t, sky(c.t, { every: 0.33, y: 27, spread: 46, seed: 4, r: 7 }));
    flakes(s, c.t, [0, 0, 0], 0.6);
  }, { to: cam([9, 20, 30], [0, 8.5, -8], 40), ease: "out", sfx: [["whoosh", 0, 1.0], ["crowd", 0.1, 0.6], ["boom", 0.4, 0.5]], fx: { flash: 0.5, dof: 3 } });

  add(w.s(25), "square", "nye", cam([-2.0, 12.6, 6.6], [0, 14.0, -9.25], 28), (c, s) => {
    s.square.tower.setTime(11, 59, 44 + Math.floor(c.lt / 0.27)); s.square.happy.visible = false;
    flakes(s, c.t, [0, 8, -6], 0.35);
  }, { to: cam([-1.2, 13.2, 3.8], [0, 14.0, -9.25], 28), sfx: [["tick", 0, 1.3], ["tock", 0.27, 1.3], ["tick", 0.54, 1.3]], fx: { dof: 8 } });
  add(w.s(25, 1), "square", "nye", cam([-3.2, 4.6, 9.4], [-1.4, 4.1, -2.4], 36), (c, s) => {
    s.square.tower.setTime(11, 59, 47 + Math.floor(c.lt / 0.27));
    gathered(s, c.t, (p) => { p.head.rotation.x = -0.28; p.face(p.phase > 3 ? "awe" : p.phase > 1.5 ? "nervous" : "o"); p.use("year"); });
    flakes(s, c.t, [0, 0, 0], 0.5);
  }, { to: cam([1.8, 4.6, 9.4], [0.6, 4.1, -2.4], 36), ease: "linear", sfx: [["tock", 0.0, 1.0], ["tick", 0.27, 1.0], ["heartbeat", 0.3, 0.8]] });

  // ---- I walked up
  const walking = (s: S, t: number, z: number, ry: number) => {
    s.hero.show(0, z, ry); A.walk(s.hero, t, 0.9); gloves(s.hero);
    s.hero.armL.rotation.z = -0.2; s.hero.armR.rotation.z = 0.2;
  };
  const aisle = (s: S, t: number, each: (p: Person, i: number) => void) => {
    const all = [s.benny, s.dentist, s.rosa, ...s.town.slice(0, 9)];
    all.forEach((p, i) => {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      p.show(side * (3.0 + (row % 2) * 0.7), 9.6 - row * 2.5, -side * 0.95);
      A.idle(p, t); if (p === s.dentist) p.use("mirror"); if (i % 3 === 0) p.use("year");
      each(p, i);
    });
  };
  add(w.s(26), "square", "nye", cam([1.2, 4.4, 15.8], [-0.1, 4.6, 0], 38), (c, s) => {
    walking(s, c.t, 8.4 - c.lt * 2.6, Math.PI);
    aisle(s, c.t, (p) => { p.face("o"); });
    s.square.tower.setTime(11, 59, 49);
    flakes(s, c.t, [0, 0, 4], 0.5);
    boom(s, c.t, sky(c.t, { y: 26, seed: 14, every: 0.7 }));
  }, { to: cam([1.0, 4.4, 14.4], [-0.1, 4.6, 0], 38), sfx: [["steps", 0, 1.3], ["steps", 0.42, 1.3]] });
  add(w.s(26, 3), "square", "nye", cam([0.5, 2.7, -2.4], [0, 3.2, 6.0], 34), (c, s) => {
    walking(s, c.t, 6.6 - c.lt * 1.5, Math.PI); s.hero.face("determined", { t: c.t });
    aisle(s, c.t, (p) => { p.face("o"); });
    flakes(s, c.t, [0, 0, 4], 0.5);
  }, { sfx: [["steps", 0, 1.3], ["whoosh", 0.3, 0.4]] });
  add(w.s(26, 7), "square", "nye", cam([0.7, 5.8, 15.6], [0, 3.6, 3], 40), (c, s) => {
    s.hero.show(0, 4.2, 0.0); gloves(s.hero); A.slump(s.hero, 0.5); s.hero.face("worried", { lookX: Math.sin(c.t * 4) });
    aisle(s, c.t, (p, i) => { A.laughAt(p, c.t, (i % 2 ? -1 : 1) * 0.15); p.face("laugh"); });
    ["HA", "HA HA", "HA!", "HAHA"].forEach((txt, i) => s.stickers.show("ha" + i, txt, [[-1.15, 1.05, -0.7, 0.9][i], [6.4, 6.9, 7.9, 5.6][i], 5], 0.55, c.lt - i * 0.11, "#ffef5a", "#2a0d2a"));
  }, { sfx: [["crowd", 0, 0.6], ["pop", 0.02, 0.6], ["pop", 0.13, 0.6], ["pop", 0.24, 0.6]], fx: { shake: 0.008, sat: 0.9 } });

  add(w.s(27), "square", "nye", on([-1.6, fy(s0.benny), 2.0], 6.4, { yaw: 0.28, rise: 0.5, high: 0.1 }), (c, s) => {
    s.benny.show(-1.6, 2.0, 0.2); A.laughAt(s.benny, c.t, 0.25); s.benny.use("slice"); s.benny.face(c.t < w.s(27, 2) ? "smug" : "laugh");
    crowd(s, c.t, (p, i) => { A.laughAt(p, c.t); p.face("laugh"); p.use(i % 3 ? "none" : "year"); }, { n: 8 });
    flakes(s, c.t, [0, 0, 2], 0.5);
  }, { sfx: [["pop", 0.03, 0.7]] });
  add(w.s(27, 3), "square", "nye", cam([0.6, 1.6, 14.5], [0.1, 5.2, -4], 42), (c, s) => {
    s.hero.show(-0.35, 3.0, 0); gloves(s.hero); A.idle(s.hero, c.t); s.hero.face(c.lt < 0.5 ? "worried" : "pout");
    s.hero.head.rotation.x = -0.18 * Math.sin(clamp(c.lt / 0.9) * Math.PI);
    s.tape.visible = true; s.tape.position.set(0.95, 0, 3.0); s.tape.scale.y = smooth(c.lt / 0.3);
    s.stickers.show("ft", "3 FT", [1.55, 4.75, 3.0], 0.55, c.t - w.s(27, 4), "#ffe236", "#20140a");
    flakes(s, c.t, [0, 0, 2], 0.5);
  }, { to: cam([0.5, 1.5, 13.2], [0.1, 5.4, -4], 42), sfx: [["swish_air", 0.02, 1], ["ding", 0.3, 0.8]] });

  add(w.s(28), "square", "nye", cam([7.43, 5.51, -2.69], [2.35, 4.65, -8.1], 34), (c, s) => {
    const k = smooth(c.lt / 0.16);
    onTower(s.hero, 1.0, 0.0); gloves(s.hero); s.hero.legL.rotation.x = -0.1; s.hero.legR.rotation.x = 0.1; s.hero.shinL.rotation.x = 0.1; s.hero.shinR.rotation.x = 0.1; s.hero.body.position.y = 0;
    A.reach(s.hero, "L", 0.15 + 0.85 * k); A.reach(s.hero, "R", 0);
    s.hero.head.rotation.x = 0.0; s.hero.face("determined");
    s.twinkle.show(c.lt - 0.15, [2.35, 4.9, -7.0], 0.8);
    s.puffSnow.show(c.lt - 0.15, [2.4, 6.3, -7.6], 1.0, 0.2);
    flakes(s, c.t, [2, 0, -6], 0.4);
  }, { to: cam([6.77, 5.36, -3.22], [2.35, 4.7, -8.1], 34), sfx: [["thud", 0.14, 1.3]], fx: { shake: 0.01 } });

  // ================= THE CLIMB =================
  const b29 = w.beats(29);
  const climbers = (c: Ctx, s: S) => { climbShot(29, c, s, 2.2, 1.25); };
  const watching = (s: S, t: number) => gathered(s, t, (p, i) => { p.head.rotation.x = -0.34; p.face(i % 2 ? "awe" : "o"); p.use("year"); });
  add(b29[0], "square", "nye", cam([-0.8, 3.4, 12.5], [1.0, 6.8, -8], 42), (c, s) => {
    climbers(c, s); watching(s, c.t);
    boom(s, c.t, sky(c.t, { y: 26, seed: 21 }));
  }, { sfx: [["shout_hit", 0, 0.8]], fx: { shake: 0.035, flash: 0.3 } });
  add(b29[2], "square", "nye", on([ROPE_X, 8.6, ROPE_Z - 0.86], 7.8, { yaw: -0.9, high: 0.04 }), (c, s) => {
    climbers(c, s);
    s.hero.root.position.y = 5.0;
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.04, glow: { p: [3, 10, -5], color: "#ffd9a0", i: 18 } } });
  add(b29[3], "square", "nye", cam([4.4, 17.8, -0.2], [1.2, 7.4, -7.2], 46), (c, s) => {
    climbers(c, s); watching(s, c.t);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.035 } });
  add(b29[5], "square", "nye", cam([11.5, 10.6, -0.6], [0.9, 11.2, -9], 36), (c, s) => {
    climbShot(29, c, s, 3.0, 1.2); watching(s, c.t);
    boom(s, c.t, sky(c.t, { y: 20, seed: 23, x: -10, z: -34 }));
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.04, lines: true } });

  /** hanging by the left hand, the rope just outside his cheek */
  const dangle = (s: S, t: number) => {
    s.hero.show(ROPE_X + 0.74, ROPE_Z - 0.5, 0, 7.9); A.hang(s.hero, t, "L"); gloves(s.hero);
    s.hero.armL.rotation.z = 0.27;
  };

  // ---- the slip
  add(w.s(30), "square", "nye", cam([8.6, 12.8, 0.6], [1.4, 12.4, -8.6], 36), (c, s) => {
    s.square.tower.setTime(11, 59, 49);
    onTower(s.hero, 8.6, 0); gloves(s.hero); s.hero.face("strain");
    s.hero.torso.position.y += Math.sin(c.t * 14) * 0.05;
    flakes(s, c.t, [2, 8, -6], 0.5);
  }, { to: cam([7.6, 12.7, -0.8], [1.5, 12.4, -8.6], 36), sfx: [["heartbeat", 0.0, 1.4]], fx: { vignette: 0.45 } });
  add(w.s(30, 3), "square", "nye", cam([8.08, 13.03, -2.06], [2.3, 12.2, -8.2], 36), (c, s) => {
    const slip = smooth((c.t - w.s(30, 4)) / 0.14);
    onTower(s.hero, 8.6 - slip * 0.5, 0); gloves(s.hero);
    s.hero.armR.rotation.set(lerp(-1.28, 0.35, slip), 0, lerp(-0.93, 0.6, slip));
    s.hero.legL.rotation.x = lerp(-0.75, -0.2, slip); s.hero.legR.rotation.x = lerp(-0.75, 0.3, slip);
    s.hero.face(slip > 0.3 ? "shocked" : "strain");
    s.square.tower.rope.rotation.z = slip * Math.sin(c.t * 30) * 0.012;
  }, { to: cam([7.37, 12.81, -2.77], [2.3, 12.1, -8.2], 36), duck: [[0.2, 0.75, 0.3]], sfx: [["swish_air", 0.15, 1.2], ["gasp", 0.2, 1.2]], fx: { sat: 0.7, vignette: 0.6, shake: 0.015 } });

  add(w.s(31), "square", "nye", cam([-1.4, 13.0, 4.4], [0, 14.0, -9.25], 28), (c, s) => {
    const n = c.t < w.s(31, 2) ? 10 : 9;
    s.square.tower.setTime(11, 59, 60 - n); s.square.happy.visible = false;
    s.stickers.pin("n" + n, String(n), 0.075, 0.1, c.t - (n === 10 ? w.s(31) : w.s(31, 2)), "#ff6b5a", "#1a0508");
  }, { to: cam([-1.0, 13.3, 2.8], [0, 14.0, -9.25], 28), duck: [[0, 1.1, 0.45]], sfx: [["tock", 0, 1.8], ["heartbeat", 0.05, 1.4], ["tick", 0.43, 1.8], ["heartbeat", 0.75, 1.4]], fx: { sat: 0.8, vignette: 0.55, dof: 8 } });

  add(w.s(32), "square", "nye", cam([4.9, 11.2, 0.4], [2.6, 11.4, -8.2], 36), (c, s) => {
    s.square.tower.setTime(11, 59, 53);
    dangle(s, c.t);
    s.hero.face("cry", { tear: (c.t * 1.3) % 1 });
    s.square.tower.rope.rotation.z = Math.sin(c.t * 2.2) * 0.006;
    s.stickers.pin("n7", "7", 0.075, 0.085, c.t - w.s(32, 1), "#ff6b5a", "#1a0508");
    flakes(s, c.t, [2, 8, -6], 0.6);
  }, { to: cam([4.6, 11.3, -1.2], [2.65, 11.4, -8.2], 36), duck: [[0, 1.2, 0.45]], sfx: [["wind", 0, 1.0], ["heartbeat", 0.1, 1.2]], fx: { sat: 0.55, vignette: 0.6 } });
  add(w.s(32, 4), "square", "nye", on([ROPE_X + 0.62, fy(s0.hero, 7.9), ROPE_Z - 0.5], 4.6, { yaw: 0.06, high: 0.04 }), (c, s) => {
    const heard = c.t >= w.s(32, 6);
    dangle(s, c.t);
    s.hero.face(heard ? "awe" : "strain", { lookY: heard ? 0.6 : 0 });
    s.twinkle.show(c.t - w.s(32, 6), [0.9, 12.4, -7.2], 0.7);
    flakes(s, c.t, [2, 8, -6], 0.6);
  }, { duck: [[0, 0.9, 0.35]], sfx: [["sparkle", 0.2, 1.3]], fx: { sat: 0.75, vignette: 0.55 } });

  const elder = (s: S, t: number, stand = false, turn = 0) => {
    if (stand) { s.grandpa.show(0.4, 1.0, 0.05 + turn); A.idle(s.grandpa, t); s.chair.visible = true; s.chair.position.set(1.2, 0, -0.6); s.chair.rotation.y = -0.4; }
    else { s.grandpa.show(0.4, 0.8, 0.05 + turn); A.sit(s.grandpa, 0.62); s.grandpa.use("blanket"); s.chair.visible = true; s.chair.position.set(0.4, 0, 0.8); s.chair.rotation.y = 0.05 + turn; }
  };
  /** neighbours in a horseshoe around grandpa, open towards the tower, all turned to him */
  const around = (s: S, t: number) => {
    const all = [s.benny, s.dentist, s.rosa, ...s.town.slice(0, 10)];
    all.forEach((p, i) => {
      const a = -2.2 + (i / (all.length - 1)) * 4.4, r = i % 2 ? 3.2 : 4.3;
      const x = 0.4 + Math.sin(a) * r, z = 0.8 + Math.cos(a) * r;
      p.show(x, z, Math.atan2(0.4 - x, 0.8 - z)); A.idle(p, t); if (p === s.dentist) p.use("mirror"); if (i % 3 === 0) p.use("year");
      p.head.rotation.x = 0.12; p.face(i % 3 === 0 ? "awe" : "o");
    });
  };
  const gy = (3.9 + 0.79 - 0.62) * 0.95;
  const b33 = w.beats(33);
  add(w.e(32) + 0.05, "square", "nye", cam([3.0, 14.0, -5.4], [0.4, 2.0, 0.9], 34), (c, s) => {
    elder(s, c.t, false, Math.PI); if (c.t >= b33[0]) A.fist(s.grandpa, w.since(33, c.t)); s.grandpa.head.rotation.x = -0.55; huss(s.grandpa, 33, c.t);
    around(s, c.t);
    flakes(s, c.t, [0, 0, 1], 0.45);
  }, { to: cam([2.4, 11.6, -4.6], [0.4, 2.4, 0.9], 34), ease: "linear", duck: [[0, 1.1, 0.16]], fx: { dof: 6, sharp: [0.4, 3.6, 0.8], vignette: 0.55, sat: 0.85, glow: { p: [0.4, 6, -2], color: "#ffc070", i: 14 } } });
  add(b33[1], "square", "nye", on([0.4, gy, 0.8], 7.0, { yaw: Math.PI + 0.22, rise: -0.3, high: 0.1 }), (c, s) => {
    elder(s, c.t, false, Math.PI); A.fist(s.grandpa, w.since(33, c.t)); huss(s.grandpa, 33, c.t);
    around(s, c.t);
    flakes(s, c.t, [0, 0, 1], 0.5);
  }, { to: on([0.4, gy, 0.8], 4.6, { yaw: Math.PI + 0.12, high: 0.06 }), ease: "out", fx: { vignette: 0.55, glow: { p: [0.4, 5, -3], color: "#ffc070", i: 16 } } });

  // ---- then everybody
  add(w.s(34), "square", "nye", cam([0.6, 4.8, 11.4], [0, 4.4, -0.5], 36), (c, s) => {
    const up = (p: Person) => { A.fist(p, c.lt - 0.06, "R"); p.face("huss", { open: 1 }); };
    s.benny.show(-1.35, 0.3, 0.15); s.benny.use("slice"); up(s.benny);
    s.dentist.show(1.45, -0.1, -0.15); s.dentist.use("mirror").use("lolly"); if (c.t >= w.s(34, 2)) up(s.dentist); else A.idle(s.dentist, c.t);
    crowd(s, c.t, (p) => { p.face("o"); }, { n: 10, party: true, push: 0.1 });
    flakes(s, c.t, [0, 0, 0], 0.5);
  }, { sfx: [["pop", 0.04, 1.0], ["pop", 0.36, 1.0]] });
  add(w.s(34, 3), "square", "nye", cam([-1.0, 5.4, 13.0], [0, 4.6, -2], 40), (c, s) => {
    const k = smooth(c.lt / 0.25);
    s.rosa.show(0.2, 1.4, 0); s.rosa.use("violin").use("bow"); s.rosa.armR.rotation.set(-2.6 * k, 0, 0.4); s.rosa.armL.rotation.set(-1.7, 0, -0.12); s.rosa.foreL.rotation.x = -0.62; s.rosa.face("huss");
    crowd(s, c.t, (p, i) => { A.fist(p, c.lt - 0.06 - (i % 5) * 0.035); p.face("determined"); }, { party: true });
    boom(s, c.t, sky(c.t, { y: 22, seed: 31, every: 0.3 }));
  }, { to: cam([-0.8, 7.0, 16.0], [0, 4.2, -2], 40), sfx: [["riser", -0.2, 0.9], ["crowd", 0.05, 0.6]] });

  const b35 = w.beats(35);
  const roar = (s: S, t: number) => gathered(s, t, (p) => { A.fist(p, w.since(35, t), p.phase > 3 ? "L" : "R"); huss(p, 35, t); p.use("year"); });
  add(b35[0], "square", "nye", cam([0, 8.8, 15.5], [0, 3.6, -2.2], 40), (c, s) => {
    roar(s, c.t); s.grandpa.show(0.4, 2.0, 0); A.fist(s.grandpa, w.since(35, c.t)); huss(s.grandpa, 35, c.t);
    boom(s, c.t, sky(c.t, { y: 17, seed: 33, every: 0.2 }));
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 0, 0], 18, 14);
  }, { sfx: [["boom", 0, 0.6]], fx: { shake: 0.04, flash: 0.35 } });
  add(b35[1], "square", "nye", on([0.4, fy(s0.grandpa), 2.0], 8.2, { rise: -1.7, high: 0.1, fov: 36 }), (c, s) => {
    elder(s, c.t, true); s.grandpa.root.position.set(0.4, 0, 2.0); A.fist(s.grandpa, w.since(35, c.t)); huss(s.grandpa, 35, c.t);
    roar(s, c.t);
    boom(s, c.t, sky(c.t, { y: 19, seed: 34, every: 0.25 }));
  }, { fx: { shake: 0.04 } });
  add(b35[2], "square", "nye", on(towerFaceAt(9.4), 6.8, { yaw: 0.85, rise: -0.3, high: 0.05 }), (c, s) => {
    s.square.tower.setTime(11, 59, 56);
    onTower(s.hero, 9.4, 0); gloves(s.hero); s.hero.face("glare");
    flakes(s, c.t, [2, 9, -6], 0.5);
  }, { to: on(towerFaceAt(9.4), 6.0, { yaw: 0.75, rise: -0.3, high: 0.05 }), ease: "out", sfx: [["shing", 0, 1.0]], fx: { flash: 0.15, lines: true, glow: { p: [3.6, 13.5, -4.5], color: "#ffd070", i: 11 } } });
  add(b35[3], "square", "nye", cam([3.6, 6.6, -2.4], [1.7, 16.5, -8.4], 52), (c, s) => {
    const n = stepOn(35, c.t) - 3;
    onTower(s.hero, 8.6 + Math.max(0, n) * 1.9, n); gloves(s.hero); huss(s.hero, 35, c.t);
    boom(s, c.t, sky(c.t, { y: 30, seed: 35, every: 0.2 }));
  }, { sfx: [["whoosh", 0, 1.2]], fx: { shake: 0.04, lines: true } });
  add(b35[5], "square", "nye", cam([9.5, 19.8, 0.4], [1.0, 19.4, -10], 36), (c, s) => {
    s.square.tower.setTime(11, 59, 59);
    const k = smooth(c.lt / 0.3);
    s.hero.show(lerp(2.3, 2.75, k), -9.0, -1.9, lerp(15.6, 17.2, k)); gloves(s.hero); s.hero.shadow.visible = false;
    s.hero.armL.rotation.set(-1.0, 0, 0.2); s.hero.armR.rotation.set(0.5, 0, 0.3); s.hero.face("determined");
  }, { sfx: [["thud", 0.2, 0.8]] });

  // ================= BONG =================
  const hit = w.s(36, 3);
  const onLedge = (s: S, k: number) => {
    s.hero.show(2.55, -9.05, -1.9, 17.2); gloves(s.hero); s.hero.shadow.visible = false;
    // k < 0 winding up, k >= 0 seconds since the glove landed
    if (k < 0) { s.hero.armR.rotation.set(1.3, 0, 0.45); s.hero.torso.rotation.y = 0.5; s.hero.torso.rotation.x = -0.12; s.hero.body.position.y = -0.2; s.hero.shinL.rotation.x = 0.5; }
    else { const g = smooth(k / 0.07); s.hero.armR.rotation.set(lerp(1.3, -1.8, g), 0, 0.1); s.hero.torso.rotation.y = lerp(0.5, -0.45, g); s.hero.torso.rotation.x = 0.16 * g; }
    s.hero.armL.rotation.set(-0.6, 0, -0.4); s.hero.legL.rotation.x = -0.45; s.hero.legR.rotation.x = 0.4;
  };
  const ringing = (s: S, a: number) => s.square.tower.swing(a > 0 ? -Math.sin(a * 8.5) * 0.45 * Math.max(0, 1 - a * 0.28) : 0);
  add(w.s(36), "square", "nye", cam([3.0, 20.4, 0.6], [1.55, 19.8, -10], 37), (c, s) => {
    s.square.tower.rope.visible = false; s.square.happy.visible = false;
    s.square.tower.setTime(11, 59, 59);
    onLedge(s, -1); s.hero.face("strain");
    flakes(s, c.t, [2, 14, -8], 0.6);
  }, { to: cam([2.6, 20.2, -0.9], [1.6, 19.8, -10], 37), duck: [[0, 0.4, 0.3]], sfx: [["riser", -0.75, 1.3]], fx: { vignette: 0.55, sat: 0.85 } });
  add(hit, "square", "nye", cam([3.0, 19.4, -1.6], [1.35, 20.0, -10.2], 40), (c, s) => {
    const a = c.t - hit;
    s.square.tower.rope.visible = false; s.square.happy.visible = false;
    s.square.tower.setTime(12, 0, a);
    onLedge(s, a); s.hero.face("huss", { open: 1 });
    ringing(s, a);
    s.shock.show(a, [1.3, 20.1, -8.6], 13);
    s.twinkle.show(a, [1.5, 20.2, -8.8], 2.2);
    s.puffSnow.show(a, [0, 22.6, -9.2], 4, 0.6);
    s.stickers.pin("bong", "BONG!", 0.22, 0.1, a - 0.02, "#ffe236", "#3a1400");
  }, { to: cam([3.8, 19.2, 0.6], [1.3, 20.0, -10.2], 40), ease: "out", duck: [[0, 0.9, 0.35]], sfx: [["bong", 0, 3.2], ["boom", 0, 1.8], ["shing", 0.02, 1.0]], fx: { flash: 1.0, shake: 0.22, sat: 1.25, glow: { p: [1.5, 20.5, -7.5], color: "#ffe6a0", i: 16 } } });
  add(w.s(36, 6), "square", "nye", cam([1.0, 3.6, 17.5], [0, 9.2, -8], 48), (c, s) => {
    const a = c.t - hit;
    s.square.tower.setTime(12, 0, a); ringing(s, a);
    gathered(s, c.t, (p) => { A.cheer(p, c.t); p.face("laugh"); if (p.look.hat) { p.hat.position.y = Math.max(0, Math.sin(clamp(c.lt / 0.8) * Math.PI)) * 1.6; } p.use("year"); });
    s.shock.show(c.lt + 0.12, [0, 0.5, -6], 24, true);
    s.puffSnow.show(c.lt, [0, 0.4, -5], 9, 3);
    boom(s, c.t, sky(c.t, { y: 21, seed: 41, every: 0.14, z: -22 }));
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 0, 0], 20, 16);
  }, { sfx: [["cheer", 0, 0.9], ["boom", 0.05, 0.8]], fx: { flash: 0.4, shake: 0.08, sat: 1.25 } });
  add(w.s(36, 9), "square", "nye", cam([4, 62, 84], [0, -2, -36], 44), (c, s) => {
    const a = c.t - hit;
    s.square.tower.setTime(12, 0, a); ringing(s, a);
    gathered(s, c.t, (p) => { A.cheer(p, c.t); p.face("laugh"); });
    s.shock.show(c.lt * 0.9 + 0.1, [0, 1.6, -12], 74, true);
    boom(s, c.t, [...sky(c.t, { y: 30, seed: 42, every: 0.18 }), ...sky(c.t, { y: 22, z: -104, x: -26, spread: 20, seed: 43, every: 0.25 }), ...sky(c.t, { y: 22, z: -96, x: 30, spread: 20, seed: 44, every: 0.25 })]);
    s.stickers.show("two1", "BONG?!", [-26, 19, -88], 7.0, c.lt - 0.55, "#ffffff", "#1a1040");
    s.stickers.show("two2", "BONG?!", [30, 19, -80], 7.0, c.lt - 0.75, "#ffffff", "#1a1040");
  }, { to: cam([3, 82, 112], [0, -4, -40], 44), ease: "out", sfx: [["bong", 0.45, 1.2], ["bong", 0.8, 0.8], ["cheer", 0, 0.6]], fx: { flash: 0.3, dof: 0, sat: 1.2 } });

  // ================= HOW =================
  add(w.s(37), "square", "nye", on([-1.6, fy(s0.benny), 2.0], 6.2, { yaw: -0.25, high: 0.08 }), (c, s) => {
    s.benny.show(-1.6, 2.0, -0.15); A.idle(s.benny, c.t); s.benny.use("slice");
    s.benny.armR.rotation.set(-1.0, 0, 0.1); s.benny.foreR.rotation.x = -1.2;
    const drop = Math.max(0, c.t - w.s(37, 1));
    s.benny.extra.slice.position.y -= Math.min(4, drop * drop * 22); s.benny.extra.slice.rotation.z = drop * 5;
    s.benny.face("shocked");
    crowd(s, c.t, (p) => { p.face("awe"); }, { n: 8, push: 0.15 });
    boom(s, c.t, sky(c.t, { y: 14, z: -34, seed: 51, every: 0.3 }));
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 0, -2], 14, 12);
  }, { sfx: [["gasp", 0, 1.0], ["splash", 0.5, 0.6]] });
  add(w.s(37, 2), "square", "nye", on([-1.6, fy(s0.benny), 2.0], 6.2, { yaw: 0.2, high: 0.08 }), (c, s) => {
    s.benny.show(-1.6, 2.0, 0.1); A.idle(s.benny, c.t); s.benny.torso.rotation.x = 0.1; s.benny.face("awe");
    boom(s, c.t, sky(c.t, { y: 13, z: -34, seed: 52, every: 0.3 }));
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 0, -2], 14, 12);
  }, { sfx: [["sparkle", 0.1, 0.6]] });

  const ledgeSit = (s: S, t: number) => {
    s.hero.show(1.9, -9.15, 0.0, 16.55); A.sit(s.hero, 0.65); gloves(s.hero);
    s.hero.shinL.rotation.x = 1.4 + Math.sin(t * 4) * 0.25; s.hero.shinR.rotation.x = 1.4 - Math.sin(t * 4) * 0.25;
    s.hero.armL.rotation.set(-0.55, 0, -0.05); s.hero.armR.rotation.set(-0.55, 0, 0.05);
  };
  add(w.s(38), "square", "nye", on([1.9, 16.55 + (3.9 + 0.85 - 0.65) * 0.8, -9.15], 6.0, { yaw: 0.14, rise: 0.2, high: 0.1 }), (c, s) => {
    s.square.tower.rope.visible = false; s.square.happy.visible = false;
    s.square.tower.setTime(12, 0, 30);
    ledgeSit(s, c.t); s.hero.face(c.t < w.s(38, 4) ? "soft" : "smile", { t: c.t });
    ringing(s, c.t - hit);
    boom(s, c.t, sky(c.t, { y: 26, seed: 61, every: 0.3, z: -34 }));
    flakes(s, c.t, [2, 14, -8], 0.6);
  }, { fx: { flash: 0.3, glow: { p: [3, 21, -5], color: "#ffd9a0", i: 16 } } });
  add(w.s(38, 5), "square", "nye", cam([9.0, 21.5, 8.5], [0.6, 17.6, -9], 34), (c, s) => {
    s.square.tower.rope.visible = false; s.square.happy.visible = false;
    s.square.tower.setTime(12, 0, 34);
    ledgeSit(s, c.t); s.hero.face("happy");
    s.hero.armR.rotation.set(0, 0, 2.5 + Math.sin(c.t * 10) * 0.35);
    gathered(s, c.t, (p) => { A.cheer(p, c.t); p.face("laugh"); });
    boom(s, c.t, sky(c.t, { y: 27, seed: 62, every: 0.2, z: -26, x: -6 }));
    s.stickers.card("done", 512, 588, (g) => { calendarCard("JANUARY", "2", "#2f9e5a")(g); g.strokeStyle = "#22b45a"; g.lineWidth = 62; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(120, 390); g.lineTo(220, 490); g.lineTo(420, 250); g.stroke(); }, 0.24, 0.2, 0.17, c.t - w.s(38, 8), -0.1);
  }, { to: cam([11.0, 22.5, 11.5], [0.4, 17.2, -9], 34), sfx: [["ding", 0.66, 1.3], ["cheer", 0.1, 0.5]] });

  // ================= THE NEXT MORNING =================
  const workout = (s: S, t: number) => {
    crowd(s, t, (p, i) => {
      const k = i % 4, ph = t * 3.4 + p.phase;
      if (k === 0) A.jab(p, ph);
      else if (k === 1) { A.fist(p, (t + p.phase) % 0.45, "R"); }
      else if (k === 2) { p.root.position.y = Math.abs(Math.sin(ph * 1.6)) * 0.6; p.armL.rotation.z = -1.3 - Math.abs(Math.sin(ph * 1.6)) * 1.5; p.armR.rotation.z = 1.3 + Math.abs(Math.sin(ph * 1.6)) * 1.5; }
      else { A.kneel(p, 0.5 + 0.5 * Math.sin(ph)); p.armL.rotation.x = -1.4; p.armR.rotation.x = -1.4; }
      p.face(Math.sin(ph * 2) > 0 ? "huss" : "happy", { open: 0.6 });
    });
  };
  const morningFriends = (s: S, t: number, spots: [number, number, number][]) => {
    s.benny.show(...spots[0]); s.benny.use("weight"); s.benny.armR.rotation.set(-0.3, 0, 0.2); s.benny.foreR.rotation.x = -0.7 - (0.5 - 0.5 * Math.cos(t * 9)) * 1.6; s.benny.face("strain");
    s.dentist.show(...spots[1]); s.dentist.use("mirror"); A.jab(s.dentist, t * 3.2); s.dentist.face("huss");
    fiddle(s, t, spots[2][0], spots[2][1], spots[2][2]); s.rosa.face("happy");
  };
  add(w.s(39), "square", "dawn", cam([10, 14, 22], [0, 4, -3], 40), (c, s) => {
    s.square.tower.setTime(7, 0, c.lt); s.square.lit(false); s.square.happy.visible = true;
    workout(s, c.t); morningFriends(s, c.t, [[-2.1, 1.0, 0.2], [2.0, 0.8, -0.2], [3.9, -1.8, -0.35]]);
    s.hero.show(0, 3.0, 0); A.jab(s.hero, c.t * 3.6); gloves(s.hero); s.hero.face("happy");
    s.grandpa.show(-4.2, 2.6, 0.35); A.idle(s.grandpa, c.t); s.grandpa.use("cane"); s.grandpa.face("smile");
    ["HUSS!", "HUSS!", "HUSS!"].forEach((txt, i) => s.stickers.show("h" + i, txt, [[-2.9, 2.5, 0][i], [7.4, 6.2, 8.4][i], [-2, 0, -5][i]], 0.9, c.lt - 0.15 - i * 0.2, "#ffe236", "#30140a"));
  }, { to: cam([6, 10, 18], [0, 4, -3], 40), ease: "out", sfx: [["shimmer", 0, 0.8], ["pop", 0.15, 0.7], ["pop", 0.35, 0.7], ["pop", 0.55, 0.7]], fx: { flash: 0.7, sat: 1.15 } });
  add(w.s(39, 3), "square", "dawn", cam([0.4, 4.4, 14.4], [0, 3.9, -0.5], 38), (c, s) => {
    s.square.lit(false);
    workout(s, c.t); morningFriends(s, c.t, [[-2.05, 1.6, 0.15], [0.15, -0.4, 0], [2.2, 1.4, -0.3]]);
    notes(s, c.t, [2.2, 4.8, 2.0]);
  }, { to: cam([-0.3, 4.4, 13.2], [0, 3.9, -0.5], 38), sfx: [["scratch", 0.3, 0.4]], fx: { sat: 1.12 } });

  add(w.s(40), "square", "dawn", cam([-14, 17, 24], [0, 4, -4], 40), (c, s) => {
    s.square.tower.setTime(7, 1, c.lt); s.square.lit(false);
    const sync = (p: Person) => { A.fist(p, (c.t % 0.4), "R"); p.face("happy"); };
    gathered(s, c.t, sync, { n: 16 }); s.hero.show(0, 3.0, 0); sync(s.hero); gloves(s.hero);
    s.confetti.root.visible = true; s.confetti.update(c.t * 0.6, [0, 1, 0], 16, 12);
  }, { to: cam([-10, 13, 20], [0, 4, -4], 40), sfx: [["swell", -0.1, 0.6]], fx: { sat: 1.2, bloom: 0.9 } });
  add(w.s(40, 3), "square", "jan2", cam([0.4, 5.4, 15], [0, 4.0, -1], 40), (c, s) => {
    s.square.lit(false);
    const freeze = (p: Person) => { A.fist(p, Math.max(0.0, 0.1 - c.lt), "R"); p.face("blank"); };
    gathered(s, w.s(40, 3), freeze, { n: 16 }); s.hero.show(0, 3.0, 0); freeze(s.hero); gloves(s.hero);
    s.stickers.card("jan2b", 512, 588, calendarCard("JANUARY", "2"), 0.5, 0.2, 0.2, c.t - w.s(40, 4), 0.08);
  }, { duck: [[0, 0.75, 0.05], [0.75, 2.7, 0.45]], sfx: [["scratch", 0, 1.3], ["thud", 0.17, 1.4], ["buzz", 0.18, 0.8]], fx: { sat: 0.5, vignette: 0.55 } });

  add(w.s(41), "square", "jan2", cam([0.5, 10.5, 17.5], [0, 1.0, -0.6], 40), (c, s) => {
    s.square.lit(false);
    const at = w.s(41, 1);
    const drop = (p: Person, i: number) => { const k = clamp((c.t - at - (i % 4) * 0.012) / 0.24); A.flop(p, k); p.face(k < 0.6 ? "blank" : p.phase > 3 ? "sleep" : "bliss"); };
    crowd(s, c.t, drop);
    friends(s, c.t, (p, i) => { drop(p, i); if (p === s.benny && c.t > at + 0.3) s.benny.use("pizza"); });
    s.hero.show(0, 3.0, 0); A.idle(s.hero, c.t); gloves(s.hero); drop(s.hero, 2);
    s.grandpa.show(-4.2, 2.6, 0.35); A.idle(s.grandpa, c.t); s.grandpa.use("cane"); s.grandpa.face("glare");
    s.puffSnow.show(c.t - at - 0.22, [0, 0.4, -2], 8, 1.6);
  }, { sfx: [["thud", 0.46, 1.8], ["thud", 0.5, 1.2], ["airhiss", 0.55, 0.8]], fx: { sat: 0.55, shake: 0.012, vignette: 0.5 } });

  // ---- except grandpa
  const flattened = (s: S, t: number) => {
    crowd(s, t, (p) => { A.flop(p, 1); p.face(p.phase > 3 ? "sleep" : "bliss"); }, { n: 16, push: 0.1 });
    friends(s, t, (p) => { A.flop(p, 1); p.face("bliss"); if (p === s.benny) s.benny.use("pizza"); }, [[-3.4, 0.6, 0.6], [3.3, 0.2, -0.6], [4.4, -2.0, -0.4]]);
  };
  add(w.s(42), "square", "jan2", cam([10.6, 4.4, 7.8], [0.2, 1.15, 3.1], 34), (c, s) => {
    s.square.lit(false);
    flattened(s, c.t);
    const k = 0.5 - 0.5 * Math.cos(c.lt * 15);
    s.grandpa.show(0.2, 2.2, 0.12); A.pushup(s.grandpa, k, true); s.grandpa.head.rotation.y = 0.5; s.grandpa.face(k > 0.5 ? "huss" : "determined");
    flakes(s, c.t, [0, 0, 0], 0.4);
  }, { to: cam([9.5, 4.0, 7.2], [0.2, 1.15, 3.1], 34), sfx: [["shout_hit", 0.1, 0.5], ["thud", 0.4, 0.5]], fx: { sat: 0.8 } });
  add(w.s(43), "square", "jan2", on([0, fy(s0.grandpa), 2.2], 7.8, { rise: -1.4, high: 0.12, fov: 36 }), (c, s) => {
    s.square.lit(false);
    flattened(s, c.t);
    s.grandpa.show(0, 2.2, 0); A.idle(s.grandpa, c.t); s.grandpa.face("glare");
    const k = smooth(c.lt / 0.3);
    s.grandpa.armR.rotation.set(-1.45 * k, 0, -0.1); s.grandpa.armL.rotation.set(-0.3, 0, -0.55); s.grandpa.foreL.rotation.set(0, 0, 1.3);
    flakes(s, c.t, [0, 0, 1], 0.4);
  }, { to: on([0, fy(s0.grandpa), 2.2], 6.4, { rise: -1.2, high: 0.12, fov: 36 }), ease: "out", sfx: [["sub", 0.0, 1.0]], fx: { sat: 0.75, vignette: 0.55 } });
  add(w.s(43, 3), "square", "jan2", cam([0.8, 4.9, 12.6], [0.8, 3.0, 3.0], 36), (c, s) => {
    s.square.lit(false);
    flattened(s, c.t);
    const k = smooth(c.lt / 0.25);
    s.hero.show(-0.2, 3.0, 0.14); A.idle(s.hero, c.t); gloves(s.hero);
    s.hero.armL.rotation.set(0.75 * k, 0, 0.42 * k); s.hero.armR.rotation.set(0.75 * k, 0, -0.42 * k);
    s.hero.face("nervous", { lookX: 1 });
    s.grandpa.show(2.3, 3.5, -0.8); A.idle(s.grandpa, c.t); s.grandpa.face("glare");
    s.grandpa.torso.rotation.x = 0.12 * k; A.point(s.grandpa, "L", -1.35 * k, 0.05);
    flakes(s, c.t, [0, 0, 1], 0.4);
  }, { to: cam([0.7, 4.7, 11.4], [0.75, 3.0, 3.0], 36), sfx: [["gasp", 0.2, 0.8]], fx: { sat: 0.82 } });

  // ---- tell me yours
  add(w.s(44), "square", "dawn", on([0, fy(s0.hero), 3.2], 6.4, { high: 0.12, fov: 34 }), (c, s) => {
    s.square.lit(false);
    flattened(s, c.t);
    const k = smooth(c.lt / 0.22);
    s.hero.show(0, 3.2, 0); A.idle(s.hero, c.t); gloves(s.hero);
    s.hero.armR.rotation.set(-1.5 * k, 0, -0.18); s.hero.foreR.rotation.x = -0.05;
    s.hero.head.rotation.z = 0.08 * k;
    s.hero.face(c.lt < 0.4 ? "smile" : "wink", { t: c.t });
    s.twinkle.show(c.lt - 0.4, [0.9, 3.7, 4.9], 0.6);
  }, { to: on([0, fy(s0.hero), 3.2], 5.6, { high: 0.12, fov: 34 }), ease: "out", sfx: [["ding", 0.05, 0.9]], fx: { flash: 0.3, sat: 1.15 } });
  add(w.s(44, 3), "square", "dawn", on([0.15, fy(s0.grandpa), 5.0], 9.6, { rise: -0.2, high: 0.1, fov: 34 }), (c, s) => {
    s.square.lit(false); s.square.happy.visible = false;
    flattened(s, c.t);
    const k = smooth(c.lt / 0.16);
    s.hero.show(-1.15, 3.0, 0.1); A.idle(s.hero, c.t); gloves(s.hero);
    s.hero.armL.rotation.set(0.75, 0, 0.42); s.hero.armR.rotation.set(0.75, 0, -0.42);
    s.hero.face("nervous", { lookX: 1 });
    s.grandpa.show(lerp(3.9, 0.66, k), 5.0, -0.22); A.idle(s.grandpa, c.t); s.grandpa.face("glare");
    s.grandpa.torso.rotation.x = 0.14 * k; s.grandpa.head.rotation.z = -0.1 * k; A.point(s.grandpa, "R", -1.5 * k, 0.28);
    s.stickers.card("jan2c", 512, 588, calendarCard("JANUARY", "2"), 0.2, 0.14, 0.13, c.t - w.s(44, 6), -0.12);
  }, { to: on([0.15, fy(s0.grandpa), 5.0], 8.6, { rise: -0.2, high: 0.1, fov: 34 }), ease: "linear", sfx: [["whoosh", 0, 0.7], ["sub", 0.3, 0.8], ["thud", 0.62, 0.8]] });

  // ---- and there he goes
  const b45 = w.beats(45);
  const oldClimb = (c: Ctx, s: S, h: number) => {
    const n = stepOn(45, c.t);
    onTower(s.grandpa, h, n); gloves(s.grandpa); huss(s.grandpa, 45, c.t);
    s.square.lit(false);
  };
  add(b45[0], "square", "dawn", cam([-4.6, 3.2, 0.6], [2.0, 7.8, -8.2], 44), (c, s) => {
    oldClimb(c, s, 2.6 + stepOn(45, c.t) * 1.0);
    s.square.tower.setTime(7, 5, c.lt);
  }, { sfx: [["shout_hit", 0, 0.8], ["whoosh", 0, 0.8]], fx: { flash: 0.5, shake: 0.035, sat: 1.15 } });
  add(b45[2], "square", "dawn", on([ROPE_X, fy(s0.grandpa, 4.8) - 0.2, ROPE_Z - 0.86], 7.6, { yaw: -0.9, high: 0.04 }), (c, s) => {
    oldClimb(c, s, 4.8);
    s.square.tower.setTime(7, 5, c.lt);
  }, { sfx: [["shout_hit", 0, 0.7]], fx: { shake: 0.04, sat: 1.15 } });
  add(b45[3], "square", "dawn", cam([1.6, 3.0, 17], [0.4, 8.4, -8], 46), (c, s) => {
    oldClimb(c, s, 5.2 + stepOn(45, c.t) * 0.9);
    s.hero.show(-0.4, 3.4, Math.PI - 0.25); A.cheer(s.hero, c.t); s.hero.face("laugh");
    crowd(s, c.t, (p) => { A.fist(p, w.since(45, c.t)); p.head.rotation.x = -0.34; p.face("happy"); }, { n: 14 });
    friends(s, c.t, (p) => { A.cheer(p, c.t); p.face("laugh"); });
    s.square.tower.setTime(7, 5, c.lt);
    s.confetti.root.visible = true; s.confetti.update(c.t, [0, 1, 0], 18, 14);
  }, { to: cam([2.4, 3.4, 23], [0.3, 9.4, -8], 46), ease: "out", sfx: [["cheer", 0.2, 0.7]], fx: { sat: 1.15, shake: 0.012 } });

  return list;
}

/** Face of the hero when he is on the tower rope with his feet at height h (for framing). */
function towerFaceAt(h: number): V3 { return [ROPE_X, h + (3.9 + 0.85) * 0.8, ROPE_Z - 0.86]; }

/** Sizes needed to frame people before the scene exists. */
const s0 = {
  hero: { size: 0.8, look: { head: 1.13 } } as unknown as Person,
  grandpa: { size: 0.95, look: { head: 1.05 } } as unknown as Person,
  benny: { size: 0.92, look: { head: 1.08 } } as unknown as Person,
  dentist: { size: 1.0, look: { head: 1.0 } } as unknown as Person,
  rosa: { size: 0.98, look: { head: 1.0 } } as unknown as Person,
};

const video: VideoDef<S> = {
  id: "lastbell",
  data,
  build,
  shots,
  hot: ["except", "me", "benny", "grandpa", "grandpa's", "50", "bricks", "bell", "not", "yours", "january", "second"],
};
export default video;
