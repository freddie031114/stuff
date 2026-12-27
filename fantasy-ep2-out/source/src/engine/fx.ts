// Effects: the lantern, black ribbons of stolen shadow, flame auras, motes and leaves, debris, splashes.
import * as THREE from "three";
import { canvasTex, group, rng, clamp, ball, cyl } from "./kit";
import { toy, block } from "./look";

let softTex: THREE.CanvasTexture | undefined;
export function soft() {
  softTex ??= canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  return softTex;
}

export function halo(parent: THREE.Object3D, color: string, size: number, opacity = 0.8, additive = true) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color, transparent: true, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  parent.add(s);
  return s;
}

export type LanternColors = { core: string; flame: string; big: string; wisps: string; glass: string };
/** The cold green of the Lantern Man, and the warm light the same lamp had when it stood in Wren's house. */
export const COLD: LanternColors = { core: "#aaffd8", flame: "#56ffb0", big: "#2bd68a", wisps: "#9dffd2", glass: "#7dffc4" };
export const WARM: LanternColors = { core: "#ffe2a8", flame: "#ffb050", big: "#ff8c2a", wisps: "#ffd48a", glass: "#ffc47a" };

/** The Lantern Man's lamp: iron cage, green glass, a cold flame and drifting wisps. */
export class Lantern {
  root = new THREE.Group();
  private core: THREE.Mesh;
  private flame: THREE.Sprite;
  private big: THREE.Sprite;
  private wisps: THREE.Sprite[] = [];
  private glass: THREE.MeshBasicMaterial;

  constructor(parent: THREE.Object3D, c: LanternColors = COLD) {
    const iron = toy("#1a1a20", { rim: true });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 24), iron);
    ring.position.y = 1.42; this.root.add(ring);
    cyl(this.root, 0.06, 0.56, 0.42, iron, 0, 0.88, 0, 6);
    cyl(this.root, 0.6, 0.6, 0.1, iron, 0, 0.67, 0, 6);
    cyl(this.root, 0.62, 0.62, 0.12, iron, 0, -0.6, 0, 6);
    cyl(this.root, 0.3, 0.14, 0.26, iron, 0, -0.78, 0, 6);
    ball(this.root, 0.09, iron, 0, -0.98, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      block(this.root, 0.07, 1.24, 0.07, iron, Math.sin(a) * 0.52, 0.03, Math.cos(a) * 0.52, 0.02, false);
    }
    this.glass = new THREE.MeshBasicMaterial({ color: c.glass, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.18, 6, 1, true), this.glass);
    g.position.y = 0.03; this.root.add(g);
    const cm = new THREE.MeshBasicMaterial({ color: c.core, fog: false });
    cm.color.multiplyScalar(4);
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), cm);
    this.core.scale.set(0.8, 1.5, 0.8);
    this.root.add(this.core);
    this.flame = halo(this.root, c.flame, 1.8, 0.9);
    this.big = halo(this.root, c.big, 6.5, 0.35);
    for (let i = 0; i < 12; i++) this.wisps.push(halo(this.root, c.wisps, 0.22, 0.9));
    parent.add(this.root);
  }

  /** power scales the light: 1 normal, more when it feeds. */
  update(t: number, power = 1) {
    const f = 1 + Math.sin(t * 13) * 0.08 + Math.sin(t * 31 + 2) * 0.05;
    this.core.scale.set(0.8 * f, 1.5 * f * (0.9 + 0.1 * power), 0.8 * f);
    (this.flame.material as THREE.SpriteMaterial).opacity = clamp(0.75 * power * f, 0, 1);
    this.flame.scale.setScalar(1.8 * (0.8 + 0.2 * power) * f);
    (this.big.material as THREE.SpriteMaterial).opacity = clamp(0.3 * power, 0, 0.8);
    this.big.scale.setScalar(6.5 * (0.6 + 0.4 * power));
    this.glass.opacity = 0.14 + 0.1 * power;
    this.wisps.forEach((w, i) => {
      const k = (t * (0.35 + (i % 3) * 0.12) + i * 0.083) % 1;
      const a = t * 2.4 + i * 2.39;
      w.position.set(Math.sin(a) * (0.25 + k * 0.7), -0.2 + k * 2.2, Math.cos(a) * (0.25 + k * 0.7));
      (w.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * 0.9 * clamp(power);
    });
  }
}

/** A camera-facing ribbon along a curve, drawn from tail to head (0 to 1). */
export class Ribbon {
  mesh: THREE.Mesh;
  private edge: THREE.Mesh;
  private n = 48;
  constructor(parent: THREE.Object3D, color = "#030205", edge = "#6a3cb8") {
    const make = (c: string, add: boolean) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((this.n + 1) * 2 * 3), 3));
      const idx: number[] = [];
      for (let i = 0; i < this.n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: add ? 0.45 : 0.96, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false }));
      m.frustumCulled = false;
      m.renderOrder = add ? 3 : 4;
      parent.add(m);
      return m;
    };
    this.edge = make(edge, true);
    this.mesh = make(color, false);
  }
  hide() { this.mesh.visible = this.edge.visible = false; }
  draw(points: THREE.Vector3[], camera: THREE.Camera, t: number, tail: number, head: number, width: number, wobble = 0.5, seed = 0) {
    this.mesh.visible = this.edge.visible = head - tail > 0.01;
    if (!this.mesh.visible) return;
    const curve = new THREE.CatmullRomCurve3(points);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= this.n; i++) {
      const u = tail + (head - tail) * (i / this.n);
      const p = curve.getPoint(clamp(u));
      const k = Math.sin(Math.PI * clamp(u));
      p.x += Math.sin(u * 17 - t * 9 + seed) * wobble * k;
      p.y += Math.cos(u * 13 - t * 7.3 + seed * 2) * wobble * k;
      p.z += Math.sin(u * 11 - t * 6 + seed * 3) * wobble * 0.6 * k;
      pts.push(p);
    }
    for (const [mesh, wk] of [[this.edge, 1.75], [this.mesh, 1]] as const) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i <= this.n; i++) {
        const p = pts[i], q = pts[Math.min(this.n, i + 1)], o = pts[Math.max(0, i - 1)];
        const dir = q.clone().sub(o).normalize();
        const view = p.clone().sub(camera.position).normalize();
        const side = dir.cross(view).normalize();
        const f = i / this.n;
        const w = width * wk * Math.pow(Math.sin(Math.PI * clamp(f * 0.9 + 0.05)), 0.7) * (0.75 + 0.25 * Math.sin(f * 21 - t * 11 + seed));
        pos.setXYZ(i * 2, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
        pos.setXYZ(i * 2 + 1, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      }
      pos.needsUpdate = true;
    }
  }
}

const AURA_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const AURA_FRAG = /* glsl */ `
uniform float uTime, uPower;
uniform vec3 uCore, uEdge, uLine;
varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
void main() {
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
  float flow = n(vec2(p.x * 4.0, p.y * 3.4 - uTime * 2.6)) * 0.62 + n(vec2(p.x * 9.0 + 3.0, p.y * 7.0 - uTime * 4.2)) * 0.38;
  float d = length(vec2(p.x / (0.72 - 0.22 * smoothstep(0.35, 1.0, p.y)), (p.y - 0.34) / (p.y > 0.34 ? 0.62 : 0.4)));
  float v = d - (flow - 0.5) * (0.75 + 0.9 * smoothstep(0.2, 0.9, p.y));
  if (v > 1.0 || uPower <= 0.01) discard;
  vec3 col = uCore;
  col = mix(col, uEdge, smoothstep(0.38, 0.82, v));
  col = mix(col, uLine, step(0.86, v));
  float a = (0.55 + 0.45 * smoothstep(0.3, 0.8, v)) * smoothstep(0.0, 0.08, vUv.y) * uPower;
  gl_FragColor = vec4(col, a);
}`;

/** Flames standing behind a figure, outlined like drawn animation. */
export class Aura {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  constructor(parent: THREE.Object3D, core = "#10020a", edge = "#d2331a", line = "#050205") {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: AURA_VERT, fragmentShader: AURA_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge).multiplyScalar(1.6) }, uLine: { value: new THREE.Color(line) } },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.geometry.translate(0, 0.5, 0);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  hide() { this.mesh.visible = false; }
  colors(core: string, edge: string) {
    (this.mat.uniforms.uCore.value as THREE.Color).set(core);
    (this.mat.uniforms.uEdge.value as THREE.Color).set(edge).multiplyScalar(1.6);
  }
  /** Stand it behind a figure at base, turned to the camera. */
  show(t: number, base: THREE.Vector3, camera: THREE.Camera, width: number, height: number, power = 1, back = 0.9) {
    this.mesh.visible = power > 0.01;
    const away = base.clone().sub(camera.position).setY(0).normalize();
    this.mesh.position.copy(base).addScaledVector(away, back);
    this.mesh.position.y -= height * 0.08;
    this.mesh.rotation.set(0, Math.atan2(-away.x, -away.z), 0);
    this.mesh.scale.set(width, height, 1);
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uPower.value = power;
  }
}

/** Specks in the air: dust in sunlight, fireflies, embers. */
export class Motes {
  points: THREE.Points;
  private base: number[] = [];
  private mat: THREE.PointsMaterial;
  constructor(parent: THREE.Object3D, private count: number, private area: [number, number, number], color: string, size: number, additive = true, seed = 3) {
    const r = rng(seed);
    for (let i = 0; i < count; i++) this.base.push(r() - 0.5, r(), r() - 0.5, r());
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.mat = new THREE.PointsMaterial({ color, size, map: soft(), transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    parent.add(this.points);
  }
  hide() { this.points.visible = false; }
  show(t: number, cx: number, cy: number, cz: number, rise = 0.25, sway = 0.6, color?: string, opacity = 1, boost = 1) {
    this.points.visible = true;
    if (color) this.mat.color.set(color).multiplyScalar(boost);
    this.mat.opacity = opacity;
    const p = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const [w, h, d] = this.area;
    for (let i = 0; i < this.count; i++) {
      const bx = this.base[i * 4], by = this.base[i * 4 + 1], bz = this.base[i * 4 + 2], ph = this.base[i * 4 + 3] * 6.283;
      const y = (((by * h + t * rise * (0.5 + this.base[i * 4 + 3])) % h) + h) % h;
      p.setXYZ(i, cx + bx * w + Math.sin(t * 0.9 + ph) * sway, cy + y, cz + bz * d + Math.cos(t * 0.7 + ph * 2) * sway);
    }
    p.needsUpdate = true;
  }
}

/** Autumn leaves tumbling down. */
export class Leaves {
  root = new THREE.Group();
  private items: { m: THREE.Mesh; x: number; y: number; z: number; ph: number; sp: number }[] = [];
  constructor(parent: THREE.Object3D, count: number, private area: [number, number, number], seed = 9) {
    const r = rng(seed);
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.22); shape.quadraticCurveTo(0.2, -0.02, 0, 0.24); shape.quadraticCurveTo(-0.2, -0.02, 0, -0.22);
    const geo = new THREE.ShapeGeometry(shape);
    const colors = ["#e0702a", "#c43c22", "#e8a333", "#9c4a1e"];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, toy(colors[i % 4], { side: THREE.DoubleSide }));
      this.root.add(m);
      this.items.push({ m, x: r() - 0.5, y: r(), z: r() - 0.5, ph: r() * 6.283, sp: 0.7 + r() * 0.8 });
    }
    parent.add(this.root);
  }
  show(t: number, cx: number, cz: number, wind = 0.4) {
    this.root.visible = true;
    const [w, h, d] = this.area;
    for (const it of this.items) {
      const y = h - (((it.y * h + t * it.sp) % h) + h) % h;
      const x = ((((it.x * w + t * wind * it.sp + w / 2) % w) + w) % w) - w / 2;
      it.m.position.set(cx + x + Math.sin(t * 1.7 + it.ph) * 0.5, y, cz + it.z * d + Math.cos(t * 1.3 + it.ph) * 0.4);
      it.m.rotation.set(t * 2.1 * it.sp + it.ph, t * 1.4 + it.ph, Math.sin(t * 2 + it.ph));
    }
  }
}

/** Wood, fruit and splinters thrown from an impact. */
export class Debris {
  root = new THREE.Group();
  private bits: { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; s: number }[] = [];
  constructor(parent: THREE.Object3D, count: number, seed = 4) {
    const r = rng(seed);
    const woods = ["#8a5a32", "#a8713f", "#6c4324"], fruit = ["#d9332b", "#f0902a", "#9dbb3a"];
    for (let i = 0; i < count; i++) {
      const isFruit = i % 4 === 0;
      const s = 0.2 + r() * 0.3;
      const m = isFruit
        ? new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), toy(fruit[i % 3]))
        : block(null, 0.12 + r() * 0.2, 0.1 + r() * 0.12, 0.5 + r() * 1.1, toy(woods[i % 3]), 0, 0, 0, 0.03);
      m.castShadow = true;
      this.root.add(m);
      this.bits.push({ m, v: new THREE.Vector3((r() - 0.5) * 14, 3 + r() * 11, (r() - 0.5) * 11), w: new THREE.Vector3(r() * 9 - 4.5, r() * 9 - 4.5, r() * 9 - 4.5), s });
    }
    parent.add(this.root);
  }
  hide() { this.root.visible = false; }
  show(age: number, origin: THREE.Vector3, dir: THREE.Vector3) {
    this.root.visible = age >= 0;
    if (age < 0) return;
    for (const b of this.bits) {
      const v = b.v.clone().addScaledVector(dir, 6);
      let t = age;
      const g = -26;
      // flight until it first meets the ground, then it slides to rest
      const land = (v.y + Math.sqrt(v.y * v.y - 2 * g * Math.max(0.05, origin.y - 0.1))) / -g;
      const fly = Math.min(t, land);
      const p = origin.clone().addScaledVector(v, fly);
      p.y = origin.y + v.y * fly + 0.5 * g * fly * fly;
      if (t > land) { const k = 1 - Math.exp(-(t - land) * 4); p.x += v.x * 0.12 * k; p.z += v.z * 0.12 * k; p.y = 0.1; t = land + (t - land) * 0.05; }
      b.m.position.copy(p);
      b.m.rotation.set(b.w.x * t, b.w.y * t, t > land - 0.001 ? 0 : b.w.z * t);
    }
  }
}

export class Splash {
  root = new THREE.Group();
  private drops: { m: THREE.Mesh; v: THREE.Vector3; size: number }[] = [];
  private rings: THREE.Mesh[] = [];
  constructor(parent: THREE.Object3D, seed = 6) {
    const r = rng(seed);
    const mat = new THREE.MeshBasicMaterial({ color: "#cfeaff", transparent: true, opacity: 0.85 });
    const geo = new THREE.SphereGeometry(0.09, 8, 6);
    for (let i = 0; i < 150; i++) {
      const m = new THREE.Mesh(geo, mat);
      this.root.add(m);
      const a = r() * Math.PI * 2, s = 1.5 + r() * 5;
      this.drops.push({ m, v: new THREE.Vector3(Math.cos(a) * s, 5 + r() * 11, Math.sin(a) * s), size: 0.35 + r() * r() * 1.5 });
    }
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 48), new THREE.MeshBasicMaterial({ color: "#d8f2ff", transparent: true, opacity: 0.7, depthWrite: false }));
      ring.rotation.x = Math.PI / 2;
      this.rings.push(ring);
      this.root.add(ring);
    }
    parent.add(this.root);
  }
  hide() { this.root.visible = false; }
  show(age: number, at: THREE.Vector3) {
    this.root.visible = age >= 0 && age < 2.5;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    for (const d of this.drops) {
      const y = d.v.y * age - 13 * age * age;
      d.m.position.set(d.v.x * age, y, d.v.z * age);
      d.m.visible = y > -0.3;
      // each drop is a streak along its own path, so the burst reads as water and not as beads
      const vel = new THREE.Vector3(d.v.x, d.v.y - 26 * age, d.v.z);
      const speed = vel.length();
      d.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.divideScalar(speed || 1));
      d.m.scale.set(d.size, d.size * (1 + speed * 0.2), d.size);
    }
    this.rings.forEach((ring, i) => {
      const a = age - i * 0.18;
      ring.visible = a > 0;
      ring.scale.setScalar(0.3 + a * 5.5);
      (ring.material as THREE.MeshBasicMaterial).opacity = clamp(0.75 - a * 0.8);
    });
  }
}

/** A flash and ring at the point of a blow. */
export class Impact {
  root = new THREE.Group();
  private core: THREE.Sprite;
  private ring: THREE.Mesh;
  private sparks: THREE.Mesh[] = [];
  constructor(parent: THREE.Object3D, color = "#fff2d0") {
    this.core = halo(this.root, color, 5, 1);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.root.add(this.ring);
    const r = rng(15);
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 1.4), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.userData.a = r() * Math.PI * 2;
      s.userData.s = 7 + r() * 12;
      this.sparks.push(s);
      this.root.add(s);
    }
    parent.add(this.root);
  }
  hide() { this.root.visible = false; }
  show(age: number, at: THREE.Vector3, camera: THREE.Camera, size = 1) {
    this.root.visible = age >= 0 && age < 0.4;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.root.quaternion.copy(camera.quaternion);
    this.root.scale.setScalar(size);
    const k = age / 0.4;
    (this.core.material as THREE.SpriteMaterial).opacity = clamp(1 - k * 1.8);
    this.core.scale.setScalar(3 + k * 5);
    this.ring.scale.setScalar(0.4 + k * 4.5);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = clamp(1 - k) * 0.9;
    for (const s of this.sparks) {
      const a = s.userData.a, d = 0.6 + s.userData.s * age;
      s.position.set(Math.cos(a) * d, Math.sin(a) * d, 0);
      s.rotation.z = a - Math.PI / 2;
      s.scale.set(1, clamp(1 - k), 1);
      (s.material as THREE.MeshBasicMaterial).opacity = clamp(1 - k);
    }
  }
}

/** A soft cone of light from the lantern to what it touches. */
export class Beam {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  constructor(parent: THREE.Object3D, color = "#5dffb4") {
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 0.5 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vView; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vView = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uPower, uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
        void main(){ float edge = abs(dot(normalize(vN), normalize(vView))); float fall = pow(vUv.y, 1.3);
        float band = 0.8 + 0.2 * sin(vUv.x * 40.0 + uTime * 3.0) * sin(vUv.x * 17.0 - uTime * 2.0);
        gl_FragColor = vec4(uColor, pow(edge, 1.6) * fall * band * uPower); }`,
    });
    const g = new THREE.CylinderGeometry(0.18, 1, 1, 36, 1, true);
    g.translate(0, -0.5, 0);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
  }
  hide() { this.mesh.visible = false; }
  show(t: number, from: THREE.Vector3, to: THREE.Vector3, radius: number, power = 0.5) {
    this.mesh.visible = power > 0.01;
    const dir = to.clone().sub(from), len = dir.length();
    this.mesh.position.copy(from);
    this.mesh.scale.set(radius, len, radius);
    this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    this.mat.uniforms.uPower.value = power;
    this.mat.uniforms.uTime.value = t;
  }
}

export function sparkleGroup(parent: THREE.Object3D) { return group(parent); }
