// SHADOWLESS, episode 1: The Empty Boy. The stage and every shot, timed to the narration.
import * as THREE from "three";
import type { Cam, Ctx, Data, Fx, Sfx, Shot, StageBase, Times, VideoDef } from "../engine/director";
import { Atmosphere, EnvName } from "../engine/atmos";
import { clamp, smooth, smoother, group, V3 } from "../engine/kit";
import { toy, block } from "../engine/look";
import { Character } from "../engine/rig";
import { Town, Roof, Yard, fogSheet } from "../engine/town";
import { Shade, Kind } from "../engine/shadows";
import { LanternMan } from "../engine/lanternman";
import { GroundShadow } from "../engine/decals";
import { Ribbon, Aura, Motes, Leaves, Debris, Splash, Impact, Beam, halo } from "../engine/fx";
import { pose, blend, keys, walk, breathe, lookAt, mouth, Pose, STAND, KNEEL, KNEELBOTH, SIT, SPRAWL, LIE, FOURS, HUNCH, GUARD, SWINGUP, SWINGDOWN, OFFER, OFFERLOW, GRABARM, FISTBUMP, SHIELD, SLUMP, FLAIL, POINT } from "../engine/poses";
import * as C from "../engine/cast";
import type { Mood } from "../engine/face";
import data from "../data/ep1.json";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function sword(c: Character) {
  const g = new THREE.Group();
  block(g, 0.2, 2.2, 0.08, toy("#c39358"), 0, 1.3, 0, 0.035);
  block(g, 0.68, 0.15, 0.2, toy("#6a4426"), 0, 0.2, 0, 0.04);
  block(g, 0.16, 0.5, 0.16, toy("#8a3a2a"), 0, -0.12, 0, 0.04);
  g.position.set(0, -0.14, 0.05);
  g.rotation.x = Math.PI / 2;
  c.handR.add(g);
  c.props.sword = g;
  g.visible = false;
}

/** A little paper lantern on a stick for the fair. */
function paperLantern(c: Character, color: string) {
  const g = new THREE.Group();
  block(g, 0.07, 1.1, 0.07, toy("#7a5232"), 0, 0.3, 0, 0.02);
  const m = new THREE.MeshBasicMaterial({ color }); m.color.multiplyScalar(2);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), m); b.position.set(0, 1.05, 0); b.scale.y = 1.15; g.add(b);
  halo(g, color, 2.2, 0.45).position.set(0, 1.05, 0);
  g.position.set(0, -0.2, 0.15); g.rotation.x = 0.5;
  c.handR.add(g);
  c.props.lamp = g;
  g.visible = false;
}

function makeStage(root: THREE.Group) {
  const atmos = new Atmosphere();
  const town = new Town(group(root));
  const roof = new Roof(group(root));
  const yard = new Yard(group(root));
  const black = group(root);
  const sets = { town: town.root.parent!, roof: roof.root.parent!, yard: yard.root.parent!, black };

  const make = (spec: typeof C.MILO, seed: number, casts = true) => new Character(spec, root, seed, casts);
  const cast = {
    milo: make(C.MILO, 3, false), miloK: make(C.MILOKID, 3, false), soren: make(C.SOREN, 5), sorenK: make(C.SORENKID, 5), nia: make(C.NIA, 7),
    baker: make(C.BAKER, 11), farmer: make(C.FARMER, 13), granny: make(C.GRANNY, 17), tailor: make(C.TAILOR, 19), cooper: make(C.COOPER, 23),
    girl: make(C.GIRL, 29), boy: make(C.BOY, 31),
  };
  sword(cast.milo); sword(cast.soren); sword(cast.miloK); sword(cast.sorenK);
  paperLantern(cast.nia, "#ffb04a");

  const shade = (k: Kind, seed: number, o: { eye?: string; rim?: string; base?: string; puffs?: number } = {}) => new Shade(k, root, { seed, ...o });
  const shades = {
    wolf: shade("wolf", 2, { rim: "#4a2a86", eye: "#ffb52e" }),
    curl: shade("curl", 4, { rim: "#3c3a8e", eye: "#ffc44a" }),
    bear: shade("bear", 6, { rim: "#8a4aa8", eye: "#ffd36a" }),
    stag: shade("stag", 8, { rim: "#4a72c0", eye: "#bfe6ff" }),
    hawk: shade("hawk", 10, { rim: "#a0428c", eye: "#ff9ad0" }),
    cat: shade("cat", 12, { rim: "#4a3a90", eye: "#ffe27a" }),
    fox: shade("fox", 14, { rim: "#7a3040", eye: "#ffb060" }),
    bunny: shade("bunny", 16, { rim: "#3a5a8a", eye: "#c8f0ff" }),
  };
  const man = new LanternMan(root);
  const ribbons = Array.from({ length: 6 }, () => new Ribbon(root));
  const fx = {
    aura: new Aura(root), motes: new Motes(root, 420, [34, 14, 30], "#ffd28a", 0.16), embers: new Motes(root, 260, [20, 12, 16], "#ff6a3a", 0.2, true, 8),
    leaves: new Leaves(root, 90, [30, 16, 24]), debris: new Debris(root, 70), splash: new Splash(root), impact: new Impact(root), beam: new Beam(root),
    fog: fogSheet(root, "#7fbfae", 30),
  };
  const decals = [new GroundShadow(root), new GroundShadow(root), new GroundShadow(root)];

  const reset = () => {
    atmos.sunOverride = undefined;
    for (const c of Object.values(cast)) { c.reset(); c.root.rotation.order = "YXZ"; }
    for (const s of Object.values(shades)) s.reset();
    man.reset();
    ribbons.forEach((r) => r.hide());
    fx.aura.hide(); fx.motes.hide(); fx.embers.hide(); fx.debris.hide(); fx.splash.hide(); fx.impact.hide(); fx.beam.hide();
    fx.leaves.root.visible = false; fx.fog.group.visible = false;
    decals.forEach((d) => d.hide());
    town.set(0, {});
  };
  return { sets, atmos, reset, town, roof, yard, ...cast, ...shades, man, ribbons, fx, decals };
}
type S = ReturnType<typeof makeStage>;

// ---------- helpers used inside shots ----------
/** A lamp set from inside a shot (slots 0 to 3). */
function lamp(s: S, i: number, p: THREE.Vector3, color: string, power: number, reach = 30) {
  const l = s.atmos.lamps[i];
  l.position.copy(p); l.color.set(color); l.intensity = power; l.distance = reach;
}
const fairLamps = (s: S) => {
  lamp(s, 0, V(-8, 7, -8), "#ffb45a", 60, 34);
  lamp(s, 1, V(8, 7, -10), "#ff9a4a", 60, 34);
  lamp(s, 2, V(0, 8, -18), "#ffc070", 50, 36);
  lamp(s, 3, V(-2, 6, 6), "#ffb070", 30, 26);
};
/** Townspeople at their ease around the square. */
function crowd(s: S, t: number, mood: Mood = "smile") {
  const put = (c: Character, x: number, z: number, ry: number, ph: number) => {
    c.show(x, z, ry); c.face(mood, { t }); breathe(c, t, 1.4, ph); c.animate(t);
  };
  put(s.farmer, -7.5, -9, 0.5, 0); put(s.baker, 7.2, -11, -0.5, 1); put(s.granny, -4.5, -14, 0.2, 2); put(s.tailor, 4.6, -13.5, -0.3, 3); put(s.cooper, 10.5, -3.5, -1.0, 4);
}
const talk = (c: Character, t: number, who: "M" | "S" | "L", mood: Mood, o: Parameters<Character["face"]>[1] = {}) =>
  c.face(mood, { open: mouth(data.words as Data["words"], t, who), t, ...o });

/** The same framing all three times: looking up from the ground at Soren's offered hand. */
const OFFERCAM = (k: number, dz = 0): Cam => ({ p: [-0.2 * k, 1.15 * k, 7.0 * k + dz], t: [-0.15 * k, 3.2 * k, 0.8 * k + dz], fov: 47 });
function offerHand(s: S, c: Character, t: number, reach: number, mood: Mood, o: Parameters<Character["face"]>[1] = {}) {
  c.show(0.05 * c.size, 0, -0.36);
  pose(c, blend(STAND, OFFERLOW, reach));
  c.hands("offer", "R");
  c.face(mood, { lookY: 0.35, t, ...o });
  breathe(c, t, 0.7);
  c.animate(t);
}

const F = (s: number) => Math.max(0, s - 0.07);

function shots(T: Times): Shot[] {
  const list: Shot[] = [];
  /** add a shot starting when word i of line id is said */
  const on = (id: string, i: number, shot: Omit<Shot, "at">, lead = 0) => list.push({ at: Math.max(0, F(T.s(id, i)) + lead), ...shot });
  const run = (fn: (s: S, c: Ctx) => void) => (c: Ctx, s: S) => fn(s, c);

  // ---------------- 1. the hook ----------------
  const hookCast = (s: S, c: Ctx, form: number, solo = false) => {
    const t = c.t;
    s.farmer.show(-2.15, 0.2, 0.22); s.farmer.face("determined", { t }); pose(s.farmer, GUARD); s.farmer.hands("fist"); s.farmer.animate(t);
    s.tailor.show(2.15, -0.6, -0.2); s.tailor.face("smile", { t }); breathe(s.tailor, t); s.tailor.animate(t);
    s.baker.show(0.25, -2.6, -0.04); s.baker.face("smirk", { t }); pose(s.baker, { armL: [0, 0, -0.5], armR: [0, 0, 0.5], foreL: [-1.3, 0, 0.9], foreR: [-1.3, 0, -0.9] }); s.baker.animate(t);
    s.stag.show(t, -3.7, 0, -4.6, 0.42, 1.02, form, smooth((form - 0.6) * 3));
    s.bear.show(t + 1, 0.4, 0, -7.6, -0.05, 1.42, form, smooth((form - 0.65) * 3));
    s.hawk.show(t + 2, 4.1, 1.2 + Math.sin(t * 2.4) * 0.18, -4.4, -0.42, 1.0, form, smooth((form - 0.7) * 3));
    if (solo) for (const o of [s.farmer.root, s.tailor.root]) o.visible = false;
  };
  list.push({
    at: 0, set: "town", env: "day", cam: { p: [0.3, 2.5, 18.2], t: [0, 4.7, -3], fov: 46 }, to: { p: [0, 3.2, 15.8], t: [0, 5.4, -3.4], fov: 46 }, ease: "out",
    sfx: [["riser", 0, 0.35], ["sub", 0.05, 0.9], ["swell", 0.1, 0.5]],
    fx: { dof: 3, flash: 0.35, shake: 0.35, hit: 0.5, captionY: 0.8 },
    run: run((s, c) => { hookCast(s, c, smoother(clamp(0.42 + c.lt / 0.75))); s.fx.leaves.show(c.t, 0, -2, 0.7); }),
  });
  on("hook", 5, {
    set: "town", env: "day", cam: { p: [1.9, 1.5, 6.4], t: [0.15, 6.0, -6.2], fov: 46 }, to: { p: [1.0, 1.3, 5.6], t: [0.2, 7.0, -6.6], fov: 48 }, ease: "out",
    sfx: [["growl", 0.02, 0.8], ["boom", 0.04, 0.5]], fx: { shake: 0.6, hit: 0.04, dof: 4, captionY: 0.82 },
    run: run((s, c) => {
      hookCast(s, c, 1, true);
      const rear = smooth(c.lt / 0.3);
      s.bear.show(c.t + 1, 0.4, rear * 0.5, -7.6, -0.05, 1.42 + rear * 0.12, 1, 1);
      s.bear.root.rotation.x = -0.07 * rear;
    }),
  });
  on("except", 0, {
    set: "town", env: "day", cam: { p: [-1.4, 4.6, 11.4], t: [0.1, 2.9, -2.2], fov: 42 }, to: { p: [0.9, 4.2, 10.6], t: [0.1, 2.9, -2.2], fov: 42 }, ease: "linear",
    sfx: [["pop", 0.05, 0.4], ["bounce", 0.3, 0.3]], fx: { dof: 5 },
    run: run((s, c) => {
      const t = c.t, hop = (p: number) => Math.abs(Math.sin(t * 6.5 + p)) * 0.55;
      s.boy.show(-0.9, 0.3, 0.55); s.boy.face("happy", { t }); pose(s.boy, { armR: [-1.0, 0, 0.3], foreR: [-0.4, 0, 0] }); s.boy.animate(t);
      s.girl.show(1.5, -0.6, -0.4); s.girl.face("happy", { t }); pose(s.girl, { armL: [-0.7, 0, -0.5], armR: [-0.7, 0, 0.5] }); s.girl.animate(t);
      s.granny.show(-2.0, -3.6, 0.3); s.granny.face("smile", { t }); breathe(s.granny, t); s.granny.animate(t);
      s.fox.show(t, 0.55, hop(0), 1.4, -0.5, 1.0, 1);
      s.bunny.show(t + 1, 2.7, hop(1.7), 0.5, -0.7, 0.85, 1);
      s.cat.show(t + 2, -2.6, 0, -5.4, 0.3, 2.3, 1);
      s.fx.leaves.show(t, 0, -2, 0.7);
    }),
  });
  on("except", 2, {
    set: "town", env: "day", cam: { p: [0, 15.2, 11.6], t: [0, 0.4, 0.6], fov: 34 }, to: { p: [0, 14.0, 10.7], t: [0, 0.4, 0.6], fov: 33 }, ease: "out",
    sfx: [["sub", 0.04, 0.7], ["heartbeat", 0.15, 0.7]], fx: { dof: 3, sat: 1.12 },
    run: run((s, c) => {
      const t = c.t;
      // the two neighbours throw long beast shadows toward us; there is nothing in front of Milo
      s.atmos.sunOverride = [0.4, 14, 2.5];
      s.milo.show(0, 0, 0); s.milo.face("sad", { lookY: 0.25, t }); breathe(s.milo, t); s.milo.animate(t);
      s.baker.show(-1.8, -0.1, 0.14); s.baker.face("calm", { t }); breathe(s.baker, t, 1, 1); s.baker.animate(t);
      s.cooper.show(1.8, -0.1, -0.14); s.cooper.face("calm", { t }); breathe(s.cooper, t, 1, 2); s.cooper.animate(t);
      s.decals[0].show("stag", -1.62, 0.25, Math.PI - 0.04, 2.3, 4.6, 0.8);
      s.decals[1].show("bear", 1.62, 0.25, Math.PI + 0.04, 2.3, 4.6, 0.8);
    }),
  });
  on("empty", 0, {
    set: "town", env: "day", cam: { p: [0.1, 7.8, 12.4], t: [0, 3.55, -0.6], fov: 33 }, to: { p: [0, 7.2, 11.0], t: [0, 3.75, -0.5], fov: 33 },
    sfx: [["whisper", 0.1, 0.7]], fx: { dof: 9, sharp: [0, 4.6, 0.6], sat: 0.96, vignette: 0.45 },
    run: run((s, c) => {
      const t = c.t;
      s.milo.show(0, 0, 0); s.milo.face("sad", { lookY: -0.6, lookX: -0.2, t }); pose(s.milo, SLUMP); breathe(s.milo, t); s.milo.animate(t);
      s.boy.show(-2.15, -3.7, 0.5); s.boy.face("smirk", { t }); pose(s.boy, POINT); s.boy.hands("point", "R"); s.boy.animate(t);
      s.girl.show(2.15, -4.0, -0.55); s.girl.face("laugh", { t }); pose(s.girl, { armR: [-1.5, 0, -0.5], foreR: [-1.6, 0, 0] }); s.girl.animate(t);
      s.tailor.show(3.6, -6.5, -0.4); s.tailor.face("cold", { lookX: -0.8, t }); s.tailor.animate(t);
      s.farmer.show(-3.8, -7, 0.35); s.farmer.face("cold", { lookX: 0.8, t }); s.farmer.animate(t);
      s.fox.show(t, -3.2, 0, -2.4, 0.4, 0.95, 1);
      s.cat.show(t, 3.1, 0, -2.6, -0.4, 1.15, 1);
    }),
  });

  // ---------------- 2. the only friend (a memory) ----------------
  on("onekid", 0, {
    set: "town", env: "memory", cam: { p: [-2.0, 4.6, 6.4], t: [-6.0, 1.7, -4.4], fov: 40 }, to: { p: [-2.6, 4.0, 5.4], t: [-6.0, 1.7, -4.4], fov: 40 },
    sfx: [["shimmer", 0, 0.7], ["whoosh", 0, 0.3]], fx: { flash: 0.5, flashColor: "#fff2d8", sepia: 0.22, dof: 6, vignette: 0.5 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "day" });
      // Milo sits alone against the fountain while the others play far off
      s.miloK.show(-6.1, -3.9, 0.35); pose(s.miloK, { ...SIT, head: [0.34, 0, 0.06] }); s.miloK.face("sad", { lookY: -0.6, t }); s.miloK.animate(t);
      s.boy.show(3.5, -12, -0.6); pose(s.boy, walk(t * 7)); s.boy.face("happy"); s.boy.animate(t);
      s.girl.show(5.5, -13, -1.2); pose(s.girl, walk(t * 7 + 2)); s.girl.face("happy"); s.girl.animate(t);
      s.fox.show(t, 2.2, Math.abs(Math.sin(t * 6)) * 0.4, -11, -0.6, 1, 1);
      s.fx.leaves.show(t, -5, -4, 0.6);
      s.fx.motes.show(t, -5, 0, -4, 0.2, 0.5, "#ffdca0", 0.7);
    }),
  });
  on("onekid", 4, {
    set: "town", env: "memory", cam: { p: [-4.2, 2.7, 3.2], t: [-5.6, 1.85, -3.8], fov: 36 }, to: { p: [-4.5, 2.5, 2.4], t: [-5.55, 1.9, -3.8], fov: 36 },
    sfx: [["thud", 0.42, 0.35]], fx: { sepia: 0.22, dof: 7, vignette: 0.5 },
    run: run((s, c) => {
      const t = c.t;
      const sit = smooth((c.lt - 0.05) / 0.5);
      s.miloK.show(-6.35, -3.9, 0.45); pose(s.miloK, { ...SIT, head: [0.34 - 0.44 * sit, 0.55 * sit, 0] }); s.miloK.face(c.lt < 0.55 ? "sad" : "awe", { lookX: 0.7 * sit, t }); s.miloK.animate(t);
      s.sorenK.show(-4.85, -3.75, -0.45); pose(s.sorenK, blend(STAND, { ...SIT, head: [-0.05, -0.55, 0] }, sit)); s.sorenK.face("grin", { lookX: -0.7, t }); s.sorenK.animate(t);
      s.fx.leaves.show(t, -5, -4, 0.6);
      s.fx.motes.show(t, -5, 0, -4, 0.2, 0.5, "#ffdca0", 0.7);
    }),
  });
  on("onekid", 8, {
    set: "town", env: "memory", cam: OFFERCAM(0.62), to: { p: [-0.12, 0.73, 4.05], t: [-0.09, 1.99, 0.5], fov: 47 }, ease: "out",
    sfx: [["ding", 0.03, 0.5], ["swish", 0, 0.3]], fx: { sepia: 0.18, dof: 6, sharp: [0, 2.6, 0.9], captionY: 0.86, drift: 0.6 },
    run: run((s, c) => {
      s.town.set(c.t, { windows: "day", stall: false });
      offerHand(s, s.sorenK, c.t, smooth((c.lt + 0.12) / 0.35), "grin");
      s.fx.motes.show(c.t, 0, 0, -1, 0.2, 0.5, "#ffdca0", 0.8);
    }),
  });

  // ---------------- 3. his wolf ----------------
  on("wolf", 0, {
    set: "town", env: "golden", cam: { p: [2.4, 1.1, 7.2], t: [-0.8, 4.8, -4], fov: 46 }, to: { p: [2.8, 0.8, 8.0], t: [-1.3, 5.6, -5], fov: 48 },
    sfx: [["growl", 0.35, 0.6], ["swell", 0, 0.7], ["sub", 0.3, 0.6]], fx: { shake: 0.25, hit: 0.35, dof: 4 },
    run: run((s, c) => {
      const t = c.t, k = smooth((c.lt + 0.1) / 0.8);
      s.sorenK.show(0, 0, 0.3); s.sorenK.face("smirk", { t }); pose(s.sorenK, { armL: [0, 0, -0.35], armR: [0, 0, 0.35], foreL: [-0.9, 0, 0.5], foreR: [-0.9, 0, -0.5] }); s.sorenK.animate(t);
      s.wolf.show(t, -2.6, 0, -7.2, 0.4, 1.0 + k * 0.6, 0.45 + k * 0.55, smooth(k * 2 - 0.5));
      s.fx.leaves.show(t, 0, -2, 0.9);
    }),
  });
  on("wolf", 5, {
    set: "town", env: "golden", cam: { p: [3.4, 1.0, 17], t: [-1.6, 8.5, -24], fov: 58 }, to: { p: [1.6, 1.0, 19], t: [-2.0, 15.0, -26], fov: 62 }, ease: "out",
    sfx: [["howl", 0.15, 0.8], ["boom", 0.05, 0.6], ["whoosh", 0, 0.5]], fx: { shake: 0.45, hit: 0.1, dof: 0, captionY: 0.82, bloom: 0.75 },
    run: run((s, c) => {
      const t = c.t, k = smooth((c.lt + 0.15) / 1.0);
      s.sorenK.show(0.5, 1, Math.PI); s.sorenK.face("smirk", { t }); s.sorenK.animate(t);
      s.miloK.show(-1.1, 1.4, Math.PI - 0.1); s.miloK.face("awe", { t }); s.miloK.animate(t);
      s.wolf.show(t, -8.4, 0, -25, 0.62, 2.6 + k * 2.05, 0.5 + k * 0.5, 1);
    }),
  });
  on("curl", 0, {
    set: "roof", env: "night", cam: { p: [5.8, 9.8, 11.4], t: [-0.6, 1.0, 0.4], fov: 44 }, to: { p: [1.0, 8.6, 13.0], t: [-0.4, 1.0, 0.4], fov: 42 }, ease: "out",
    sfx: [["wind", 0, 0.5], ["shimmer", 0.1, 0.4]], fx: { flash: 0.25, flashColor: "#9ab4ff", dof: 5, sharp: [0, 2, 0.4] },
    run: run((s, c) => {
      const t = c.t;
      s.curl.show(t, 0, 0, 0, -2.85, 1, 1, 0.75 + Math.sin(t * 0.8) * 0.1);
      s.miloK.show(-0.75, 0.3, 0.3); pose(s.miloK, { ...SIT, torso: [-0.2, 0, 0.05], head: [-0.2, 0.2, 0.1] }); s.miloK.face("asleep", { t }); s.miloK.animate(t);
      s.sorenK.show(0.75, 0.3, -0.3); pose(s.sorenK, { ...SIT, torso: [-0.2, 0, -0.05], head: [-0.3, -0.2, -0.1] }); s.sorenK.face("soft", { lookY: 0.6, t }); s.sorenK.animate(t);
      s.fx.motes.show(t, 0, 0.3, 0, 0.18, 0.7, "#b8ccff", 0.7);
      lamp(s, 0, V(0, 3.4, 2.4), "#8fa8ff", 9, 12);
    }),
  });
  const roofKids = (s: S, c: Ctx, sm: Mood, mm: Mood, turn: number) => {
    const t = c.t;
    s.curl.show(t, 0, 0, 0, -2.85, 1, 1, 0.8);
    s.miloK.show(-0.82, 0.35, 0.12); pose(s.miloK, { ...SIT, head: [-0.05, 0.55 * turn, 0] }); s.miloK.face(mm, { lookX: 0.6 * turn, t }); breathe(s.miloK, t, 1, 1); s.miloK.animate(t);
    s.sorenK.show(0.82, 0.35, -0.12); pose(s.sorenK, { ...SIT, head: [-0.28 * (1 - turn), -0.55 * turn, 0] }); talk(s.sorenK, t, "S", sm, { lookX: -0.6 * turn, lookY: 0.5 * (1 - turn) }); breathe(s.sorenK, t); s.sorenK.animate(t);
    s.fx.motes.show(t, 0, 0.3, 0, 0.18, 0.7, "#b8ccff", 0.7);
    lamp(s, 0, V(0.5, 3.0, 3.0), "#a8bcff", 10, 11);
  };
  on("lost", 0, {
    set: "roof", env: "night", cam: { p: [2.6, 4.9, 5.6], t: [0.55, 2.15, 0.2], fov: 32 }, to: { p: [2.1, 4.6, 5.0], t: [0.6, 2.2, 0.2], fov: 32 },
    fx: { dof: 9, sharp: [0.82, 2.2, 0.8] },
    run: run((s, c) => roofKids(s, c, "soft", "calm", smooth((T.s("lost", 7) - c.t) < 0 ? 1 : 0.15))),
  });
  on("comes", 0, {
    set: "roof", env: "night", cam: { p: [0.3, 5.8, 7.8], t: [0, 2.0, 0.2], fov: 37 }, to: { p: [0, 5.1, 6.8], t: [0, 2.05, 0.2], fov: 37 },
    fx: { dof: 6, sharp: [0, 2.3, 0.8], captionY: 0.82 },
    run: run((s, c) => roofKids(s, c, "smile", "soft", 1)),
  });
  on("promised", 0, {
    set: "roof", env: "night", cam: { p: [0.1, 5.0, 6.4], t: [0, 1.75, 0.55], fov: 33 }, to: { p: [0, 4.5, 5.6], t: [0, 1.75, 0.65], fov: 33 },
    sfx: [["thud", 0.28, 0.5], ["sparkle", 0.3, 0.7]], fx: { dof: 8, sharp: [0, 2.1, 1.0], flash: 0.3, flashAt: 0.3, flashColor: "#bcd0ff" },
    run: run((s, c) => {
      const t = c.t, reach = smooth((c.lt - 0.02) / 0.3);
      s.curl.show(t, 0, 0, 0, -2.85, 1, 1, 1);
      s.miloK.show(-1.12, 0.45, 0.72); pose(s.miloK, blend(SIT, { ...SIT, armL: [-1.25, 0, 0.15], foreL: [-0.35, 0, 0.25], head: [0.02, -0.15, 0] }, reach)); s.miloK.face("determined", { lookX: 0.5, t }); s.miloK.hands("fist", "L"); s.miloK.animate(t);
      s.sorenK.show(1.12, 0.45, -0.72); pose(s.sorenK, blend(SIT, { ...SIT, armR: [-1.25, 0, -0.15], foreR: [-0.35, 0, -0.25], head: [0.02, 0.15, 0] }, reach)); s.sorenK.face("smile", { lookX: -0.5, t }); s.sorenK.hands("fist", "R"); s.sorenK.animate(t);
      s.fx.impact.show(c.lt - 0.3, V(0, 1.55, 1.7), c.camera, 0.09);
      s.fx.motes.show(t, 0, 0.3, 0, 0.18, 0.7, "#b8ccff", 0.7);
      lamp(s, 0, V(0, 2.6, 3.4), "#a8bcff", 12, 11);
    }),
  });

  // ---------------- 4. eight years ----------------
  const spar = (s: S, c: Ctx, a: Character, b: Character, k: number, phase: number) => {
    // two fighters facing each other across the ring; swords meet on the beat
    const t = c.t, z = a.size;
    const beat = (t * 2.2 + phase) % 1;
    const swing = beat < 0.55 ? smooth(beat / 0.55) : 1 - smooth((beat - 0.55) / 0.45);
    a.show(-1.75 * z - (1 - swing) * 0.5 * z, 0, Math.PI / 2 - 0.25); b.show(1.75 * z + (1 - swing) * 0.3 * z, 0, -Math.PI / 2 + 0.25);
    pose(a, blend(SWINGUP, SWINGDOWN, swing)); pose(b, blend(SWINGDOWN, GUARD, swing));
    for (const f of [a, b]) { f.props.sword.visible = true; f.hands("fist", "R"); f.face(f === a ? "determined" : "grin", { t }); f.wind = 0.5 * k; f.animate(t); }
    const hit = beat - 0.55;
    if (hit >= 0 && hit < 0.18) s.fx.impact.show(hit * 1.4, V(0, 3.2 * z, 0.6), c.camera, 0.55 * z);
  };
  on("train", 0, {
    set: "yard", env: "golden", cam: { p: [1.4, 2.1, 9.4], t: [0, 1.9, 0], fov: 38 }, to: { p: [-0.6, 2.0, 8.6], t: [0, 2.0, 0], fov: 38 }, ease: "linear",
    sfx: [["rim", 0.2, 0.8], ["swish", 0.05, 0.6], ["rim", 0.66, 0.8], ["swish", 0.52, 0.6]], fx: { flash: 0.35, dof: 5 },
    run: run((s, c) => { spar(s, c, s.miloK, s.sorenK, 1, 0.11); s.fx.leaves.show(c.t, 0, 0, 1.2); }),
  });
  on("train", 4, {
    set: "yard", env: "golden", cam: { p: [-1.6, 3.4, 15.4], t: [0, 3.2, 0], fov: 39 }, to: { p: [1.0, 3.2, 14.0], t: [0, 3.4, 0], fov: 39 }, ease: "linear",
    sfx: [["whoosh", 0, 0.7], ["rim", 0.22, 1.0], ["boom", 0.22, 0.35], ["rim", 0.68, 0.9]], fx: { flash: 0.5, flashColor: "#ffe6c0", dof: 4, shake: 0.3, hit: 0.22 },
    run: run((s, c) => { spar(s, c, s.milo, s.soren, 1.4, 0.0); s.fx.leaves.show(c.t, 0, 0, 1.6); s.wolf.show(c.t, 4.6, 0, -6.0, -0.55, 1.15, 1, 1); }),
  });
  on("won", 0, {
    set: "yard", env: "golden", cam: { p: [-4.4, 1.3, 9.0], t: [0.3, 3.0, -0.6], fov: 42 }, to: { p: [-3.6, 1.1, 8.0], t: [0.4, 3.2, -0.6], fov: 42 }, ease: "out",
    sfx: [["swish", 0, 0.8], ["thud", 0.18, 1.0], ["growl", 0.6, 0.4]], fx: { shake: 0.6, hit: 0.18, dof: 4 },
    run: run((s, c) => {
      const t = c.t, fall = smooth(c.lt / 0.22);
      s.milo.show(-1.5 - fall * 0.5, 0.6, 1.25); pose(s.milo, blend(FLAIL, SPRAWL, fall)); s.milo.face(c.lt < 0.3 ? "strain" : "hurt", { t, bruise: 0.25 }); s.milo.animate(t);
      s.soren.show(1.45, -0.5, -1.0); pose(s.soren, { armR: [-0.25, 0, 0.25], armL: [0, 0, -0.2], torso: [0.06, 0, 0], head: [0.2, 0, -0.1] }); s.soren.props.sword.visible = true; s.soren.hands("fist", "R"); s.soren.face("smirk", { lookY: -0.3, t }); s.soren.animate(t);
      s.wolf.show(t, 2.8, 0, -6.2, -0.45, 1.35, 1, 1);
      s.fx.leaves.show(t, 0, 0, 0.8);
      s.fx.motes.show(t, 0, 0, 0, 0.5, 0.4, "#ffdca0", 0.7 * (1 - fall * 0.3));
    }),
  });
  on("hand", 0, {
    set: "yard", env: "golden", cam: OFFERCAM(1), to: { p: [-0.2, 1.25, 6.6], t: [-0.15, 3.25, 0.8], fov: 47 },
    sfx: [["swish", 0.35, 0.3]], fx: { dof: 6, sharp: [0, 3.2, 1.6], captionY: 0.86, drift: 0.6 },
    run: run((s, c) => {
      offerHand(s, s.soren, c.t, smooth((c.lt - 0.3) / 0.8), "smile");
      s.fx.motes.show(c.t, 0, 0, -2, 0.2, 0.6, "#ffdca0", 0.8);
      s.fx.leaves.show(c.t, 0, -5, 0.5);
    }),
  });
  on("hand", 10, {
    set: "yard", env: "golden", cam: { p: [-0.6, 2.7, 6.6], t: [-0.35, 3.8, 1.0], fov: 37 }, to: { p: [-0.55, 2.8, 6.0], t: [-0.35, 3.9, 1.0], fov: 37 },
    fx: { dof: 9, sharp: [0, 3.9, 1.7], captionY: 0.14, drift: 0.6 },
    run: run((s, c) => { offerHand(s, s.soren, c.t, 1, "grin"); talk(s.soren, c.t, "S", "grin", { lookY: 0.35 }); s.fx.motes.show(c.t, 0, 0, -2, 0.2, 0.6, "#ffdca0", 0.8); }),
  });
  on("again", 0, {
    set: "yard", env: "golden", cam: { p: [2.6, 5.5, 8.2], t: [0, 2.05, 0], fov: 34 }, to: { p: [2.1, 5.1, 7.4], t: [0, 2.1, 0.1], fov: 34 },
    sfx: [["thud", 0.3, 0.4], ["ding", 0.32, 0.45]], fx: { dof: 8, sharp: [0, 2.4, 0.4] },
    run: run((s, c) => {
      const t = c.t, up = smooth((c.lt - 0.05) / 0.45);
      s.milo.show(0, 0, 0.1); pose(s.milo, { ...SPRAWL, head: [-0.55, -0.1, 0], armR: [-2.0 * up + 0.6 * (1 - up), 0, 0.1], foreR: [-0.2, 0, 0] }); s.milo.face("grin", { lookY: 0.8, bruise: 0.25, t }); s.milo.hands("open", "R"); s.milo.animate(t);
      s.fx.leaves.show(t, 0, 0, 0.5);
    }),
  });

  // ---------------- 5. the harvest fair ----------------
  const fairFolk = (s: S, c: Ctx) => {
    const t = c.t;
    s.farmer.show(-6.2, -5, 0.6); pose(s.farmer, walk(t * 5, 0.3)); s.farmer.face("happy", { t }); s.farmer.animate(t);
    s.baker.show(6.0, -7, -0.7); s.baker.face("laugh", { t }); breathe(s.baker, t, 2); s.baker.animate(t);
    s.granny.show(-4.2, -11, 0.3); s.granny.face("smile", { t }); s.granny.animate(t);
    s.tailor.show(4.0, -10.5, -0.2); s.tailor.face("happy", { t }); pose(s.tailor, { armR: [-1.6, 0, 0.5], foreR: [-0.6, 0, 0] }); s.tailor.animate(t);
    s.cooper.show(-8.5, -10, 0.8); s.cooper.face("laugh", { t }); s.cooper.animate(t);
    s.boy.show(3.0 + Math.sin(t * 1.4) * 1.5, -4.5, Math.sin(t * 1.4) > 0 ? 1.4 : -1.4); pose(s.boy, walk(t * 9, 0.6)); s.boy.face("happy"); s.boy.animate(t);
    s.girl.show(-2.6, -6.5, 0.6); s.girl.face("happy", { t }); pose(s.girl, { armL: [-2.4, 0, -0.5], armR: [-2.4, 0, 0.5], by: Math.abs(Math.sin(t * 6)) * 0.3 }); s.girl.animate(t);
    s.fox.show(t, 4.4 + Math.sin(t * 1.4 + 0.6) * 1.5, Math.abs(Math.sin(t * 8)) * 0.3, -4.2, 1.2, 0.9, 1);
    s.bear.show(t, 7.8, 0, -13, -0.5, 0.9, 1, 0.8);
    s.stag.show(t, -8.6, 0, -13.5, 0.5, 0.75, 1, 0.8);
  };
  on("fair", 0, {
    set: "town", env: "fair", cam: { p: [-4, 9.6, 21], t: [0, 4.4, -9], fov: 42 }, to: { p: [0.6, 5.4, 14.5], t: [0, 4.0, -6], fov: 44 }, ease: "out",
    sfx: [["murmur", 0, 0.8], ["bell_chime", 0.1, 0.5], ["whoosh", 0, 0.5]], fx: { flash: 0.3, flashColor: "#ffcf90", dof: 3, bloom: 1.05 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { fair: true });
      fairLamps(s);
      fairFolk(s, c);
      s.soren.show(0.9, -1.6, -0.1); s.soren.face("smile", { lookX: -0.4, t }); s.soren.animate(t);
      s.milo.show(-2.2, -2.2, 0.25); s.milo.face("smile", { lookX: 0.4, t }); s.milo.animate(t);
      s.nia.show(2.9, -0.8, -0.35); s.nia.face("happy", { t }); s.nia.props.lamp.visible = true; pose(s.nia, { armR: [-1.1, 0, 0.2], foreR: [-0.5, 0, 0], by: Math.abs(Math.sin(t * 5)) * 0.15 }); s.nia.animate(t);
      s.fx.embers.show(t, 0, 0, -6, 0.8, 0.8, "#ffb45a", 0.9);
    }),
  });
  on("lights", 0, {
    set: "town", env: "fair", cam: { p: [0.6, 5.0, 14.5], t: [0, 4.6, -8], fov: 46 }, to: { p: [0.4, 4.6, 13.4], t: [0, 4.4, -8], fov: 46 }, ease: "linear",
    sfx: [["powerdown", 0.02, 0.6], ["click", 0.06, 0.6], ["click", 0.2, 0.6], ["click", 0.33, 0.6], ["click", 0.45, 0.6], ["click", 0.57, 0.6], ["click", 0.68, 0.7]], fx: { dof: 3, hideCaptions: false },
    run: run((s, c) => {
      const t = c.t;
      const left = Math.max(0, 6 - Math.floor(c.lt / 0.12));
      s.town.set(t, { fair: true, lights: left, windows: left > 2 ? "warm" : "off" });
      const k = left / 6;
      lamp(s, 0, V(-8, 7, -8), "#ffb45a", 60 * k, 34); lamp(s, 1, V(8, 7, -10), "#ff9a4a", 60 * k, 34); lamp(s, 2, V(0, 8, -18), "#ffc070", 50 * k, 36);
      s.atmos.hemi.intensity = 0.55 + 0.6 * k;
      s.atmos.sun.intensity = 0.5 + 1.0 * k;
      fairFolk(s, c);
      for (const f of [s.farmer, s.baker, s.granny, s.tailor, s.cooper, s.girl, s.boy]) if (left < 4) f.face("worried", { t });
      s.soren.show(0.9, -1.6, -0.1); s.soren.face(left < 4 ? "worried" : "smile", { t }); s.soren.animate(t);
      s.milo.show(-2.2, -2.2, 0.25); s.milo.face(left < 4 ? "shock" : "smile", { t }); s.milo.animate(t);
      s.nia.show(2.9, -0.8, -0.35); s.nia.face(left < 4 ? "fear" : "happy", { t }); s.nia.props.lamp.visible = left > 0; s.nia.animate(t);
    }),
  });
  on("lights", 4, {
    set: "town", env: "dark", cam: { p: [0, 3.0, 16], t: [0.3, 3.4, -10], fov: 34 }, to: { p: [0, 3.0, 12.5], t: [0.3, 3.4, -10], fov: 32 }, ease: "linear",
    sfx: [["sting", 0.05, 0.5], ["hum", 0.05, 0.7], ["bong", 0.1, 0.35]], fx: { dof: 0, bloom: 1.35, hit: 0, flash: 0 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      s.man.show(0.5, -17, 0.0).curl("R", 0.6);
      pose2(s, { armR: [-0.75, 0, 0.35], foreR: [-0.55, 0, 0] });
      s.man.animate(t, { power: 1.25 });
      lamp(s, 0, s.man.lamp().add(V(0, 0.2, 0.6)), "#4dffb0", 70, 26);
      s.fx.fog.show(t, 0, -8, 0.14);
    }),
  });
  const approach = (s: S, c: Ctx, z: number, o: { power?: number } = {}) => {
    const t = c.t;
    s.town.set(t, { fair: true, lights: 0, windows: "off" });
    const bob = Math.abs(Math.sin(t * 2.6)) * 0.12;
    s.man.show(0.3, z, -0.04, bob);
    pose2(s, { armR: [-0.62, 0, 0.42], foreR: [-0.7, 0, 0] });
    s.man.animate(t, { power: o.power ?? 1.2, wind: 0.45 });
    lamp(s, 0, s.man.lamp().add(V(0.3, 0.3, 0.8)), "#4dffb0", 55, 24);
    lamp(s, 1, V(-6, 6, z - 2), "#1f8a78", 25, 24);
    s.fx.fog.show(t, 0, z + 4, 0.17);
  };
  on("walked", 0, {
    set: "town", env: "dark", cam: { p: [2.6, 1.0, 8.2], t: [0, 5.0, -4], fov: 46 }, to: { p: [1.9, 0.8, 7.6], t: [0.2, 5.6, -2], fov: 46 }, ease: "linear",
    sfx: [["steps", 0.1, 0.8], ["wind", 0, 0.5], ["creak", 0.5, 0.35]], fx: { dof: 3, bloom: 1.25, shake: 0.0 },
    run: run((s, c) => approach(s, c, -7 + c.lt * 1.45)),
  });
  // shadows are dragged out of people and into the lantern
  const pull = (s: S, c: Ctx, k: number, victims: { who: Character; x: number; z: number; ry: number; shade: Shade; sx: number; sz: number; sc: number }[]) => {
    const t = c.t;
    const to = s.man.lamp();
    victims.forEach((v, i) => {
      const kk = clamp(k * 1.25 - i * 0.12);
      v.who.show(v.x, v.z, v.ry); pose(v.who, blend(STAND, SHIELD, smooth(kk * 2.2))); v.who.face(kk > 0.7 ? "empty" : kk > 0.1 ? "fear" : "worried", { t }); v.who.animate(t);
      v.shade.show(t + i, v.sx, 0, v.sz, v.ry, v.sc, 1, 1).suck(to, smooth(kk), 9);
      const from = V(v.x, 0.3, v.z);
      s.ribbons[i].draw([from, from.clone().lerp(to, 0.35).add(V(0, 2.6 - i, 1.2)), from.clone().lerp(to, 0.7).add(V(0, 1.2 + i * 0.5, -0.6)), to], c.camera, t, clamp(kk * 1.6 - 0.6), clamp(kk * 1.7), 0.42, 0.6, i * 2.1);
    });
  };
  const fairVictims = (s: S) => [
    { who: s.farmer, x: -2.0, z: -0.4, ry: 1.15, shade: s.stag, sx: -4.6, sz: -2.0, sc: 0.8 },
    { who: s.baker, x: -2.9, z: -4.4, ry: 0.9, shade: s.bear, sx: -4.2, sz: -7.6, sc: 1.0 },
    { who: s.granny, x: -0.8, z: -4.8, ry: 0.5, shade: s.cat, sx: -1.0, sz: -7.0, sc: 2.0 },
  ];
  const manAt = (s: S, c: Ctx, x: number, z: number, ry: number, arm: Pose = { armR: [-1.15, 0, 0.3], foreR: [-0.35, 0, 0] }) => {
    s.man.show(x, z, ry);
    pose2(s, arm);
    s.man.animate(c.t, { power: 1.4, wind: 0.5 });
  };
  on("ripped", 0, {
    set: "town", env: "dark", cam: { p: [0.9, 3.9, 16.6], t: [0.0, 4.2, -2], fov: 46 }, to: { p: [0.4, 3.7, 15.6], t: [-0.1, 4.3, -2], fov: 46 }, ease: "linear",
    sfx: [["beam", 0, 0.8], ["gasp", 0.35, 0.7]], fx: { dof: 3, bloom: 1.25 },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      manAt(s, c, 2.5, -1.6, -1.1);
      const lampPos = s.man.lamp();
      const sweep = smooth(c.lt / c.len);
      s.fx.beam.show(c.t, lampPos, V(-3.2 + sweep * 1.4, 0.2, -4 + sweep * 3.6), 2.4, 0.4);
      pull(s, c, clamp((c.lt - c.len * 0.55) / 1.2) * 0.18, fairVictims(s));
      lamp(s, 0, lampPos, "#4dffb0", 30, 20);
      s.fx.fog.show(c.t, 0, -2, 0.12);
    }),
  });
  on("ripped", 4, {
    set: "town", env: "dark", cam: { p: [0.2, 2.4, 14.0], t: [-0.3, 4.7, -2.4], fov: 50 }, to: { p: [-1.2, 2.1, 12.6], t: [-0.2, 4.9, -2.4], fov: 50 }, ease: "smooth",
    sfx: [["rip", 0.0, 1.0], ["rip", 0.45, 0.8], ["rip", 0.95, 0.7], ["riser", 0.1, 0.45]], fx: { dof: 2, shake: 0.22, bloom: 1.3, captionY: 0.82 },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      manAt(s, c, 2.7, -1.4, -1.15, { armR: [-1.75, 0, 0.25], foreR: [-0.15, 0, 0] });
      pull(s, c, clamp(0.16 + (c.lt / c.len) * 0.95), fairVictims(s));
      lamp(s, 0, s.man.lamp(), "#4dffb0", 48, 22);
      s.fx.fog.show(c.t, 0, -2, 0.12);
      s.fx.motes.show(c.t, 0, 0, -2, 1.6, 0.9, "#7dffc8", 0.6);
    }),
  });
  on("wake", 0, {
    set: "town", env: "dark", cam: { p: [-2.6, 8.6, 8.8], t: [-1.6, 0.2, -3.2], fov: 42 }, to: { p: [1.4, 9.6, 8.0], t: [-0.6, 0.2, -3.4], fov: 42 }, ease: "linear",
    sfx: [["thud", 0.05, 0.7], ["wind", 0, 0.6], ["bong", 0.2, 0.3]], fx: { sat: 0.72, dof: 4, sharp: [-1.4, 0.6, -2.6] },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      const down = (who: Character, x: number, z: number, ry: number) => { who.show(x, z, ry); pose(who, LIE); who.face("asleep", {}); who.wind = 0.02; who.animate(t); };
      down(s.farmer, -3.6, -1.6, 0.9); down(s.baker, 0.4, -4.6, -0.6); down(s.granny, -4.4, -6.4, 2.4); down(s.tailor, 2.6, -1.2, 1.9); down(s.cooper, -0.6, -0.4, -2.2); down(s.boy, -2.0, -3.8, 0.2); down(s.girl, 1.6, -7.0, -1.4);
      lamp(s, 0, V(3.5, 4.0, -3), "#3fdc9c", 45, 18);
      s.fx.fog.show(t, -1, -3, 0.2);
    }),
  });

  // ---------------- 6. Nia ----------------
  const niaSpot: V3 = [-0.6, 0, -0.6];
  on("nia", 0, {
    set: "town", env: "dark", cam: { p: [1.6, 3.4, 7.6], t: [-0.55, 2.25, -0.6], fov: 34 }, to: { p: [1.0, 3.2, 6.6], t: [-0.55, 2.3, -0.6], fov: 34 },
    sfx: [["heartbeat", 0.2, 0.7], ["hum", 0.4, 0.5]], fx: { dof: 7, sharp: [-0.6, 2.7, -0.2] },
    run: run((s, c) => {
      const t = c.t, lit = smooth((c.lt - 0.55) / 0.7);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      s.nia.show(niaSpot[0], niaSpot[2], 0.15); s.nia.props.lamp.visible = true; pose(s.nia, { armR: [-1.0, 0, 0.1], foreR: [-0.6, 0, 0], head: [0.02 - lit * 0.15, -0.5 * lit, 0] }); s.nia.face(lit > 0.5 ? "fear" : "worried", { lookX: -0.8 * lit, t }); s.nia.animate(t);
      s.bunny.show(t, niaSpot[0] + 1.25, 0, niaSpot[2] - 0.5, -0.3, 0.92, 1, 1);
      lamp(s, 0, V(-5, 4, 1.5), "#4dffb0", 45 * lit, 18);
      lamp(s, 1, V(0.2, 2.8, 1.4), "#ffb060", 6, 7);
      s.fx.fog.show(t, 0, 0, 0.1);
    }),
  });
  on("nia", 4, {
    set: "town", env: "dark", cam: { p: [2.2, 4.4, 8.6], t: [-0.8, 1.5, -1.0], fov: 40 }, to: { p: [1.6, 6.2, 6.0], t: [-0.9, 0.7, -1.9], fov: 40 }, ease: "smooth",
    sfx: [["rip", 0.0, 1.0], ["thud", 0.62, 0.8], ["gasp", 0.1, 0.8]], fx: { dof: 6, sharp: [-0.8, 1.0, 0], shake: 0.3, hit: 0.62 },
    run: run((s, c) => {
      const t = c.t, fall = smooth((c.lt - 0.12) / 0.55);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      s.man.show(-7.2, -3.4, 1.15); pose2(s, { armR: [-1.55, 0, 0.2], foreR: [-0.2, 0, 0] }); s.man.animate(t, { power: 1.5 });
      const to = s.man.lamp();
      s.nia.show(niaSpot[0], niaSpot[2], 0.15);
      pose(s.nia, { rx: -1.45 * fall, lift: 0.5 * fall, armL: [-0.6 * fall, 0, -0.9 * fall], armR: [-0.8 * fall, 0, 0.9 * fall], head: [-0.3 * fall, 0, 0.15 * fall] });
      s.nia.face(fall > 0.75 ? "asleep" : "shock", {}); s.nia.animate(t);
      s.bunny.show(t, niaSpot[0] + 1.25, 0.4 * fall, niaSpot[2] - 0.5, -0.3, 0.92, 1, 1).suck(to, smooth(c.lt / 0.9), 6);
      const from = V(niaSpot[0] + 1.1, 0.9, niaSpot[2] - 0.4);
      s.ribbons[0].draw([from, from.clone().lerp(to, 0.4).add(V(0, 2.4, 0.8)), to], c.camera, t, clamp(c.lt * 1.5 - 0.5), clamp(c.lt * 1.8), 0.3, 0.45, 1);
      const rush = smooth((c.lt - 0.45) / 0.5);
      s.soren.show(3.6 - rush * 2.6, 0.2, -1.5); pose(s.soren, blend(walk(t * 11, 0.9), KNEEL, smooth((c.lt - 0.8) / 0.3))); s.soren.face("shock", { t }); s.soren.animate(t);
      lamp(s, 0, to, "#4dffb0", 60, 20);
      s.fx.fog.show(t, 0, 0, 0.1);
    }),
  });
  const lying = (s: S, t: number, mood: Mood = "asleep") => {
    s.nia.show(niaSpot[0], niaSpot[2], 0.15); pose(s.nia, { ...LIE, rx: -1.45, lift: 0.5 }); s.nia.face(mood, {}); s.nia.wind = 0.02; s.nia.animate(t);
  };
  const sorenByNia = (s: S, t: number, mood: Mood, o: Parameters<Character["face"]>[1] = {}, p: Pose = KNEEL) => {
    s.soren.show(niaSpot[0] + 1.75, niaSpot[2] - 0.6, -1.25); pose(s.soren, p); s.soren.face(mood, { t, ...o }); breathe(s.soren, t, 1.6); s.soren.animate(t);
  };
  on("charged", 0, {
    set: "town", env: "dark", cam: { p: [4.8, 2.6, 11.6], t: [-0.1, 3.8, -2.4], fov: 46 }, to: { p: [3.8, 2.4, 11.8], t: [-1.3, 4.2, -2.8], fov: 48 }, ease: "out",
    sfx: [["growl", 0.0, 1.0], ["whoosh", 0.25, 0.9], ["shout_hit", 0.02, 0.7]], fx: { shake: 0.45, hit: 0.05, dof: 2, lines: 0.5 },
    run: run((s, c) => {
      const t = c.t, leap = smooth((c.lt - 0.12) / 0.85);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      lying(s, t);
      s.man.show(-7.2, -3.4, 1.15); pose2(s, { armR: [-1.3, 0, 0.3], foreR: [-0.3, 0, 0] }); s.man.animate(t, { power: 1.3 });
      s.soren.show(2.6, -1.0, -1.35); pose(s.soren, { ...GUARD, armR: [-1.6, 0, 0], foreR: [-0.1, 0, 0] }); s.soren.hands("open", "R"); s.soren.face("angry", { t }); s.soren.animate(t);
      const wx = 4.6 - leap * 8.6, wy = Math.sin(leap * Math.PI) * 2.6;
      s.wolf.setColors("#ffd27a", "#9c66ff");
      s.wolf.show(t, wx, wy, -3.6, -1.45, 1.02, 1, 1);
      s.wolf.root.rotation.x = -Math.cos(leap * Math.PI) * 0.22;
      lamp(s, 0, s.man.lamp(), "#4dffb0", 70, 22);
      lamp(s, 1, V(wx, 5 + wy, -0.6), "#ffb060", 46, 13);
      s.fx.fog.show(t, 0, -1, 0.1);
    }),
  });
  on("charged", 3, {
    set: "town", env: "dark", cam: { p: [1.4, 3.6, 10.8], t: [-4.0, 4.6, -3.0], fov: 46 }, to: { p: [0.4, 3.4, 9.8], t: [-4.4, 4.8, -3.0], fov: 46 }, ease: "linear",
    sfx: [["rip", 0.0, 1.0], ["boom", 0.05, 0.7], ["howl_cut", 0.2, 0.7], ["rip", 0.7, 0.6]], fx: { shake: 0.35, dof: 2, bloom: 1.4, captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t, k = smooth(c.lt / 1.1);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      s.man.show(-6.4, -3.4, 0.95); pose2(s, { armR: [-1.85, 0, 0.2], foreR: [-0.1, 0, 0] }); s.man.animate(t, { power: 1.6 + k * 0.8 });
      const to = s.man.lamp();
      s.wolf.setColors("#ffb52e", "#5a34a0");
      s.wolf.show(t, -1.2 - k * 0.5, 0.6 * (1 - k), -3.4, -1.45, 1.02, 1, 1).suck(to, k * 0.52, 7);
      s.ribbons[0].draw([V(-0.5, 3.6, -3.4), V(-2.6, 6.4, -2.4), V(-4.4, 6.0, -4.0), to], c.camera, t, 0, clamp(c.lt * 2.2), 0.55, 0.55, 3);
      s.ribbons[1].draw([V(-0.2, 2.2, -3.0), V(-2.4, 2.4, -4.6), V(-4.2, 3.4, -2.2), to], c.camera, t, 0, clamp(c.lt * 1.8), 0.45, 0.55, 7);
      lamp(s, 0, to, "#4dffb0", 100, 24);
      s.fx.motes.show(t, -3, 0, -2, 1.4, 0.9, "#7dffc8", 0.6);
    }),
  });
  on("knelt", 0, {
    set: "town", env: "dark", cam: { p: [1.6, 3.2, 12.2], t: [1.9, 3.4, -1.6], fov: 44 }, to: { p: [0.8, 3.0, 11.2], t: [2.0, 3.2, -1.6], fov: 44 },
    sfx: [["creak", 0.3, 0.7], ["sub", 0.9, 0.5], ["hum", 0, 0.5]], fx: { dof: 4, sharp: [1.4, 2.8, -1.2] },
    run: run((s, c) => {
      const t = c.t, k = smooth((c.lt - 0.15) / 1.1);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      lying(s, t);
      sorenByNia(s, t, "cry", { lookY: -0.6, tear: 0.4 });
      s.man.show(4.6, -2.4, -1.05).kneel(k * 0.85);
      pose2(s, { armR: [-0.5, 0, 0.55], foreR: [-0.7, 0, 0], armL: [-0.3 * k, 0, -0.2] });
      s.man.animate(t, { power: 1.1 });
      lamp(s, 0, s.man.lamp().add(V(-0.4, 0.2, 0.6)), "#4dffb0", 45, 18);
      s.fx.fog.show(t, 0, 0, 0.12);
    }),
  });
  const whisper = (s: S, c: Ctx, open: number) => {
    const t = c.t;
    s.town.set(t, { fair: true, lights: 0, windows: "off" });
    s.man.show(3.05, -1.7, -1.31).kneel(0.85);
    pose2(s, { armR: [-0.75, 0, 0.5], foreR: [-0.9, 0, 0] });
    s.man.upper.rotation.x += 0.26;
    s.man.head.rotation.set(0.1, -0.12, 0.14 + Math.sin(t * 1.3) * 0.03);
    s.man.animate(t, { power: 1.0 + open * 0.5 });
  };
  on("come", 0, {
    set: "town", env: "dark", cam: { p: [-0.1, 3.3, 4.8], t: [1.55, 3.95, -1.3], fov: 40 }, to: { p: [0.2, 3.35, 4.0], t: [1.5, 3.95, -1.3], fov: 39 },
    sfx: [["hum", 0, 0.8], ["whisper", 0.1, 0.9]], fx: { dof: 6, sharp: [1.2, 3.3, -1.0], vignette: 0.55, captionY: 0.84 },
    run: run((s, c) => {
      const open = mouth(data.words as Data["words"], c.t, "L");
      whisper(s, c, open);
      sorenByNia(s, c.t, "waver", { lookY: -0.5, tear: 0.7 }, { ...KNEEL, head: [0.14, 0.35, 0] });
      lying(s, c.t);
      lamp(s, 0, V(2.6, 2.6, 0.9), "#4dffb0", 9 + open * 6, 7);
      lamp(s, 1, V(-1.4, 4.4, 1.8), "#cfe8ff", 6, 8);
      s.fx.fog.show(c.t, 3, -1, 0.1);
    }),
  });
  on("come", 5, {
    set: "town", env: "dark", cam: { p: [-1.3, 3.6, 4.6], t: [1.1, 3.55, -1.2], fov: 30 }, to: { p: [-0.9, 3.6, 3.9], t: [1.1, 3.6, -1.2], fov: 30 },
    fx: { dof: 9, sharp: [1.1, 3.6, -0.6], captionY: 0.82 },
    run: run((s, c) => {
      sorenByNia(s, c.t, "awe", { lookX: -0.5, tear: 0.6 }, { ...KNEEL, head: [-0.06, 0.6, 0] });
      lying(s, c.t);
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      lamp(s, 0, V(-0.6, 3.4, 1.0), "#cfe8ff", 7, 9);
      lamp(s, 1, V(3.6, 4.0, -2.0), "#4dffb0", 16, 10);
      s.fx.fog.show(c.t, 0, 0, 0.08);
    }),
  });
  on("looked", 0, {
    set: "town", env: "dark", cam: { p: [-3.3, 6.5, 3.6], t: [0.1, 1.7, -2.0], fov: 42 }, to: { p: [-2.9, 6.1, 3.0], t: [0.05, 1.65, -2.0], fov: 41 },
    sfx: [["heartbeat", 0.1, 0.7]], fx: { dof: 6, sharp: [-0.2, 2.0, -2.2] },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      lying(s, c.t);
      sorenByNia(s, c.t, "cry", { lookY: -0.7, tear: clamp(0.3 + c.lt * 0.3) }, { ...KNEEL, head: [0.36, 0.05, 0], armL: [-0.7, 0, 0.1] });
      lamp(s, 0, V(2.6, 4.4, 1.4), "#4dffb0", 18, 10);
      s.fx.fog.show(c.t, 0, 0, 0.09);
    }),
  });
  /** Milo's side of it: Soren on one knee, turning to look at him. */
  on("looked", 5, {
    set: "town", env: "dark", cam: { p: [-2.3, 3.4, 3.5], t: [1.15, 3.5, -1.2], fov: 32 }, to: { p: [-1.9, 3.45, 3.0], t: [1.15, 3.55, -1.2], fov: 32 }, ease: "out",
    sfx: [["swish", 0, 0.35]], fx: { dof: 9, sharp: [1.15, 3.6, -0.9], captionY: 0.82 },
    run: run((s, c) => {
      const k = smooth(c.lt / 0.35);
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      lying(s, c.t);
      sorenByNia(s, c.t, "waver", { lookX: -0.8 * (1 - k), lookY: -0.6 * (1 - k), tear: 0.75 }, { ...KNEEL, head: [0.36 - 0.36 * k, 0.55 * k, 0] });
      lamp(s, 0, V(-1.2, 4.6, 2.2), "#cfe8ff", 9, 9);
      lamp(s, 1, V(3.6, 4.0, -1.0), "#4dffb0", 22, 10);
    }),
  });

  // ---------------- 7. don't ----------------
  const miloPlead = (s: S, c: Ctx, lean: number, mood: Mood, o: Parameters<Character["face"]>[1] = {}) => {
    const t = c.t;
    s.milo.show(-3.4, 1.0, 1.42);
    pose(s.milo, { torso: [0.16 * lean, 0, 0], armR: [-1.3 * lean, 0, -0.12], foreR: [-0.15, 0, 0], legL: [-0.45 * lean, 0, -0.06], shinL: [0.45 * lean, 0, 0], legR: [0.25 * lean, 0, 0.06] });
    s.milo.hands("open", "R");
    s.milo.face(mood, { t, ...o });
    s.milo.animate(t);
  };
  on("dont", 0, {
    set: "town", env: "dark", cam: { p: [2.2, 4.4, 3.9], t: [-3.3, 4.2, 1.0], fov: 37 }, to: { p: [1.4, 4.45, 3.5], t: [-3.35, 4.3, 1.0], fov: 36 },
    sfx: [["heartbeat", 0.4, 0.5]], fx: { dof: 8, sharp: [-2.9, 4.6, 0.9] },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      miloPlead(s, c, smooth(c.lt / 0.5), "plead", { open: mouth(data.words as Data["words"], c.t, "M"), tear: 0.2 });
      lamp(s, 0, V(-0.5, 5.2, 2.6), "#ffe6d4", 7, 9);
      lamp(s, 1, V(-5.5, 5.0, -2), "#3fdc9c", 20, 12);
      s.fx.fog.show(c.t, -2, -1, 0.08);
    }),
  });
  const sorenStands = (s: S, t: number, mood: Mood, o: Parameters<Character["face"]>[1] = {}, ry = -1.15) => {
    s.soren.show(1.15, -0.7, ry); pose(s.soren, { armL: [0.05, 0, -0.14], armR: [0.05, 0, 0.14] }); s.soren.hands("fist"); talk(s.soren, t, "S", mood, o); breathe(s.soren, t, 1.8); s.soren.animate(t);
  };
  on("what", 0, {
    set: "town", env: "dark", cam: { p: [-3.6, 4.6, 1.6], t: [1.15, 4.55, -0.7], fov: 32 }, to: { p: [-3.1, 4.6, 1.4], t: [1.15, 4.6, -0.7], fov: 32 },
    sfx: [["sub", 0, 0.45]], fx: { dof: 9, sharp: [0.55, 4.7, -0.45] },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      sorenStands(s, c.t, "angry", { tear: 0.8 });
      lamp(s, 0, V(-1.8, 5.4, 1.8), "#cfe8ff", 9, 9);
      lamp(s, 1, V(3.8, 5.0, -2.0), "#4dffb0", 30, 12);
    }),
  });
  on("what", 3, {
    set: "town", env: "dark", cam: { p: [1.8, 4.3, 3.8], t: [-3.35, 4.2, 1.0], fov: 36 }, to: { p: [0.5, 4.4, 2.9], t: [-3.35, 4.3, 1.0], fov: 32 }, ease: "linear",
    sfx: [["heartbeat", 1.4, 0.8]], fx: { dof: 9, sharp: [-2.9, 4.65, 0.9], sat: 0.8, vignette: 0.6 },
    run: run((s, c) => {
      const t = c.t, hurt = smooth((t - T.s("what", 7)) / 0.3);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      miloPlead(s, c, 1 - hurt, hurt > 0.5 ? "shock" : "plead", { tear: hurt * 0.5 });
      if (hurt > 0.5) s.milo.head.rotation.x = 0.1 * hurt;
      lamp(s, 0, V(-0.8, 5.2, 2.4), "#ffe6d4", 7, 9);
      lamp(s, 1, V(-5.5, 5.0, -2), "#3fdc9c", 18, 12);
    }),
  });
  on("never", 0, {
    set: "town", env: "memory", cam: { p: [0.4, 2.7, 6.2], t: [0, 2.05, 0], fov: 33 }, to: { p: [0.2, 2.6, 5.5], t: [0, 2.1, 0], fov: 33 },
    sfx: [["shimmer", 0, 0.6]], fx: { sepia: 0.55, flash: 0.45, flashColor: "#fff2d8", dof: 8, sharp: [0, 2.6, 0.4], vignette: 0.55 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "day", stall: false });
      s.miloK.show(-0.95, -0.1, 0.32); s.miloK.face("happy", { lookX: 0.5, t }); breathe(s.miloK, t); s.miloK.animate(t);
      s.sorenK.show(0.95, 0.1, -0.32); pose(s.sorenK, { armR: [0, 0, 0.1], armL: [-0.15, 0, -1.25], foreL: [-0.2, 0, 0] }); s.sorenK.face("happy", { lookX: -0.5, t }); breathe(s.sorenK, t, 1, 2); s.sorenK.animate(t);
      s.fx.motes.show(t, 0, 0, 0, 0.3, 0.5, "#ffdca0", 0.8);
      s.fx.leaves.show(t, 0, -3, 0.5);
    }),
  });
  on("never", 3, {
    set: "town", env: "memory", cam: { p: [2.6, 2.3, 4.6], t: [-0.25, 2.5, -0.4], fov: 38 }, to: { p: [2.3, 2.3, 4.0], t: [-0.25, 2.55, -0.4], fov: 38 },
    fx: { sepia: 0.55, dof: 7, sharp: [0.45, 2.9, 0], vignette: 0.55 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "day", stall: false });
      // little Soren, arm out, between Milo and the boy who mocked him
      s.sorenK.show(0.45, 0, -0.5); pose(s.sorenK, { armL: [-0.2, 0, -1.35], torso: [0.1, 0, 0], legL: [0, 0, -0.14], legR: [0, 0, 0.14] }); s.sorenK.face("angry", { t }); s.sorenK.hands("fist"); s.sorenK.animate(t);
      s.miloK.show(-0.9, -1.0, 0.45); pose(s.miloK, SLUMP); s.miloK.face("sad", { lookX: 0.6, t }); s.miloK.animate(t);
      s.boy.show(3.1, -0.9, -1.2); pose(s.boy, SHIELD); s.boy.face("fear", { t }); s.boy.animate(t);
      s.fx.motes.show(t, 0, 0, 0, 0.3, 0.5, "#ffdca0", 0.8);
    }),
  });

  // ---------------- 8. the hand he took ----------------
  on("took", 0, {
    set: "town", env: "dark", cam: { p: [1.7, 3.7, 12.0], t: [2.6, 3.4, -1.5], fov: 42 }, to: { p: [2.2, 3.4, 10.4], t: [2.7, 3.2, -1.5], fov: 40 }, ease: "linear",
    sfx: [["hum", 0, 0.8], ["sub", 0.75, 1.0], ["riser", 0, 0.4]], fx: { dof: 7, sharp: [2.6, 3.0, -1.2], captionY: 0.82, flash: 0.35, flashAt: 0.8, flashColor: "#7dffc8" },
    run: run((s, c) => {
      const t = c.t, k = smooth((c.lt - 0.1) / 0.7);
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      s.soren.show(1.0, -1.5, 1.5); pose(s.soren, { torso: [0.08, 0, 0], head: [-0.2, 0, 0], armR: [-1.45 * k, 0, -0.3 * k], foreR: [-0.15, 0, 0] }); s.soren.hands("open", "R"); s.soren.face("cry", { tear: 0.9, lookY: 0.4, t }); s.soren.animate(t);
      s.man.show(5.0, -1.5, -1.5).kneel(0.35);
      pose2(s, { armL: [-1.25, 0, 0.14], foreL: [-0.2, 0, 0], armR: [-0.35, 0, 0.65], foreR: [-0.6, 0, 0] });
      s.man.curl("L", 0.1 + 0.5 * smooth((c.lt - 0.75) / 0.2));
      s.man.animate(t, { power: 1 + k });
      lamp(s, 0, V(2.8, 3.6, 0.6), "#4dffb0", 6 + 16 * smooth((c.lt - 0.8) / 0.2), 10);
      lamp(s, 1, s.man.lamp(), "#4dffb0", 16, 14);
      s.fx.impact.show(c.lt - 0.8, V(2.75, 3.05, -1.2), c.camera, 0.17);
    }),
  });
  const darkWolf = (s: S, t: number, x: number, z: number, ry: number, sc: number, form: number, eyes = 1) => {
    s.wolf.setColors("#ff2a10", "#c01c12", "#050103");
    s.wolf.show(t, x, 0, z, ry, sc, form, eyes);
  };
  on("black", 0, {
    set: "town", env: "blood", cam: { p: [1.0, 1.7, 10.6], t: [0.4, 5.2, -3.6], fov: 46 }, to: { p: [0.5, 1.5, 8.8], t: [0.4, 5.6, -3.6], fov: 46 }, ease: "out",
    sfx: [["boom", 0.0, 0.9], ["growl", 0.45, 1.0], ["riser", 0, 0.6], ["rip", 0.1, 0.7]], fx: { flash: 0.55, flashColor: "#ff2a10", shake: 0.45, hit: 0.5, dof: 3, contrast: 1.12, captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t, form = smooth(clamp(c.lt / 1.5));
      s.town.set(t, { windows: "off", stall: true });
      s.soren.show(0, -0.2, 0); pose(s.soren, { head: [0.16, 0, 0], armL: [0, 0, -0.32], armR: [0, 0, 0.32] }); s.soren.hands("fist"); s.soren.face("cold", { coal: form, lookY: -0.2 }); s.soren.wind = 0.9; s.soren.animate(t);
      darkWolf(s, t, 0.3, -7.8, 0.02, 1.62, 0.15 + form * 0.85, smooth((form - 0.55) * 3));
      s.fx.aura.colors("#0c0004", "#c81c10"); s.fx.aura.show(t, V(0, 0, -0.2), c.camera, 6.4, 8.4, form, 1.2);
      s.fx.embers.show(t, 0, 0, -2, 1.7, 0.7, "#ff5a2a", 0.9);
      lamp(s, 0, V(0, 9, -2), "#ff3420", 40, 16);
    }),
  });
  on("black", 5, {
    set: "town", env: "blood", cam: { p: [3.8, 8.0, 8.4], t: [0.35, 8.6, -4.0], fov: 34 }, to: { p: [2.4, 8.3, 6.6], t: [0.35, 8.75, -4.0], fov: 32 }, ease: "out",
    sfx: [["sting", 0.05, 0.6], ["growl", 0.1, 0.7]], fx: { shake: 0.2, dof: 7, sharp: [0.4, 8.9, -0.2], contrast: 1.12, bloom: 1.2 },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "off" });
      darkWolf(s, t, 0.3, -7.8, 0.02, 1.62, 1, 1);
      s.fx.embers.show(t, 0, 4, -3, 1.7, 0.7, "#ff5a2a", 0.9);
      lamp(s, 0, V(1, 10, 1), "#ff3420", 36, 16);
    }),
  });
  on("woke", 0, {
    set: "town", env: "dark", cam: { p: [0.9, 5.6, 2.8], t: [-0.85, 0.5, -1.9], fov: 32 }, to: { p: [0.5, 5.0, 2.0], t: [-0.85, 0.5, -2.0], fov: 30 },
    sfx: [["gasp", 0.55, 0.7], ["shimmer", 0.2, 0.7]], fx: { dof: 9, sharp: [-0.75, 0.9, -1.4] },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { fair: true, lights: 0, windows: "off" });
      lying(s, t, c.lt < 0.6 ? "asleep" : "awe");
      lamp(s, 0, V(-0.4, 2.2, -0.4), "#ffd9a8", 7 * smooth(c.lt / 0.5), 6);
      s.bunny.show(t, 0.9, 0, -1.9, -0.6, 0.9, smooth((c.lt - 0.1) / 0.7), 1);
      s.fx.motes.show(t, -0.6, 0, -1, 0.5, 0.3, "#ffe6b0", 0.8);
    }),
  });
  on("worst", 0, {
    set: "town", env: "dark", cam: { p: [0.7, 4.3, 5.0], t: [-3.35, 4.2, 1.0], fov: 35 }, to: { p: [0.0, 4.35, 4.4], t: [-3.35, 4.25, 1.0], fov: 35 },
    fx: { dof: 9, sharp: [-2.9, 4.6, 0.95], sat: 0.85, vignette: 0.5 },
    run: run((s, c) => {
      s.town.set(c.t, { fair: true, lights: 0, windows: "off" });
      miloPlead(s, c, 0.12, "empty", { tear: clamp(0.2 + c.lt * 0.25), lookY: -0.15 });
      s.milo.head.rotation.y = -0.3;
      lamp(s, 0, V(-0.8, 5.0, 2.6), "#ffe6d4", 6, 9);
      lamp(s, 1, V(-5.0, 4.6, -1.6), "#ff4a30", 20, 12);
    }),
  });
  const leaving = (s: S, c: Ctx, walkK: number, z: number, grabbed: number) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.soren.show(0.3, z, Math.PI - 0.06);
    pose(s.soren, blend({ head: [0, 0, 0] }, walk(t * 6, 0.55), walkK));
    if (grabbed > 0) { s.soren.armR.rotation.x = 0.55 * grabbed; s.soren.armR.rotation.z = 0.2 * grabbed; s.soren.head.rotation.y = 1.3 * grabbed; s.soren.torso.rotation.y = 0.45 * grabbed; }
    s.soren.wind = 0.8; s.soren.face("cold", { coal: 1, lookX: grabbed * 0.9 }); s.soren.animate(t);
    s.man.show(2.6, -13.5, 0.1); pose2(s, { armR: [-0.7, 0, 0.4], foreR: [-0.6, 0, 0] }); s.man.animate(t, { power: 1.2 });
    darkWolf(s, t, -3.2, z - 4.2, Math.PI - 0.35, 1.0, 1);
    lamp(s, 0, s.man.lamp().add(V(0, 0.3, 0.8)), "#4dffb0", 55, 20);
    s.fx.embers.show(t, 0, 0, -5, 1.2, 0.7, "#ff5a2a", 0.8);
  };
  on("grab", 0, {
    set: "town", env: "blood", cam: { p: [-0.6, 3.6, 9.4], t: [0.3, 4.0, -6], fov: 42 }, to: { p: [-0.6, 3.5, 8.6], t: [0.3, 4.1, -7], fov: 42 }, ease: "linear",
    sfx: [["steps", 0.05, 0.7], ["wind", 0, 0.6]], fx: { dof: 4, sharp: [0.3, 3.5, -1.5] },
    run: run((s, c) => leaving(s, c, 1, -0.6 - c.lt * 1.5, 0)),
  });
  on("grab", 4, {
    set: "town", env: "blood", cam: { p: [-10.2, 4.4, -2.6], t: [-0.4, 3.0, -1.35], fov: 36 }, to: { p: [-9.0, 4.3, -2.4], t: [-0.45, 2.95, -1.35], fov: 36 }, ease: "out",
    sfx: [["thud", 0.16, 0.7], ["swish", 0, 0.6]], fx: { shake: 0.35, hit: 0.18, dof: 5, sharp: [0, 3.0, -2.0] },
    run: run((s, c) => {
      const g = smooth(c.lt / 0.22);
      leaving(s, c, 1 - g, -2.8, g);
      s.milo.show(0.18, -0.29 + (1 - g) * 0.8, Math.PI + 0.3); pose(s.milo, GRABARM); s.milo.armR.rotation.x = -0.8; s.milo.hands("grab", "R"); s.milo.face("strain", { tear: 0.6 }); s.milo.wind = 0.5; s.milo.animate(c.t);
      s.man.root.visible = false; s.man.lantern.root.visible = false; s.wolf.root.visible = false;
    }),
  });

  // ---------------- 9. stay down ----------------
  const faceOff = (s: S) => { s.town.set(0, { windows: "off" }); };
  on("stay", 0, {
    set: "town", env: "blood", cam: { p: [-2.1, 4.9, 6.4], t: [0.15, 4.55, 0], fov: 30 }, to: { p: [-1.8, 4.85, 5.8], t: [0.15, 4.6, 0], fov: 30 },
    sfx: [["sub", 0.0, 0.6], ["growl", 0.75, 0.5]], fx: { dof: 8, sharp: [0.1, 4.6, 0.7], contrast: 1.1, captionY: 0.82 },
    run: run((s, c) => {
      faceOff(s);
      const t = c.t;
      s.soren.show(0, 0, -0.3); pose(s.soren, { head: [0.2, 0, 0.04] }); talk(s.soren, t, "S", "cold", { coal: 1, lookY: -0.2 }); s.soren.wind = 0.8; s.soren.animate(t);
      darkWolf(s, t, 1.8, -5.0, -0.25, 1.3, 1);
      s.fx.aura.colors("#0c0004", "#a8140c"); s.fx.aura.show(t, V(0, 0.3, 0), c.camera, 5.4, 7.6, 0.85, 1.1);
      s.fx.embers.show(t, 0, 2, -1, 1.5, 0.6, "#ff5a2a", 0.85);
      lamp(s, 0, V(-2, 6, 3), "#ffb8a0", 12, 10);
    }),
  });
  const STALL = V(8.6, 0, -6.5);
  on("stay", 4, {
    set: "town", env: "blood", cam: { p: [-7.6, 3.6, 8.4], t: [2.4, 3.2, -3.4], fov: 46 }, to: { p: [-6.4, 3.4, 8.0], t: [4.2, 3.0, -4.4], fov: 46 }, ease: "out",
    sfx: [["growl", 0.0, 0.9], ["whoosh", 0.3, 1.0], ["crash", 0.82, 1.0], ["boom", 0.82, 0.8]], fx: { shake: 0.9, hit: 0.82, lines: 0.45, dof: 2, captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t, lunge = smooth(c.lt / 0.42), flight = clamp((c.lt - 0.34) / 0.5);
      s.town.set(t, { windows: "off", stall: c.lt < 0.82 });
      s.soren.show(-4.2, 1.0, 1.85); pose(s.soren, POINT); s.soren.face("cold", { coal: 1 }); s.soren.wind = 0.7; s.soren.animate(t);
      darkWolf(s, t, -5.6 + lunge * 7.0, -2.0 - lunge * 1.6, 1.95, 1.1, 1);
      s.wolf.root.position.y = Math.sin(lunge * Math.PI) * 1.2;
      const start = V(1.8, 0, -2.6), end = STALL.clone().add(V(0.3, 0, 0.4));
      const p = start.clone().lerp(end, smooth(flight) * 0.4 + flight * 0.6);
      p.y = Math.sin(flight * Math.PI) * 3.0;
      if (c.lt < 0.34) { s.milo.show(start.x, start.z, -1.6); pose(s.milo, SHIELD); }
      else { s.milo.show(p.x, p.z, -1.35, p.y); pose(s.milo, blend(FLAIL, { ...SPRAWL, by: -1.5 }, smooth((c.lt - 0.84) / 0.25))); if (c.lt < 0.84) s.milo.root.rotation.x = -flight * 1.5; }
      s.milo.face("strain", { bruise: 0.3 }); s.milo.wind = 1.2; s.milo.animate(t);
      s.fx.debris.show(c.lt - 0.82, STALL.clone().add(V(0, 1.6, 0)), V(0.55, 0.25, -0.3));
      s.fx.impact.show(c.lt - 0.34, start.clone().add(V(0, 3, 0)), c.camera, 0.8);
      s.town.crack(0, STALL.x - 0.4, STALL.z + 1.2, 0.9 * smooth((c.lt - 0.82) / 0.1));
    }),
  });
  /** Where the fight left Milo among the broken stall. */
  const wreck = (s: S, t: number) => {
    s.town.set(t, { windows: "off", stall: false });
    s.fx.debris.show(3, STALL.clone().add(V(0, 1.6, 0)), V(0.55, 0.25, -0.3));
    s.town.crack(0, STALL.x - 0.4, STALL.z + 1.2, 0.9);
  };
  on("up1", 0, {
    set: "town", env: "blood", cam: { p: [2.0, 2.2, 3.4], t: [7.6, 2.0, -5.6], fov: 40 }, to: { p: [2.6, 2.1, 2.6], t: [7.8, 2.5, -5.8], fov: 40 }, ease: "linear",
    sfx: [["thud", 0.2, 0.35], ["heartbeat", 0.1, 0.8]], fx: { dof: 6, sharp: [7.6, 2.2, -5.2] },
    run: run((s, c) => {
      const t = c.t;
      wreck(s, t);
      s.milo.show(7.6, -5.2, -0.8);
      pose(s.milo, keys(c.lt, [[0, { ...SPRAWL, by: -1.5 }], [0.35, FOURS], [0.75, KNEEL], [1.15, HUNCH]]));
      s.milo.face(c.lt < 0.8 ? "strain" : "determined", { bruise: 0.45, t }); s.milo.animate(t);
      s.fx.embers.show(t, 6, 0, -5, 1.0, 0.6, "#ff5a2a", 0.8);
      lamp(s, 0, V(5.0, 5.0, -1.0), "#ffc0a0", 18, 12);
    }),
  });
  const FOUNT = V(-6.6, 0, -8);
  on("threw2", 0, {
    set: "town", env: "blood", cam: { p: [3.0, 4.4, 7.6], t: [-5.0, 3.0, -6.4], fov: 46 }, to: { p: [2.0, 4.0, 6.4], t: [-6.0, 2.6, -7.4], fov: 46 }, ease: "out",
    sfx: [["whoosh", 0.05, 1.0], ["growl", 0.0, 0.7], ["splash", 0.72, 1.0], ["boom", 0.72, 0.6]], fx: { shake: 0.75, hit: 0.72, lines: 0.4, dof: 2, captionY: 0.82 },
    run: run((s, c) => {
      const t = c.t, flight = clamp((c.lt - 0.12) / 0.6);
      s.town.set(t, { windows: "off" });
      darkWolf(s, t, 1.4 - smooth(c.lt / 0.3) * 1.6, -5.2, -1.9, 1.05, 1);
      const start = V(-0.6, 0, -4.4), end = FOUNT.clone().add(V(0.9, 0.2, 1.5));
      const p = start.clone().lerp(end, flight);
      p.y = Math.sin(flight * Math.PI) * 3.4 + flight * 0.2;
      s.milo.show(p.x, p.z, 1.2, p.y); pose(s.milo, FLAIL); s.milo.root.rotation.x = -flight * 1.6; s.milo.face("strain", { bruise: 0.5 }); s.milo.wind = 1.2; s.milo.animate(t);
      if (c.lt > 0.78) s.milo.root.visible = false;
      s.fx.splash.show(c.lt - 0.72, V(end.x, 0.9, end.z));
      lamp(s, 0, V(-1.0, 7.5, 0.5), "#ffc0a0", 18, 18);
    }),
  });
  on("up2", 0, {
    set: "town", env: "blood", cam: { p: [-3.2, 3.4, -0.4], t: [-5.7, 3.0, -6.5], fov: 36 }, to: { p: [-3.6, 3.4, -1.2], t: [-5.7, 3.5, -6.5], fov: 36 }, ease: "linear",
    sfx: [["splash", 0.02, 0.35], ["heartbeat", 0.1, 0.9]], fx: { dof: 7, sharp: [-5.7, 3.5, -6.2] },
    run: run((s, c) => {
      const t = c.t;
      s.town.set(t, { windows: "off" });
      s.milo.show(-5.7, -6.5, 0.4, 0.15);
      pose(s.milo, keys(c.lt, [[0, { ...KNEEL, head: [0.4, 0, 0] }], [0.45, { ...KNEEL, head: [0, 0, 0] }], [1.0, HUNCH]]));
      s.milo.face("determined", { bruise: 0.65, t }); s.milo.wind = 0.3; s.milo.animate(t);
      s.fx.splash.show(c.lt + 0.6, V(-5.7, 0.9, -6.5));
      s.fx.embers.show(t, -5, 0, -5, 1.0, 0.6, "#ff5a2a", 0.8);
      lamp(s, 0, V(-3.4, 5.2, -3.0), "#ffc0a0", 18, 10);
    }),
  });
  // the ninth time: three quick blows, then he cannot lift the arm
  const blow = (i: number) => (s: S, c: Ctx) => {
    const t = c.t, k = clamp(c.lt / 0.3);
    s.town.set(t, { windows: "off" });
    const spots: [number, number, number][] = [[0.8, 0.5, 0.3], [-1.2, -1.6, -0.5], [1.6, -2.4, 0.9]];
    const [x, z, ry] = spots[i];
    s.milo.show(x + (i % 2 ? -1 : 1) * k * 0.9, z, ry, Math.sin(k * Math.PI) * 0.9); pose(s.milo, blend(FLAIL, SPRAWL, smooth((k - 0.55) / 0.45))); s.milo.face("strain", { bruise: 0.55 + i * 0.1 }); s.milo.wind = 1; s.milo.animate(t);
    darkWolf(s, t, x - (i % 2 ? -1 : 1) * 4.2, z - 3.0, (i % 2 ? -1 : 1) * 0.9, 0.95, 1);
    s.fx.impact.show(c.lt - 0.03, V(x + (i % 2 ? 0.7 : -0.7), 3.4, z + 0.5), c.camera, 0.22);
    lamp(s, 0, V(x - 2, 6, z + 4), "#ffc0a0", 16, 12);
  };
  const t9 = F(T.s("ninth", 0)), t9b = F(T.s("ninth", 4));
  const third = (t9b - t9) / 3;
  const blowCams: [Cam, Cam][] = [
    [{ p: [-3.6, 2.6, 11.2], t: [1.2, 2.3, 0], fov: 44 }, { p: [-3.2, 2.5, 10.6], t: [1.5, 2.2, 0], fov: 44 }],
    [{ p: [3.4, 1.6, 8.6], t: [-1.6, 2.6, -1.8], fov: 48 }, { p: [3.0, 1.5, 8.0], t: [-1.9, 2.5, -1.8], fov: 48 }],
    [{ p: [-1.6, 9.0, 6.8], t: [1.9, 1.0, -2.4], fov: 42 }, { p: [-1.2, 8.4, 6.2], t: [2.1, 0.9, -2.4], fov: 42 }],
  ];
  for (let i = 0; i < 3; i++)
    list.push({
      at: t9 + third * i, set: "town", env: "blood", cam: blowCams[i][0], to: blowCams[i][1], ease: "linear",
      sfx: [["thud", 0.02, 0.9], ["swish", 0, 0.5]], fx: { shake: 0.8, hit: 0.03, lines: 0.35, dof: 3, flash: 0.22, flashColor: "#ffd0c0" },
      run: run(blow(i)),
    });
  const beaten = (s: S, c: Ctx, p: Pose, mood: Mood, bruise: number, o: Parameters<Character["face"]>[1] = {}) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.milo.show(0, 0.4, 0.12); pose(s.milo, p); s.milo.face(mood, { bruise, t, ...o }); breathe(s.milo, t, 3.2); s.milo.wind = 0.35; s.milo.animate(t);
    s.fx.embers.show(t, 0, 0, -1, 1.0, 0.7, "#ff5a2a", 0.85);
    lamp(s, 0, V(-2.6, 5.6, 3.4), "#ffc0a0", 15, 10);
  };
  on("ninth", 4, {
    set: "town", env: "blood", cam: { p: [2.6, 3.4, 9.2], t: [0.15, 2.45, 0.5], fov: 34 }, to: { p: [2.2, 3.2, 8.4], t: [0.15, 2.45, 0.5], fov: 34 },
    sfx: [["heartbeat", 0.15, 1.0]], fx: { dof: 8, sharp: [0.9, 2.6, 0.8], sat: 0.95 },
    run: run((s, c) => beaten(s, c, { ...KNEEL, torso: [0.42, 0, 0.1], head: [0.3, 0, -0.08], armR: [-0.35, 0, 0.12], armL: [0.1, 0, -0.1] }, "hurt", 0.85)),
  });
  on("ninth", 9, {
    set: "town", env: "blood", cam: { p: [-2.0, 2.8, 7.6], t: [0, 3.2, 0.4], fov: 35 }, to: { p: [-1.6, 3.6, 6.8], t: [0, 4.15, 0.4], fov: 35 }, ease: "smooth",
    sfx: [["heartbeat", 0.2, 1.0], ["swell", 0.1, 0.8]], fx: { dof: 8, sharp: [0, 3.9, 1.0] },
    run: run((s, c) => beaten(s, c, keys(c.lt, [[0, { ...KNEEL, torso: [0.4, 0, 0.08], head: [0.26, 0, 0] }], [0.9, { ...HUNCH, by: -0.14 }]]), c.lt < 0.5 ? "strain" : "determined", 0.85)),
  });
  const sorenBreaks = (s: S, c: Ctx, mood: Mood, o: Parameters<Character["face"]>[1] = {}) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.soren.show(0, 0, -0.14); pose(s.soren, { head: [0.08, 0, 0.03], armL: [0, 0, -0.22], armR: [0, 0, 0.22] }); s.soren.hands("fist"); talk(s.soren, t, "S", mood, o); breathe(s.soren, t, 2.6); s.soren.wind = 0.7; s.soren.animate(t);
    darkWolf(s, t, 2.2, -6.0, -0.25, 1.3, 1);
    s.fx.embers.show(t, 0, 2, -1, 1.4, 0.6, "#ff5a2a", 0.8);
    lamp(s, 0, V(-2.4, 5.8, 3.0), "#ffc8b0", 13, 10);
  };
  on("why", 0, {
    set: "town", env: "blood", cam: { p: [1.3, 4.6, 6.4], t: [0, 4.55, 0.3], fov: 29 }, to: { p: [1.1, 4.6, 5.8], t: [0, 4.6, 0.3], fov: 29 },
    sfx: [["sub", 0, 0.4]], fx: { dof: 9, sharp: [0, 4.6, 0.8], captionY: 0.82 },
    run: run((s, c) => sorenBreaks(s, c, "waver", { coal: 1, tear: 0.35 })),
  });
  on("why", 5, {
    set: "town", env: "blood", cam: { p: [0.15, 4.62, 4.4], t: [0.02, 4.64, 0.7], fov: 27 }, to: { p: [0.1, 4.62, 3.9], t: [0.02, 4.66, 0.7], fov: 27 }, ease: "linear",
    sfx: [["heartbeat", 0.3, 0.8]], fx: { dof: 10, sharp: [0, 4.65, 0.8], captionY: 0.86 },
    run: run((s, c) => { sorenBreaks(s, c, "waver", { coal: 1, tear: clamp(0.5 + c.lt * 0.35) }); s.soren.head.rotation.z = Math.sin(c.t * 24) * 0.006; }),
  });
  on("because", 0, {
    set: "town", env: "blood", cam: { p: [0.7, 4.5, 6.4], t: [0.1, 4.45, 0.5], fov: 30 }, to: { p: [0.4, 4.55, 5.4], t: [0.08, 4.5, 0.5], fov: 29 },
    sfx: [["swell", 0, 0.9]], fx: { dof: 9, sharp: [0.05, 4.55, 1.1], captionY: 0.84 },
    run: run((s, c) => beaten(s, c, { ...HUNCH, by: -0.1, head: [-0.06, 0, -0.05] }, "soft", 0.9, { tear: clamp(0.25 + c.lt * 0.3), open: mouth(data.words as Data["words"], c.t, "M") * 0.8 })),
  });
  on("because", 5, {
    set: "roof", env: "night", cam: { p: [0, 5.0, 6.9], t: [0, 1.8, 0.6], fov: 34 }, to: { p: [0, 4.8, 6.3], t: [0, 1.8, 0.65], fov: 34 },
    sfx: [["shimmer", 0, 0.8]], fx: { sepia: 0.5, flash: 0.6, flashColor: "#fff6e0", dof: 8, sharp: [0, 2.0, 1.1], bright: 1.15, vignette: 0.55 },
    run: run((s, c) => {
      const t = c.t;
      s.curl.show(t, 0, 0, 0, -2.85, 1, 1, 1);
      s.miloK.show(-1.12, 0.45, 0.72); pose(s.miloK, { ...SIT, armL: [-1.25, 0, 0.15], foreL: [-0.35, 0, 0.25], head: [0.02, -0.15, 0] }); s.miloK.face("determined", { lookX: 0.5, t }); s.miloK.hands("fist", "L"); s.miloK.animate(t);
      s.sorenK.show(1.12, 0.45, -0.72); pose(s.sorenK, { ...SIT, armR: [-1.25, 0, -0.15], foreR: [-0.35, 0, -0.25], head: [0.02, 0.15, 0] }); s.sorenK.face("smile", { lookX: -0.5, t }); s.sorenK.hands("fist", "R"); s.sorenK.animate(t);
      s.fx.motes.show(t, 0, 0.3, 0, 0.18, 0.7, "#ffe6b0", 0.9);
      lamp(s, 0, V(0, 2.6, 3.4), "#ffdcae", 16, 11);
    }),
  });
  on("brown", 0, {
    set: "town", env: "golden", cam: { p: [0.2, 4.62, 4.8], t: [0.02, 4.62, 0.6], fov: 28 }, to: { p: [0.1, 4.62, 4.3], t: [0.02, 4.64, 0.6], fov: 28 },
    sfx: [["shimmer", 0.2, 0.8], ["bell_chime", 0.45, 0.35]], fx: { dof: 10, sharp: [0, 4.65, 0.8], flash: 0.35, flashColor: "#fff0d0", captionY: 0.86, bloom: 0.8 },
    run: run((s, c) => {
      const t = c.t, brown = smooth((t - T.s("brown", 4) + 0.25) / 0.35);
      s.town.set(t, { windows: "off" });
      s.soren.show(0, 0, -0.1); pose(s.soren, { head: [0.04, 0, 0.02] }); s.soren.face(brown > 0.6 ? "soft" : "waver", { coal: 1 - brown, tear: 0.85, t }); breathe(s.soren, t, 2); s.soren.animate(t);
      s.fx.motes.show(t, 0, 2, 0, 0.3, 0.6, "#ffdca0", 0.8);
      lamp(s, 0, V(-1.6, 5.4, 2.8), "#ffe0b0", 14, 9);
    }),
  });
  on("brown", 8, {
    set: "town", env: "golden", cam: OFFERCAM(1), to: { p: [-0.2, 1.25, 6.6], t: [-0.15, 3.25, 0.8], fov: 47 },
    sfx: [["swell", 0, 0.7], ["swish", 0.15, 0.3]], fx: { dof: 6, sharp: [0, 3.2, 1.6], captionY: 0.86, drift: 0.6, bloom: 0.85 },
    run: run((s, c) => {
      s.town.set(c.t, { windows: "off", stall: false });
      offerHand(s, s.soren, c.t, smooth((c.lt + 0.05) / 0.6), "soft", { tear: 0.85, coal: 0 });
      s.fx.motes.show(c.t, 0, 0, -2, 0.2, 0.6, "#ffdca0", 0.9);
    }),
  });

  // ---------------- 10. the laugh, the face ----------------
  on("laugh", 0, {
    set: "town", env: "dark", cam: { p: [-0.2, 1.25, 6.6], t: [-0.15, 3.25, 0.8], fov: 47 }, to: { p: [-0.2, 1.3, 6.9], t: [-0.15, 3.3, 0.8], fov: 47 },
    sfx: [["powerdown", 0.0, 0.5], ["laugh", 0.4, 0.9], ["hum", 0, 0.7]], fx: { dof: 6, sharp: [0, 3.2, 1.6], captionY: 0.86, drift: 0.8, flash: 0.3, flashColor: "#1a5a44" },
    run: run((s, c) => {
      const t = c.t, back = smooth((c.lt - 0.35) / 0.55);
      s.town.set(t, { windows: "off", stall: false });
      offerHand(s, s.soren, t, 1 - back, back > 0.4 ? "shock" : "soft", { coal: back, lookX: 0.7 * back, tear: 0.85 });
      s.soren.head.rotation.y = 0.8 * back;
      lamp(s, 0, V(4, 6, -3), "#4dffb0", 40 * clamp(back + 0.25), 16);
      lamp(s, 1, V(-2, 4, 3.5), "#bfe0ff", 7, 9);
      s.fx.fog.show(t, 0, -2, 0.1);
    }),
  });
  const laughing = (s: S, c: Ctx, z: number, shake: number) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.man.show(0.4, z, -0.03);
    pose2(s, { armR: [-0.62, 0, 0.45], foreR: [-0.7, 0, 0] });
    s.man.upper.rotation.x = -0.06 + Math.sin(t * 13) * 0.025 * shake;
    s.man.upper.position.y += Math.abs(Math.sin(t * 13)) * 0.09 * shake;
    s.man.head.rotation.set(-0.08 * shake, 0, Math.sin(t * 6.5) * 0.1 * shake);
    s.man.animate(t, { power: 1.2 });
    lamp(s, 0, s.man.lamp().add(V(0.3, 0.2, 0.9)), "#4dffb0", 32, 16);
    lamp(s, 1, V(-6, 8, z - 1), "#1f8a78", 30, 22);
    s.fx.fog.show(t, 0, z + 3, 0.16);
  };
  on("laugh", 3, {
    set: "town", env: "dark", cam: { p: [-1.8, 2.6, 9.6], t: [1.25, 5.3, -4.5], fov: 46 }, to: { p: [-1.2, 2.4, 8.4], t: [1.2, 5.6, -4.5], fov: 46 }, ease: "out",
    sfx: [["sting", 0.05, 0.5]], fx: { dof: 6, sharp: [0.4, 6, -4.5] },
    run: run((s, c) => {
      laughing(s, c, -4.6, 1);
      // Soren and Milo in the foreground, turned toward him
      s.soren.show(3.9, 1.6, Math.PI - 0.6); s.soren.face("fear", { coal: 1 }); s.soren.animate(c.t);
      lamp(s, 1, s.man.lamp().add(V(0, 0.1, 0.9)), "#4dffb0", 26, 9);
    }),
  });
  on("change", 0, {
    set: "town", env: "dark", cam: { p: [0.6, 5.0, 4.6], t: [1.0, 6.1, -4.4], fov: 34 }, to: { p: [0.5, 5.2, 3.7], t: [0.95, 6.2, -4.4], fov: 33 }, ease: "linear",
    sfx: [["hum", 0, 0.8]], fx: { dof: 6, sharp: [0.4, 6.75, -3.9], captionY: 0.82 },
    run: run((s, c) => { laughing(s, c, -4.6, 0.12); s.man.head.rotation.set(0.04, 0, 0.14 + Math.sin(c.t * 1.2) * 0.04); }),
  });
  on("change", 5, {
    set: "town", env: "dark", cam: { p: [0.4, 4.6, 7.6], t: [-0.05, 4.35, 0.4], fov: 36 }, to: { p: [0.3, 4.6, 6.7], t: [-0.05, 4.4, 0.4], fov: 36 },
    sfx: [["heartbeat", 0.3, 0.9]], fx: { dof: 9, sharp: [0.05, 4.55, 1.1], captionY: 0.84 },
    run: run((s, c) => {
      beaten(s, c, { ...HUNCH, head: [-0.12, 0, 0.04] }, "fear", 0.9, { tear: 0.3 });
      s.fx.embers.hide();
      lamp(s, 0, V(-1.6, 5.2, 3.2), "#8fffd0", 13, 9);
      lamp(s, 1, V(3.0, 5.0, -2.0), "#4dffb0", 20, 11);
      s.town.set(c.t, { windows: "off" });
    }),
  });
  const raising = (s: S, c: Ctx, up: number) => {
    const t = c.t;
    s.town.set(t, { windows: "off" });
    s.man.show(0.4, -4.6, -0.02);
    // the lantern comes up beside his face, clear of it
    pose2(s, {
      armR: [-0.62 - up * 0.97, 0, 0.45 + up * 0.12],
      foreR: [-0.7 - up * 1.09, 0, -up * 0.15],
    });
    s.man.animate(t, { power: 1.1 - up * 0.55 });
  };
  on("raised", 0, {
    set: "town", env: "reveal", cam: { p: [0.0, 4.2, 8.2], t: [0.8, 5.7, -4.4], fov: 34 }, to: { p: [0.1, 4.9, 5.4], t: [0.75, 6.4, -4.2], fov: 31 }, ease: "smooth",
    sfx: [["riser", 0, 0.8], ["creak", 0.1, 0.6], ["hum", 0, 0.8]], fx: { dof: 5, sharp: [0.4, 6.4, -3.6], captionY: 0.84 },
    run: run((s, c) => {
      const up = smoother(clamp(c.lt / Math.max(0.8, c.len)));
      raising(s, c, up);
      lamp(s, 0, s.man.lamp().add(V(-0.1, 0.2, 1.0)), "#4dffb0", 12 + up * 6, 9);
      s.fx.fog.show(c.t, 0, -2, 0.12);
    }),
  });
  on("under", 0, {
    set: "town", env: "reveal", cam: { p: [0.1, 5.6, 2.2], t: [0.52, 6.65, -4.0], fov: 27 }, to: { p: [0.15, 5.9, 1.0], t: [0.43, 6.72, -4.0], fov: 26 }, ease: "linear",
    sfx: [["swell", 0.1, 1.0], ["sub", 1.1, 1.0]], fx: { dof: 4, sharp: [0.42, 6.7, -3.7], captionY: 0.86, bloom: 0.9 },
    run: run((s, c) => {
      const end = T.e("under");
      const reveal = smooth(clamp((c.t - T.s("under", 1)) / Math.max(0.6, end - T.s("under", 1))));
      raising(s, c, 1);
      s.man.face(reveal, "smile");
      lamp(s, 0, s.man.lamp().add(V(-0.2, 0.3, 0.9)), "#4dffb0", 5 + reveal * 7, 8);
    }),
  });
  on("hello", 0, {
    set: "town", env: "reveal", cam: { p: [0.3, 6.1, 0.8], t: [0.38, 6.72, -4.0], fov: 26 }, to: { p: [0.33, 6.3, 0.0], t: [0.37, 6.72, -4.0], fov: 25 }, ease: "linear",
    sfx: [["sting", 0.02, 0.8], ["whisper", 0.05, 0.8]], fx: { dof: 4, sharp: [0.42, 6.7, -3.7], captionY: 0.86, bloom: 1.0 },
    run: run((s, c) => {
      raising(s, c, 1);
      const open = mouth(data.words as Data["words"], c.t, "L");
      s.man.face(1, open > 0.45 ? "open" : "smile", open);
      s.man.head.rotation.z = 0.08 * smooth(c.lt / 1.5);
      lamp(s, 0, s.man.lamp().add(V(-0.2, 0.3, 0.9)), "#4dffb0", 11, 8);
    }),
  });
  // cut to black on "shadow", then the card
  on("hello", 4, {
    set: "black", env: "black", cam: { p: [0, 4, 10], t: [0, 4, 0], fov: 40 }, ease: "linear",
    sfx: [["boom", 0.0, 1.0], ["sub", 0.0, 1.0]], fx: { black: true, captionY: 0.5 },
  });
  list.push({
    at: T.e("hello") + 0.55, set: "black", env: "black", cam: { p: [0, 4, 10], t: [0, 4, 0], fov: 40 },
    sfx: [["bong", 0.02, 0.8], ["shimmer", 0.3, 0.6]], fx: { black: true, hideCaptions: true, card: "SHADOWLESS\nPART 2\nfollow to see who cut him loose" },
  });
  return list;
}

/** Pose the Lantern Man's arms (the same number format as character poses). */
function pose2(s: S, p: Pose) {
  for (const n of ["armL", "armR", "foreL", "foreR", "handL", "handR"] as const) {
    const v = p[n];
    if (v) s.man[n].rotation.set(v[0], v[1], v[2]);
  }
}

const video: VideoDef = {
  id: "ep1",
  data: data as Data,
  build: (root) => makeStage(root) as unknown as StageBase,
  shots: shots as unknown as VideoDef["shots"],
};
export default video;
