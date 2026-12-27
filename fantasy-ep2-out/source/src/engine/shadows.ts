// Living shadows: smoke-black creatures with ragged, boiling edges and glowing eyes. They can rise out of
// the ground, and be drawn, streaming, into the lantern.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTex, group, rng, clamp } from "./kit";
import { strand } from "./rig";

const NOISE = /* glsl */ `
float hash13(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const VERT = /* glsl */ `
uniform float uTime, uAmp, uSuck, uRange, uFreq;
uniform vec3 uTarget;
varying vec3 vN, vView, vLocal;
varying float vSuck;
#include <fog_pars_vertex>
${NOISE}
void main() {
  vec3 p = position;
  float n = vnoise(p * uFreq + vec3(0.0, -uTime * 2.1, uTime * 0.7));
  float n2 = vnoise(p * uFreq * 2.3 + vec3(uTime * 1.3, -uTime * 3.0, 0.0));
  p += normal * ((n - 0.45) * uAmp + (n2 - 0.5) * uAmp * 0.6);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vSuck = 0.0;
  if (uSuck > 0.001) {
    float d = distance(world.xyz, uTarget);
    float k = clamp((uSuck * 2.2 - d / uRange) * 1.4 + (n - 0.5) * 0.5, 0.0, 1.0);
    vec3 rel = world.xyz - uTarget;
    float ang = k * k * 5.0;
    float c = cos(ang), s = sin(ang);
    rel.xy = mat2(c, s, -s, c) * rel.xy;
    world.xyz = uTarget + rel * (1.0 - k * k);
    vSuck = k;
  }
  vec4 mvPosition = viewMatrix * world;
  vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * normal);
  vView = -mvPosition.xyz;
  vLocal = p;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime, uDissolve, uFreq, uRimPower;
uniform vec3 uBase, uRim;
varying vec3 vN, vView, vLocal;
varying float vSuck;
#include <fog_pars_fragment>
${NOISE}
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vView)));
  float fres = 1.0 - ndv;
  float n = vnoise(vLocal * uFreq * 2.6 + vec3(0.0, -uTime * 3.2, uTime));
  if (fres + (n - 0.5) * 0.95 > 0.84) discard;
  float form = vnoise(vLocal * uFreq * 1.3 + vec3(uTime * 0.6, -uTime, 3.0));
  if (form < uDissolve * 1.15 - 0.05) discard;
  float swirl = vnoise(vLocal * uFreq * 0.9 + vec3(uTime * 0.5, -uTime * 1.4, -uTime * 0.3));
  vec3 col = uBase * (0.55 + swirl * 0.9);
  col += uRim * pow(fres, uRimPower) * (0.55 + 0.9 * swirl);
  // the edge of a dissolving or swallowed part burns a little
  col += uRim * 2.0 * smoothstep(0.09, 0.0, form - (uDissolve * 1.15 - 0.05)) * step(0.02, uDissolve);
  col += uRim * vSuck * vSuck * 1.6;
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}`;

export function shadowMaterial(base = "#07060d", rim = "#3a2468", amp = 0.22, freq = 1.1, rimPower = 1.8) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uAmp: { value: amp }, uFreq: { value: freq }, uSuck: { value: 0 }, uRange: { value: 6 },
      uTarget: { value: new THREE.Vector3() }, uDissolve: { value: 0 }, uRimPower: { value: rimPower },
      uBase: { value: new THREE.Color(base) }, uRim: { value: new THREE.Color(rim) },
    }]),
  });
}

// ---------- geometry pieces ----------
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clean = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  if (n.attributes.uv) n.deleteAttribute("uv");
  if (n.attributes.color) n.deleteAttribute("color");
  return n;
};
function ell(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, rot?: [number, number, number], seg = 18) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
  g.scale(rx, ry, rz);
  if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
  g.translate(cx, cy, cz);
  return clean(g);
}
/** A capsule between two points, radius r0 at a and r1 at b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 12) {
  const dir = b.clone().sub(a), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 6, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()));
  g.translate(a.x, a.y, a.z);
  return [clean(g), ell(a.x, a.y, a.z, r0, r0, r0, undefined, seg), ell(b.x, b.y, b.z, r1, r1, r1, undefined, seg)];
}
/** A tube along a curve whose radius changes along it. */
function tube(points: THREE.Vector3[], radius: (u: number) => number, segs = 40, sides = 12) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, c = curve.getPointAt(u), r = radius(u);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const v = c.clone().addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
      pos.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return clean(g);
}
function tuft(base: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, bend = V(0, -0.4, 0)) {
  return clean(strand(base, dir, len, rad, bend, 4, 5, 0.8));
}

export type Kind = "wolf" | "curl" | "bear" | "stag" | "hawk" | "cat" | "fox" | "bunny";

type Built = { geo: THREE.BufferGeometry; eyes: [number, number, number][]; eyeSize: number; eyeTilt: number; height: number };

function wolfGeo(): Built {
  const g: THREE.BufferGeometry[] = [];
  g.push(ell(0, 3.25, 0.5, 1.35, 1.6, 1.7, [-0.15, 0, 0]));
  g.push(ell(0, 3.05, -1.7, 1.1, 1.2, 1.45));
  g.push(...limb(V(0, 3.4, 0.2), V(0, 3.2, -1.7), 1.25, 1.0));
  g.push(...limb(V(0, 3.7, 1.0), V(0, 5.05, 2.15), 1.05, 0.72));
  g.push(ell(0, 5.35, 2.45, 0.92, 0.82, 0.95));
  // muzzle and jaw, a little open
  g.push(...limb(V(0, 5.22, 3.0), V(0, 5.0, 4.15), 0.5, 0.25));
  g.push(...limb(V(0, 4.8, 2.85), V(0, 4.38, 3.85), 0.34, 0.17));
  g.push(ell(0, 5.08, 4.28, 0.2, 0.17, 0.17));
  for (const s of [-1, 1]) {
    g.push(tuft(V(s * 0.45, 5.9, 2.2), V(s * 0.45, 1, -0.15), 1.35, 0.4, V(s * 0.15, -0.15, -0.3)));
    g.push(ell(s * 0.55, 5.35, 2.85, 0.45, 0.34, 0.45));
    // cheek fur
    for (let i = 0; i < 4; i++) g.push(tuft(V(s * 0.66, 5.2 - i * 0.2, 2.3), V(s, -0.25 - i * 0.18, -0.55), 0.95 - i * 0.08, 0.3));
    // legs
    g.push(...limb(V(s * 0.82, 3.2, 1.15), V(s * 0.92, 1.55, 1.35), 0.6, 0.34));
    g.push(...limb(V(s * 0.92, 1.55, 1.35), V(s * 0.95, 0.35, 1.45), 0.34, 0.27));
    g.push(ell(s * 0.95, 0.24, 1.7, 0.46, 0.3, 0.62));
    g.push(ell(s * 0.85, 2.85, -1.85, 0.55, 0.95, 0.8, [0.4, 0, 0]));
    g.push(...limb(V(s * 0.95, 2.3, -1.6), V(s * 1.0, 1.2, -2.35), 0.42, 0.26));
    g.push(...limb(V(s * 1.0, 1.2, -2.35), V(s * 1.0, 0.3, -1.85), 0.26, 0.24));
    g.push(ell(s * 1.0, 0.22, -1.65, 0.42, 0.28, 0.58));
  }
  // ruff
  const r = rng(41);
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2, u = r();
    const c = V(0, 3.5 + u * 1.5, 0.9 + u * 1.1), rad = 1.2 - u * 0.4;
    const out = V(Math.sin(a), Math.cos(a) * 0.8, -0.55);
    g.push(tuft(c.clone().addScaledVector(V(Math.sin(a), Math.cos(a), 0), rad * 0.75), out, 0.8 + r() * 0.55, 0.3));
  }
  for (let i = 0; i < 16; i++) g.push(tuft(V((r() - 0.5) * 0.8, 4.3 - i * 0.04, 0.8 - i * 0.2), V((r() - 0.5) * 0.3, 0.6, -0.8), 0.9, 0.3));
  // tail
  g.push(tube([V(0, 3.3, -2.7), V(0, 3.5, -3.9), V(0, 4.3, -4.6), V(0, 5.3, -4.7)], (u) => 0.32 + Math.sin(u * Math.PI) * 0.55 - u * 0.2));
  for (let i = 0; i < 18; i++) { const u = r(); g.push(tuft(V((r() - 0.5) * 0.6, 3.4 + u * 1.7, -3.4 - u * 1.2), V((r() - 0.5), 0.4 + r(), -1), 1.0, 0.28)); }
  return { geo: mergeGeometries(g)!, eyes: [[-0.4, 5.55, 3.27], [0.4, 5.55, 3.27]], eyeSize: 0.21, eyeTilt: 0.42, height: 6.8 };
}

function curlGeo(): Built {
  // lying in a circle round whoever sits in the middle; the head rests at the front left
  const g: THREE.BufferGeometry[] = [];
  const R = 4.1, pts: THREE.Vector3[] = [];
  const A0 = 0.55 * Math.PI, A1 = -1.12 * Math.PI;
  for (let i = 0; i <= 10; i++) { const a = A0 + (A1 - A0) * (i / 10); pts.push(V(Math.sin(a) * R, 1.15 + (i < 2 ? 0.35 : 0), Math.cos(a) * R * 0.82 - 0.4)); }
  g.push(tube(pts, (u) => (u < 0.55 ? 1.5 - u * 0.4 : 1.28 - (u - 0.55) * 1.1) * (1 - 0.35 * Math.max(0, 0.08 - u) / 0.08), 70, 18));
  const head = V(Math.sin(A0 + 0.42) * (R - 0.2), 1.35, Math.cos(A0 + 0.42) * (R * 0.82) - 0.4);
  const fwd = V(-head.x * 0.7, -0.05, 0.75).normalize(), side = V(fwd.z, 0, -fwd.x);
  g.push(ell(head.x, head.y + 0.15, head.z, 0.98, 0.86, 0.98));
  g.push(...limb(head.clone().addScaledVector(fwd, 0.55).add(V(0, -0.02, 0)), head.clone().addScaledVector(fwd, 1.75).add(V(0, -0.38, 0)), 0.52, 0.25));
  g.push(ell(head.x + fwd.x * 1.88, head.y - 0.32, head.z + fwd.z * 1.88, 0.2, 0.17, 0.17));
  for (const s of [-1, 1]) g.push(tuft(head.clone().addScaledVector(side, s * 0.5).add(V(0, 0.7, 0)).addScaledVector(fwd, -0.15), V(side.x * s * 0.5, 1, side.z * s * 0.5), 1.25, 0.38, V(0, -0.2, 0)));
  g.push(...limb(head.clone().add(V(0, -0.3, 0)), pts[1], 0.85, 1.25));
  for (const s of [-1, 1]) g.push(ell(head.x + fwd.x * 0.9 + side.x * s * 0.95, 0.36, head.z + fwd.z * 0.9 + side.z * s * 0.95, 0.4, 0.3, 0.75, [0, Math.atan2(fwd.x, fwd.z), 0]));
  const curve = new THREE.CatmullRomCurve3(pts), r = rng(5);
  for (let i = 0; i < 90; i++) {
    const u = r() * 0.95, c = curve.getPointAt(u), t = curve.getTangentAt(u);
    const outw = V(c.x, 0, c.z + 0.4).normalize();
    const up = r();
    g.push(tuft(c.clone().addScaledVector(outw, (1 - up) * 0.8).add(V(0, up * 1.15, 0)), outw.clone().multiplyScalar(1 - up).add(V(0, up, 0)).addScaledVector(t, 0.8), 0.7 + r() * 0.5, 0.32));
  }
  const end = pts[pts.length - 1];
  for (let i = 0; i < 26; i++) g.push(tuft(end.clone().add(V((r() - 0.5) * 0.8, (r() - 0.3) * 0.5, (r() - 0.5) * 0.8)), V(Math.sin(A1 - 0.9), (r() - 0.3), Math.cos(A1 - 0.9)), 1.6, 0.4));
  const e = head.clone().addScaledVector(fwd, 0.9).add(V(0, 0.22, 0));
  const eyes = [-1, 1].map((s) => { const p = e.clone().addScaledVector(side, s * 0.4); return [p.x, p.y, p.z] as [number, number, number]; });
  return { geo: mergeGeometries(g)!, eyes, eyeSize: 0.19, eyeTilt: 0.15, height: 3 };
}

function bearGeo(): Built {
  const g: THREE.BufferGeometry[] = [];
  g.push(ell(0, 3.3, 0, 2.1, 2.45, 1.6, [0.1, 0, 0]));
  g.push(ell(0, 4.7, 0.25, 1.85, 1.3, 1.35));
  g.push(ell(0, 6.25, 0.75, 1.0, 0.95, 0.95));
  g.push(...limb(V(0, 6.05, 1.4), V(0, 5.85, 2.1), 0.48, 0.3));
  for (const s of [-1, 1]) {
    g.push(ell(s * 0.75, 7.02, 0.55, 0.36, 0.38, 0.22));
    g.push(...limb(V(s * 1.6, 4.9, 0.2), V(s * 2.9, 4.6, 1.1), 0.85, 0.6));
    g.push(...limb(V(s * 2.9, 4.6, 1.1), V(s * 2.65, 6.0, 1.9), 0.6, 0.46));
    g.push(ell(s * 2.62, 6.25, 2.0, 0.6, 0.62, 0.42));
    for (let k = -1; k <= 1; k++) g.push(tuft(V(s * 2.62 + k * 0.26, 6.7, 2.1), V(k * 0.2, 1, 0.45), 0.6, 0.13, V(0, -0.1, 0.7)));
    g.push(...limb(V(s * 0.95, 1.9, 0.1), V(s * 1.25, 0.35, 0.4), 0.95, 0.6));
    g.push(ell(s * 1.3, 0.3, 0.8, 0.65, 0.34, 0.9));
  }
  const r = rng(8);
  for (let i = 0; i < 46; i++) {
    const a = (r() - 0.5) * Math.PI * 1.7, y = 2.4 + r() * 4.1;
    const w = y > 5.3 ? 0.9 : 1.85;
    g.push(tuft(V(Math.sin(a) * w, y, Math.cos(a) * w * 0.55 - 0.15), V(Math.sin(a), 0.2, Math.cos(a) * 0.3 - 0.4), 0.85, 0.34));
  }
  return { geo: mergeGeometries(g)!, eyes: [[-0.44, 6.62, 1.72], [0.44, 6.62, 1.72]], eyeSize: 0.2, eyeTilt: 0.35, height: 7.4 };
}

function stagGeo(): Built {
  const g: THREE.BufferGeometry[] = [];
  g.push(ell(0, 3.7, -0.3, 0.95, 1.15, 1.85));
  g.push(ell(0, 3.95, 0.9, 1.0, 1.25, 0.95));
  g.push(...limb(V(0, 4.3, 1.2), V(0, 6.1, 2.0), 0.62, 0.38));
  g.push(ell(0, 6.4, 2.15, 0.52, 0.56, 0.62));
  g.push(...limb(V(0, 6.3, 2.5), V(0, 5.95, 3.35), 0.34, 0.18));
  for (const s of [-1, 1]) {
    g.push(tuft(V(s * 0.35, 6.75, 1.95), V(s, 0.55, -0.3), 0.8, 0.22));
    g.push(tube([V(s * 0.22, 6.85, 2.05), V(s * 0.9, 7.7, 1.75), V(s * 1.55, 8.5, 1.75), V(s * 1.55, 9.45, 2.15)], (u) => 0.19 - u * 0.13, 24, 8));
    g.push(tube([V(s * 0.72, 7.5, 1.82), V(s * 0.6, 8.2, 2.35), V(s * 0.7, 8.75, 2.6)], (u) => 0.12 - u * 0.08, 12, 7));
    g.push(tube([V(s * 1.3, 8.2, 1.73), V(s * 2.05, 8.6, 1.5), V(s * 2.4, 9.25, 1.55)], (u) => 0.11 - u * 0.08, 12, 7));
    g.push(tube([V(s * 1.55, 8.75, 1.82), V(s * 1.05, 9.35, 1.7), V(s * 0.9, 9.95, 1.9)], (u) => 0.1 - u * 0.075, 12, 7));
    for (const [z, k] of [[1.15, 1], [-1.55, -1]] as const) {
      g.push(...limb(V(s * 0.55, 3.2, z), V(s * 0.62, 1.75, z + 0.22 * k), 0.36, 0.17));
      g.push(...limb(V(s * 0.62, 1.75, z + 0.22 * k), V(s * 0.64, 0.25, z + 0.05 * k), 0.17, 0.14));
      g.push(ell(s * 0.64, 0.18, z + 0.1, 0.2, 0.22, 0.26));
    }
  }
  const r = rng(12);
  for (let i = 0; i < 22; i++) g.push(tuft(V((r() - 0.5) * 0.9, 4.0 + r() * 1.3, 1.4 + r() * 0.3), V((r() - 0.5), -0.6, 0.6), 0.8, 0.24));
  g.push(tuft(V(0, 4.3, -2.0), V(0, 0.3, -1), 0.9, 0.34));
  return { geo: mergeGeometries(g)!, eyes: [[-0.3, 6.56, 2.68], [0.3, 6.56, 2.68]], eyeSize: 0.13, eyeTilt: 0.2, height: 10 };
}

function hawkGeo(): Built {
  const g: THREE.BufferGeometry[] = [];
  g.push(ell(0, 4.6, 0, 0.95, 1.55, 0.85, [0.25, 0, 0]));
  g.push(ell(0, 6.35, 0.55, 0.66, 0.62, 0.68));
  g.push(tube([V(0, 6.35, 1.05), V(0, 6.28, 1.55), V(0, 5.85, 1.75)], (u) => 0.26 - u * 0.23, 14, 8));
  const r = rng(19);
  for (const s of [-1, 1]) {
    g.push(tube([V(s * 0.6, 5.3, 0), V(s * 2.3, 6.5, -0.2), V(s * 4.0, 7.0, -0.35), V(s * 5.2, 6.7, -0.4)], (u) => 0.46 - u * 0.34, 24, 9));
    for (let i = 0; i < 17; i++) {
      const u = i / 16, x = s * (0.7 + u * 4.55), y = 5.35 + Math.sin(u * Math.PI * 0.72) * 1.85;
      const len = 1.5 + u * 1.5 - Math.max(0, u - 0.86) * 4;
      g.push(tuft(V(x, y, -0.25), V(s * u * 0.85, -1, -0.12), len, 0.33, V(s * 0.25 * u, 0.12, -0.1)));
    }
    g.push(...limb(V(s * 0.4, 3.4, 0.1), V(s * 0.5, 2.6, 0.45), 0.22, 0.14));
    for (let k = -1; k <= 1; k++) g.push(tuft(V(s * 0.5 + k * 0.14, 2.6, 0.5), V(k * 0.4, -0.7, 0.8), 0.55, 0.1, V(0, -0.6, 0)));
    g.push(tuft(V(s * 0.3, 6.9, 0.3), V(s * 0.4, 0.5, -0.8), 0.9, 0.2));
  }
  for (let i = -3; i <= 3; i++) g.push(tuft(V(i * 0.16, 3.4, -0.35), V(i * 0.16 + (r() - 0.5) * 0.1, -1, -0.45), 2.2, 0.3, V(0, 0.1, -0.2)));
  return { geo: mergeGeometries(g)!, eyes: [[-0.3, 6.5, 1.14], [0.3, 6.5, 1.14]], eyeSize: 0.14, eyeTilt: 0.4, height: 7.5 };
}

function critterGeo(kind: "cat" | "fox" | "bunny"): Built {
  const g: THREE.BufferGeometry[] = [];
  g.push(ell(0, 0.85, -0.2, 0.55, 0.7, 0.68));
  g.push(ell(0, 1.75, 0.25, 0.5, 0.46, 0.46));
  if (kind === "fox") g.push(...limb(V(0, 1.68, 0.55), V(0, 1.55, 1.1), 0.22, 0.08));
  for (const s of [-1, 1]) {
    g.push(tuft(V(s * 0.26, 2.05, 0.2), V(s * (kind === "bunny" ? 0.15 : 0.35), 1, -0.1), kind === "bunny" ? 1.1 : 0.55, kind === "bunny" ? 0.17 : 0.22));
    g.push(...limb(V(s * 0.26, 0.9, 0.3), V(s * 0.28, 0.14, 0.45), 0.2, 0.15));
  }
  if (kind !== "bunny") g.push(tube([V(0, 0.5, -0.8), V(0.3, 0.6, -1.35), V(0.6, 1.3, -1.35), V(0.45, 1.85, -1.0)], (u) => (kind === "fox" ? 0.14 + Math.sin(u * Math.PI) * 0.24 : 0.13 - u * 0.05), 20, 8));
  else g.push(ell(0, 0.7, -0.9, 0.26, 0.26, 0.26));
  return { geo: mergeGeometries(g)!, eyes: [[-0.19, 1.84, 0.68], [0.19, 1.84, 0.68]], eyeSize: 0.09, eyeTilt: 0.2, height: 2.4 };
}

const builders: Record<Kind, () => Built> = {
  wolf: wolfGeo, curl: curlGeo, bear: bearGeo, stag: stagGeo, hawk: hawkGeo,
  cat: () => critterGeo("cat"), fox: () => critterGeo("fox"), bunny: () => critterGeo("bunny"),
};
const built = new Map<Kind, Built>();

let puffTex: THREE.CanvasTexture | undefined;
function smokePuff() {
  puffTex ??= canvasTex(128, 128, (g) => {
    const r = rng(3);
    for (let i = 0; i < 26; i++) {
      const x = 64 + (r() - 0.5) * 60, y = 64 + (r() - 0.5) * 60, s = 14 + r() * 28;
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, "rgba(255,255,255,0.22)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
  });
  return puffTex;
}

let eyeGlowTex: THREE.CanvasTexture | undefined;
function eyeGlow() {
  eyeGlowTex ??= canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return eyeGlowTex;
}

export class Shade {
  root = new THREE.Group();
  body: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  private eyes: THREE.Group;
  private eyeMat: THREE.MeshBasicMaterial;
  private glows: THREE.Sprite[] = [];
  private puffs: THREE.Sprite[] = [];
  height: number;
  private puffSeed: number;
  private first: { eye: string; rim: string; base: string };

  constructor(public kind: Kind, parent: THREE.Object3D, opts: { eye?: string; base?: string; rim?: string; scale?: number; seed?: number; puffs?: number } = {}) {
    let b = built.get(kind);
    if (!b) { b = builders[kind](); built.set(kind, b); }
    this.height = b.height;
    const small = b.height < 3;
    this.mat = shadowMaterial(opts.base, opts.rim, small ? 0.09 : 0.3, small ? 3 : 1.15, 2.6);
    this.first = { eye: opts.eye ?? "#ffb52e", rim: opts.rim ?? "#3a2468", base: opts.base ?? "#07060d" };
    this.body = new THREE.Mesh(b.geo, this.mat);
    this.body.frustumCulled = false;
    this.root.add(this.body);
    this.eyes = group(this.root);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: opts.eye ?? "#ffb52e", fog: false });
    this.eyeMat.color.multiplyScalar(3.2);
    for (const [i, p] of b.eyes.entries()) {
      const s = i === 0 ? -1 : 1;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.eyeMat);
      eye.position.set(...p);
      eye.scale.set(b.eyeSize, b.eyeSize * 0.42, b.eyeSize * 0.45);
      eye.rotation.set(0, s * 0.25, s * b.eyeTilt);
      this.eyes.add(eye);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: eyeGlow(), color: opts.eye ?? "#ff9a1e", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.position.set(p[0], p[1], p[2] + b.eyeSize * 0.6);
      glow.scale.setScalar(b.eyeSize * 6);
      this.glows.push(glow);
      this.eyes.add(glow);
    }
    const n = opts.puffs ?? (small ? 8 : 22);
    this.puffSeed = opts.seed ?? 1;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokePuff(), color: "#05040a", transparent: true, opacity: 0.7, depthWrite: false, fog: true }));
      this.puffs.push(s);
      this.root.add(s);
    }
    this.root.scale.setScalar(opts.scale ?? 1);
    parent.add(this.root);
  }

  setColors(eye: string, rim: string, base?: string) {
    (this.mat.uniforms.uRim.value as THREE.Color).set(rim);
    if (base) (this.mat.uniforms.uBase.value as THREE.Color).set(base);
    this.eyeMat.color.set(eye).multiplyScalar(3.2);
    for (const g of this.glows) (g.material as THREE.SpriteMaterial).color.set(eye);
  }

  reset() {
    this.root.visible = false;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.setColors(this.first.eye, this.first.rim, this.first.base);
    this.mat.uniforms.uSuck.value = 0;
    this.mat.uniforms.uDissolve.value = 0;
    this.body.visible = true;
  }

  /**
   * Place it. form: 0 (nothing) to 1 (whole), it boils up out of the ground. eyesOpen 0 to 1.
   */
  show(t: number, x: number, y: number, z: number, ry: number, scale: number, form = 1, eyesOpen = 1) {
    this.root.visible = true;
    const f = clamp(form);
    this.root.position.set(x, y - (1 - f) * this.height * scale * 0.55, z);
    this.root.rotation.y = ry;
    this.root.scale.set(scale * (0.86 + 0.14 * f), scale * (0.5 + 0.5 * f), scale * (0.86 + 0.14 * f));
    // breathing
    this.body.scale.set(1 + Math.sin(t * 1.7 + this.puffSeed) * 0.012, 1 + Math.sin(t * 2.2 + this.puffSeed) * 0.015, 1);
    this.mat.uniforms.uTime.value = t + this.puffSeed * 3.7;
    this.mat.uniforms.uDissolve.value = 1 - f;
    const open = clamp(eyesOpen) * (f > 0.6 ? 1 : 0);
    this.eyes.visible = open > 0.02;
    this.eyes.scale.set(1, 1, 1);
    this.eyes.children.forEach((c, i) => { if ((c as THREE.Mesh).isMesh) c.scale.y = c.scale.x * 0.42 * open * ((t * 0.9 + i * 0 + this.puffSeed) % 4.3 < 0.1 ? 0.15 : 1); });
    const r = rng(this.puffSeed * 17 + 3);
    const h = this.height;
    this.puffs.forEach((p) => {
      const speed = 0.25 + r() * 0.3, off = r(), a = r() * Math.PI * 2, rad = (0.6 + r() * 1.6) * (h / 6), size = (1.1 + r() * 2.0) * (h / 6);
      const k = (t * speed + off) % 1;
      p.position.set(Math.cos(a + t * 0.4) * rad, k * h * 0.62 * (0.3 + off), Math.sin(a + t * 0.4) * rad - 0.5 * (h / 6));
      p.scale.setScalar(size * (0.6 + k));
      (p.material as THREE.SpriteMaterial).opacity = Math.sin(Math.PI * k) * 0.75 * f;
    });
    return this;
  }

  /** Draw it into a point (the lantern). k from 0 to 1. */
  suck(target: THREE.Vector3, k: number, range = 6) {
    this.mat.uniforms.uTarget.value.copy(target);
    this.mat.uniforms.uSuck.value = k;
    this.mat.uniforms.uRange.value = range;
    if (k > 0.55) this.eyes.visible = false;
    const fade = clamp(1 - k * 1.3);
    this.puffs.forEach((p) => ((p.material as THREE.SpriteMaterial).opacity *= fade));
    return this;
  }
}
