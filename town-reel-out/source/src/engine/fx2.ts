// Snow, fireworks, shockwaves and dust. Everything is a pure function of the time it is given.
import * as THREE from "three";
import { group, rng, clamp, V3 } from "./kit";
import { bright } from "./town";

export class Snow {
  root = new THREE.Group();
  private m: THREE.InstancedMesh;
  private s: number[][] = [];
  constructor(n: number, private box: V3 = [22, 16, 22]) {
    const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, depthWrite: false });
    this.m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.042, 0), mat, n);
    this.m.frustumCulled = false;
    const r = rng(n + 5);
    for (let i = 0; i < n; i++) this.s.push([r(), r(), r(), r()]);
    this.root.add(this.m);
  }
  /** eye: flakes close to the camera shrink away so they never read as blobs on the lens */
  update(t: number, center: V3 = [0, 0, 0], amount = 1, eye?: THREE.Vector3) {
    const d = new THREE.Object3D(), [w, h, l] = this.box;
    this.m.count = Math.floor(this.s.length * clamp(amount));
    for (let i = 0; i < this.m.count; i++) {
      const [a, b, c, k] = this.s[i];
      const y = h - ((b * h + t * (1.1 + k * 0.9)) % h);
      d.position.set(center[0] + (a - 0.5) * w + Math.sin(t * (0.6 + k) + a * 30) * 0.45, center[1] + y, center[2] + (c - 0.5) * l + Math.cos(t * 0.7 + b * 20) * 0.3);
      d.scale.setScalar((0.55 + k * 0.9) * (eye ? clamp((d.position.distanceTo(eye) - 3.5) / 4) : 1));
      d.updateMatrix();
      this.m.setMatrixAt(i, d.matrix);
    }
    this.m.instanceMatrix.needsUpdate = true;
  }
}

export type Burst = { at: number; p: V3; color: string; r?: number; n?: number };

/** A pool of firework bursts; show() draws whichever are alive at time t. */
export class Fireworks {
  root = new THREE.Group();
  private pool: { m: THREE.InstancedMesh; mat: THREE.MeshBasicMaterial; dirs: THREE.Vector3[]; trail: THREE.Mesh }[] = [];
  constructor(n = 14, parts = 110) {
    const geo = new THREE.IcosahedronGeometry(0.16, 0);
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, fog: false });
      const m = new THREE.InstancedMesh(geo, mat, parts * 3);
      m.frustumCulled = false;
      const r = rng(400 + i);
      const dirs: THREE.Vector3[] = [];
      for (let k = 0; k < parts; k++) {
        const y = 1 - (2 * (k + 0.5)) / parts, q = Math.sqrt(1 - y * y), a = k * 2.39996 + r() * 0.3;
        dirs.push(new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q).multiplyScalar(0.72 + r() * 0.36));
      }
      const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 1, 6), mat);
      this.root.add(m, trail);
      this.pool.push({ m, mat, dirs, trail });
    }
  }
  show(t: number, bursts: Burst[]) {
    const d = new THREE.Object3D();
    this.pool.forEach((f) => { f.m.visible = false; f.trail.visible = false; });
    let used = 0;
    for (const b of bursts) {
      const age = t - b.at;
      if (age < -0.45 || age > 1.7 || used >= this.pool.length) continue;
      const f = this.pool[used++];
      f.mat.color.set(b.color).multiplyScalar(3.0);
      if (age < 0) {
        const k = 1 + age / 0.45;
        f.trail.visible = true;
        f.trail.position.set(b.p[0], b.p[1] - (1 - k * (2 - k)) * 12, b.p[2]);
        f.trail.scale.set(1, 1.6, 1);
        f.mat.opacity = 1;
        continue;
      }
      const R = (b.r ?? 7) * (1 - Math.exp(-age * 4.2));
      const fade = clamp(1 - (age - 0.5) / 1.1);
      f.m.visible = true;
      f.mat.opacity = fade;
      f.m.count = f.dirs.length * 3;
      f.dirs.forEach((v, k) => {
        for (let tail = 0; tail < 3; tail++) {
          const q = R * (1 - tail * 0.09);
          d.position.set(b.p[0] + v.x * q, b.p[1] + v.y * q - age * age * 1.5, b.p[2] + v.z * q);
          const flicker = age > 0.8 ? 0.6 + 0.4 * Math.sin(k * 7 + t * 40) : 1;
          d.scale.setScalar(Math.max(0.01, (1 - tail * 0.3) * fade * flicker * (1.5 - age * 0.45)));
          d.updateMatrix();
          f.m.setMatrixAt(k * 3 + tail, d.matrix);
        }
      });
      f.m.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Expanding rings from a big hit. */
export class Shockwave {
  root = new THREE.Group();
  private rings: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  constructor(n = 3) {
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: "#ffe9a8", transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 96), mat);
      this.root.add(m);
      this.rings.push({ m, mat });
    }
  }
  /** flat: ring lies on the ground; otherwise it faces +z */
  show(age: number, p: V3, speed = 22, flat = false) {
    this.rings.forEach(({ m, mat }, i) => {
      const a = age - i * 0.14;
      m.visible = a > 0 && a < 1.4;
      if (!m.visible) return;
      m.position.set(...p);
      m.rotation.x = flat ? -Math.PI / 2 : 0;
      m.scale.setScalar(0.4 + a * speed);
      mat.color.set("#ffe9a8").multiplyScalar(1.9);
      mat.opacity = 0.6 * (1 - a / 1.4) * (i ? 0.6 : 1);
    });
  }
  hide() { this.rings.forEach(({ m }) => (m.visible = false)); }
}

/** A puff of powder (snow, soil, soot). */
export class Puff {
  root = new THREE.Group();
  private bits: { m: THREE.Mesh; v: number[] }[] = [];
  private mat: THREE.MeshLambertMaterial;
  constructor(color: string, n = 46) {
    const g = new THREE.IcosahedronGeometry(0.12, 1), mat = (this.mat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.28, transparent: true, depthWrite: false }));
    const r = rng(n * 3 + 1);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(g, mat);
      this.bits.push({ m, v: [r() * Math.PI * 2, 0.3 + r() * 0.7, r(), r()] });
      this.root.add(m);
    }
  }
  show(age: number, p: V3, spread = 3, rise = 3) {
    this.root.visible = age >= 0 && age < 1.2;
    if (!this.root.visible) return;
    this.mat.opacity = 0.92 * (1 - clamp((age - 0.35) / 0.85));
    for (const { m, v } of this.bits) {
      const [a, s, h, k] = v, d = spread * s * (1 - Math.exp(-age * 3.5));
      m.position.set(p[0] + Math.cos(a) * d, p[1] + h * rise * age * 2.2 - age * age * 4.5 * (0.4 + k), p[2] + Math.sin(a) * d * 0.7);
      m.position.y = Math.max(0.1, m.position.y);
      m.scale.setScalar(Math.max(0.01, (1 - age / 1.2) * (0.6 + k)));
      m.rotation.set(age * 6 * k, age * 4, 0);
    }
  }
}

/** Little golden burst marking a grip or a tiny voice. */
export class Twinkle {
  root = group(null);
  private s: THREE.Mesh[] = [];
  constructor(n = 8, color = "#ffe27a") {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), bright(color, 3));
      this.s.push(m); this.root.add(m);
    }
  }
  show(age: number, p: V3, r = 1.2) {
    this.root.visible = age >= 0 && age < 0.9;
    this.s.forEach((m, i) => {
      const a = (i / this.s.length) * Math.PI * 2 + 0.4;
      const d = r * (0.3 + 0.9 * (1 - Math.exp(-age * 6)));
      m.position.set(p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d, p[2]);
      m.scale.set(0.6 * (1 - age / 0.9), 1.6 * (1 - age / 0.9), 0.6 * (1 - age / 0.9));
      m.rotation.z = a - Math.PI / 2;
    });
  }
}
