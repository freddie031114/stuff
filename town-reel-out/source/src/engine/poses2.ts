// Acting for the jointed characters. Pure functions of time; the director resets everyone first.
// Negative rotation.x swings a limb forward; positive rotation.z swings the left arm inward.
import { Person } from "./rig2";
import { clamp, smooth } from "./kit";

const S = Math.sin, C = Math.cos;

export function idle(p: Person, t: number) {
  const b = S(t * 2.5 + p.phase);
  p.torso.position.y = 2.0 + b * 0.028;
  p.head.rotation.z += S(t * 1.2 + p.phase) * 0.03;
  p.head.rotation.y += S(t * 0.7 + p.phase * 2) * 0.05;
  p.armL.rotation.z -= b * 0.02;
  p.armR.rotation.z += b * 0.02;
  p.foreL.rotation.x -= 0.1; p.foreR.rotation.x -= 0.1;
}

export function walk(p: Person, t: number, speed = 1) {
  const a = t * 7.6 * speed + p.phase, s = S(a);
  p.legL.rotation.x = s * 0.55; p.legR.rotation.x = -s * 0.55;
  p.shinL.rotation.x = Math.max(0, C(a)) * 0.7; p.shinR.rotation.x = Math.max(0, -C(a)) * 0.7;
  p.armL.rotation.x = -s * 0.55; p.armR.rotation.x = s * 0.55;
  p.foreL.rotation.x = -0.35; p.foreR.rotation.x = -0.35;
  p.body.position.y = Math.abs(C(a)) * 0.1;
  p.torso.rotation.y = s * 0.08;
}

/** Hands on a rope in front of the chest; ph advances one reach per whole number. */
/** One arm on a rope: u = 0 holds at the chest, u = 1 stretches up past the head (toy arms stretch). */
export function reach(p: Person, side: "L" | "R", u: number) {
  const k = clamp(u) * clamp(u) * (3 - 2 * clamp(u)), dir = side === "L" ? 1 : -1;
  const arm = side === "L" ? p.armL : p.armR, fore = side === "L" ? p.foreL : p.foreR, hand = side === "L" ? p.handL : p.handR;
  const long = 1 + 0.4 * k;
  arm.scale.y = long; hand.scale.y = 1 / long;
  arm.rotation.set(-1.28 - 1.48 * k, 0, dir * (0.93 - 0.5 * k));
  fore.rotation.x = -0.24 + 0.18 * k;
}

/** Hand over hand: ph counts grips, so whole numbers are clean holds with one arm high and the face clear. */
export function climb(p: Person, ph: number) {
  const s = C(ph * Math.PI);
  reach(p, "L", 0.5 + 0.62 * s);
  reach(p, "R", 0.5 - 0.62 * s);
  p.legL.rotation.x = -0.75 - 0.4 * s; p.legR.rotation.x = -0.75 + 0.4 * s;
  p.shinL.rotation.x = 1.25 + 0.2 * s; p.shinR.rotation.x = 1.25 - 0.2 * s;
  p.legL.position.x = -0.4; p.legR.position.x = 0.4;
  p.body.position.y = Math.abs(S(ph * Math.PI)) * 0.14;
  p.head.rotation.x = -0.1;
  p.shadow.visible = false;
}

/** Climbing with the legs folded: no help from them at all. */
export function lotusClimb(p: Person, ph: number) {
  climb(p, ph);
  p.legL.position.x = -0.5; p.legR.position.x = 0.5;
  p.legL.rotation.set(-1.45, -0.75, 0);
  p.legR.rotation.set(-1.45, 0.75, 0);
  p.shinL.rotation.set(0.12, 0, 1.85);
  p.shinR.rotation.set(-0.12, 0, -1.85);
  p.head.rotation.x = 0;
}

/** Just hanging from one or both hands. */
export function hang(p: Person, t: number, hands: "both" | "L" | "R" = "both") {
  const sway = S(t * 2.2 + p.phase) * 0.06;
  if (hands !== "R") { p.armL.rotation.set(-2.9, 0, 0.46); p.armL.scale.y = 1.4; p.handL.scale.y = 1 / 1.4; }
  else p.armL.rotation.set(0.1, 0, -0.35);
  if (hands !== "L") { p.armR.rotation.set(-2.9, 0, -0.46); p.armR.scale.y = 1.4; p.handR.scale.y = 1 / 1.4; }
  else p.armR.rotation.set(0.1, 0, 0.35);
  p.legL.rotation.x = sway - 0.1; p.legR.rotation.x = -sway + 0.12;
  p.shinL.rotation.x = 0.35; p.shinR.rotation.x = 0.55;
  p.body.rotation.z = sway * 0.8;
  p.shadow.visible = false;
}

export function cheer(p: Person, t: number) {
  const b = Math.abs(S(t * 6.5 + p.phase));
  p.body.position.y = b * 0.55;
  p.armL.rotation.z = -2.55 - S(t * 12 + p.phase) * 0.2;
  p.armR.rotation.z = 2.55 + S(t * 12 + p.phase) * 0.2;
  p.legL.rotation.x = -b * 0.25; p.shinL.rotation.x = b * 0.5;
}

/** One fist punched up on a beat; since = seconds since the beat. */
export function fist(p: Person, since: number, side: "L" | "R" = "R") {
  const k = since < 0.09 ? since / 0.09 : 1 - clamp((since - 0.14) / 0.3) * 0.45;
  const arm = side === "R" ? p.armR : p.armL, fore = side === "R" ? p.foreR : p.foreL;
  arm.rotation.set(-0.5 - 2.5 * k, 0, (side === "R" ? 1 : -1) * 0.18);
  fore.rotation.x = -1.7 * (1 - k);
  p.body.position.y += since < 0.16 ? S((since / 0.16) * Math.PI) * 0.22 : 0;
  p.head.rotation.x += since < 0.12 ? -0.12 : 0;
}

/** Arm up beside the head, other hand on the heart: swearing to it. */
export function oath(p: Person, k = 1) {
  p.armR.rotation.set(-0.25 * k, 0, 1.45 * k);
  p.foreR.rotation.set(-0.2 * k, 0, 1.6 * k);
  p.armL.rotation.set(-0.55 * k, 0, 0.3 * k);
  p.foreL.rotation.set(-1.3 * k, 0, 0.55 * k);
}

export function flex(p: Person, k = 1) {
  p.armL.rotation.z = -1.55 * k; p.armR.rotation.z = 1.55 * k;
  p.foreL.rotation.z = -1.75 * k; p.foreR.rotation.z = 1.75 * k;
}

export function laughAt(p: Person, t: number, aim = 0) {
  const b = S(t * 17 + p.phase);
  p.torso.rotation.x = -0.14 + b * 0.05;
  p.head.rotation.x = -0.16 + b * 0.05;
  p.body.position.y = Math.abs(b) * 0.08;
  p.armR.rotation.set(-1.5 + b * 0.06, aim, 0);
  p.armL.rotation.set(-0.5, 0, 0.35);
  p.foreL.rotation.x = -1.25;
}

export function point(p: Person, side: "L" | "R" = "R", pitch = -1.55, inward = 0.12) {
  const arm = side === "R" ? p.armR : p.armL;
  arm.rotation.set(pitch, 0, side === "R" ? -inward : inward);
}

export function sit(p: Person, drop = 0.65) {
  p.body.position.y = -drop;
  p.legL.rotation.x = -1.5; p.legR.rotation.x = -1.5;
  p.shinL.rotation.x = 1.4; p.shinR.rotation.x = 1.4;
  p.armL.rotation.x = -0.35; p.armR.rotation.x = -0.35;
  p.foreL.rotation.x = -0.9; p.foreR.rotation.x = -0.9;
  p.shadow.visible = false;
}

export function slump(p: Person, k = 1) {
  p.head.rotation.x += 0.34 * k;
  p.torso.rotation.x += 0.16 * k;
  p.armL.rotation.x += -0.22 * k; p.armR.rotation.x += -0.22 * k;
  p.body.position.y -= 0.12 * k;
  p.shinL.rotation.x += 0.12 * k; p.shinR.rotation.x += 0.12 * k;
}

/** Keel over backwards and lie flat. k: 0 standing, 1 on the ground. */
export function flop(p: Person, k: number) {
  const e = clamp(k) * clamp(k);
  p.body.rotation.x = -1.52 * e;
  p.body.position.y = 0.55 * e;
  p.armL.rotation.z = -1.0 * e - 0.05; p.armR.rotation.z = 1.0 * e + 0.05;
  p.legL.rotation.x = -0.18 * e * S(p.phase); p.legR.rotation.x = 0.1 * e * S(p.phase * 2);
  p.shadow.visible = e < 0.4;
}

/** Push-up along +z. k: 0 arms straight, 1 chest down. */
export function pushup(p: Person, k: number, oneArm = false) {
  const a = 1.14 + 0.2 * k;
  p.body.rotation.x = a;
  p.body.position.set(0, 0.15, -2.2);
  p.armL.rotation.set(-a + 0.55 * k, 0, -0.12 - 0.35 * k);
  p.foreL.rotation.x = -1.05 * k;
  if (oneArm) { p.armR.rotation.set(0.55, 0, -0.3); p.foreR.rotation.set(0, 0, -1.2); }
  else { p.armR.rotation.set(-a + 0.55 * k, 0, 0.12 + 0.35 * k); p.foreR.rotation.x = -1.05 * k; }
  p.head.rotation.x = -0.75;
  p.shadow.visible = false;
}

export function jab(p: Person, ph: number) {
  const n = Math.floor(ph), k = S(clamp((ph - n) * 2) * Math.PI);
  const l = n % 2 === 0;
  p.armL.rotation.set(l ? -0.7 - 0.95 * k : -0.7, 0, 0.18);
  p.armR.rotation.set(!l ? -0.7 - 0.95 * k : -0.7, 0, -0.18);
  p.foreL.rotation.x = l ? -1.5 * (1 - k) : -1.5;
  p.foreR.rotation.x = !l ? -1.5 * (1 - k) : -1.5;
  p.torso.rotation.y = (l ? 1 : -1) * 0.22 * k;
  p.legL.rotation.x = -0.18; p.legR.rotation.x = 0.18; p.shinL.rotation.x = 0.25;
}

export function kneel(p: Person, k = 1) {
  p.body.position.y = -0.95 * k;
  p.legL.rotation.x = -1.5 * k; p.shinL.rotation.x = 1.5 * k;
  p.shinR.rotation.x = 1.5 * k;
}

/** Hands reaching forward, e.g. to hold or take something. */
export function hold(p: Person, k = 1, height = -1.1, spread = 0.2) {
  p.armL.rotation.set(height * k, 0, spread * k);
  p.armR.rotation.set(height * k, 0, -spread * k);
  p.foreL.rotation.x = -0.55 * k; p.foreR.rotation.x = -0.55 * k;
}

export function nod(p: Person, t: number) { p.head.rotation.x += S(t * 10) * 0.12; }
export function shakeHead(p: Person, t: number) { p.head.rotation.y += S(t * 13) * 0.3; }
export function ease(t: number, at: number, dur: number) { return smooth((t - at) / dur); }
