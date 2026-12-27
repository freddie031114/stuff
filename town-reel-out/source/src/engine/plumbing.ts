// The cutaway house for the toilet video: soil, pit, sewer, pipes drawn in section, toilets, smells.
// Everything is a pure function of what it is told each frame.
import * as THREE from "three";
import { group, rng, clamp, lerp, smooth, V3, canvas, canvasTex, ball, cyl, cone } from "./kit";
import { toy, matte, cloth, block, paint } from "./look";
import { bright } from "./town";
import { faceTex, Mood } from "./face2";

/** The cut face of the ground. Pipes sit just in front of it. */
export const SOIL_Z = 1.6;
export const PIPE_Z = 1.95;

type P2 = [number, number];

const glowMat = (color: string, k = 0.35) => toy(color, { rim: false, emissive: color, ei: k });
export const WATER = () => glowMat("#2fb0ff", 0.45);

// ------------------------------------------------------------------ pipes in section

/** A pipe sliced down its length: two thick walls, the dark back half, and whatever is inside. */
export class CutPipe {
  root = new THREE.Group();
  private back: THREE.Mesh;
  private walls: THREE.Mesh[] = [];
  private caps: THREE.Mesh[] = [];
  private seal: THREE.Mesh;
  private shine: THREE.Mesh[] = [];
  private slugs: THREE.Mesh[] = [];
  private key = "";
  private sealKey = "";
  /** evenly spaced points down the middle, and the unit normals beside them */
  p: THREE.Vector3[] = [];
  private nr: THREE.Vector3[] = [];

  constructor(public r = 0.62, private z = PIPE_Z, private n = 150, wall = "#f4ead8", back = "#2b3356", private thick = 0.22) {
    const wallMat = toy(wall);
    this.back = new THREE.Mesh(new THREE.BufferGeometry(), matte(back, { side: THREE.DoubleSide }));
    this.back.receiveShadow = true;
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), wallMat);
      m.castShadow = true; m.receiveShadow = true;
      this.walls.push(m);
    }
    for (let i = 0; i < 4; i++) this.caps.push(ball(this.root, thick / 2, wallMat, 0, 0, 0, 12));
    this.seal = new THREE.Mesh(new THREE.BufferGeometry(), WATER());
    for (let i = 0; i < 4; i++) {
      const s = block(this.root, 1, 0.08, 0.06, glowMat("#d4f3ff", 0.8), 0, 0, 0, 0.02, false);
      s.visible = false;
      this.shine.push(s);
    }
    for (let i = 0; i < 3; i++) {
      const wet = WATER();
      wet.side = THREE.DoubleSide; // tight bends fold the inner edge over
      const m = new THREE.Mesh(new THREE.BufferGeometry(), wet);
      m.visible = false;
      this.slugs.push(m);
    }
    this.root.add(this.back, ...this.walls, this.seal, ...this.slugs);
  }

  /** Lay the pipe through these control points. grow draws only the first part of it. */
  set(control: P2[], grow = 1) {
    const key = grow.toFixed(3) + control.map((c) => c[0].toFixed(3) + "," + c[1].toFixed(3)).join(";");
    if (key === this.key) return this;
    this.key = key;
    this.sealKey = "";
    const curve = new THREE.CatmullRomCurve3(control.map(([x, y]) => new THREE.Vector3(x, y, this.z)), false, "centripetal");
    let pts = curve.getSpacedPoints(this.n);
    pts = pts.slice(0, Math.max(3, Math.round(clamp(grow) * this.n) + 1));
    this.p = pts;
    this.nr = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const t = b.clone().sub(a).normalize();
      return new THREE.Vector3(-t.y, t.x, 0);
    });
    // back half of the tube
    const SEG = 10, pos: number[] = [], nor: number[] = [], idx: number[] = [];
    pts.forEach((c, i) => {
      for (let j = 0; j <= SEG; j++) {
        const a = Math.PI + (Math.PI * j) / SEG, cs = Math.cos(a), sn = Math.sin(a), n = this.nr[i];
        pos.push(c.x + n.x * cs * this.r, c.y + n.y * cs * this.r, c.z + sn * this.r);
        nor.push(-n.x * cs, -n.y * cs, -sn);
      }
    });
    for (let i = 0; i + 1 < pts.length; i++)
      for (let j = 0; j < SEG; j++) {
        const a = i * (SEG + 1) + j, b = a + SEG + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.back.geometry.dispose();
    this.back.geometry = g;
    // the two cut walls
    [1, -1].forEach((side, k) => {
      const off = pts.map((c, i) => c.clone().addScaledVector(this.nr[i], side * (this.r + this.thick * 0.35)));
      const w = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(off), off.length - 1, this.thick / 2, 10);
      this.walls[k].geometry.dispose();
      this.walls[k].geometry = w;
      this.caps[k * 2].position.copy(off[0]);
      this.caps[k * 2 + 1].position.copy(off[off.length - 1]);
    });
    return this;
  }

  private index(s: number) { return Math.round(clamp(s) * (this.p.length - 1)); }

  /** A point inside the pipe: s runs 0 to 1 along it, side -1 to 1 across it. */
  at(s: number, side = 0, forward = 0): THREE.Vector3 {
    const f = clamp(s) * (this.p.length - 1), i = Math.min(this.p.length - 2, Math.floor(f)), k = f - i;
    const c = this.p[i].clone().lerp(this.p[i + 1], k);
    c.addScaledVector(this.nr[i].clone().lerp(this.nr[i + 1], k), side * this.r);
    c.z += forward;
    return c;
  }

  /** The bottom of the first dip and the top of the rise after it, as sample numbers. */
  private bends() {
    const half = Math.floor(this.p.length * 0.6);
    let low = 0;
    for (let i = 1; i < half; i++) if (this.p[i].y < this.p[low].y) low = i;
    let top = low;
    for (let i = low; i < this.p.length - 4; i++) if (this.p[i].y > this.p[top].y) top = i;
    return { low, top };
  }

  /** Where (0 to 1) the water standing in the dip begins on its far side, coming from the sewer. */
  waterFace(level: number) {
    const { low, top } = this.bends();
    let i = top;
    while (i > low && this.p[i].y > level) i--;
    return i / (this.p.length - 1);
  }

  /** Standing water in the dip up to height `level`; null empties it. */
  water(level: number | null) {
    const key = level === null ? "none" : level.toFixed(3);
    if (key === this.sealKey) return this;
    this.sealKey = key;
    this.shine.forEach((s) => (s.visible = false));
    this.seal.visible = level !== null;
    if (level === null) return this;
    const { top } = this.bends();
    const left: P2[] = [], right: P2[] = [];
    for (let i = 0; i <= top; i++) {
      const c = this.p[i], n = this.nr[i];
      left.push([c.x + n.x * this.r, c.y + n.y * this.r]);
      right.push([c.x - n.x * this.r, c.y - n.y * this.r]);
    }
    const poly = [...left, ...right.reverse()], out: P2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ina = a[1] <= level, inb = b[1] <= level;
      if (ina) out.push(a);
      if (ina !== inb) out.push([a[0] + ((b[0] - a[0]) * (level - a[1])) / (b[1] - a[1]), level]);
    }
    if (out.length < 3) { this.seal.visible = false; return this; }
    const shape = new THREE.Shape(out.map(([x, y]) => new THREE.Vector2(x, y)));
    this.seal.geometry.dispose();
    this.seal.geometry = new THREE.ShapeGeometry(shape);
    this.seal.position.z = this.z - this.r * 0.25;
    let used = 0;
    for (let i = 0; i < out.length && used < this.shine.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      if (Math.abs(a[1] - level) < 1e-6 && Math.abs(b[1] - level) < 1e-6 && Math.abs(a[0] - b[0]) > 0.1) {
        const s = this.shine[used++];
        s.visible = true;
        s.position.set((a[0] + b[0]) / 2, level - 0.02, this.z - this.r * 0.2);
        s.scale.set(Math.abs(a[0] - b[0]) * 0.92, 1, 1);
      }
    }
    return this;
  }

  /** A moving body of water between s0 and s1 (k picks one of three). */
  slug(s0: number, s1: number, k = 0, fill = 0.96) {
    const m = this.slugs[k];
    const last = this.p.length - 1, a = clamp(s0) * last, b = clamp(s1) * last;
    m.visible = s1 > s0 && b - a >= 1;
    if (!m.visible) return this;
    const step = this.p[1].distanceTo(this.p[0]), R = this.r * fill, n = Math.max(12, Math.ceil((b - a) * 4));
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= n; j++) {
      // half-round ends: samples are bunched toward them
      const u = a + ((b - a) * (1 - Math.cos((Math.PI * j) / n))) / 2, i = Math.min(last - 1, Math.floor(u)), f = u - i;
      const c = this.p[i].clone().lerp(this.p[i + 1], f), nr = this.nr[i].clone().lerp(this.nr[i + 1], f).normalize();
      const d = Math.min(R, Math.min(u - a, b - u) * step);
      const w = Math.sqrt(Math.max(0, R * R - (R - d) * (R - d))) * (1 + 0.03 * Math.sin(u * 0.9));
      pos.push(c.x + nr.x * w, c.y + nr.y * w, this.z - this.r * 0.3, c.x - nr.x * w, c.y - nr.y * w, this.z - this.r * 0.3);
    }
    for (let j = 0; j < n; j++) { const v = j * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: pos.length }, (_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setIndex(idx);
    m.geometry.dispose();
    m.geometry = g;
    return this;
  }

  /** Back to empty; call every frame before posing. */
  clear() {
    this.root.visible = false;
    this.slugs.forEach((m) => (m.visible = false));
    this.water(null);
  }
}

// ------------------------------------------------------------------ smells

const cloudTexs: THREE.CanvasTexture[] = [];
function cloudTex(v: number) {
  if (!cloudTexs[v]) {
    cloudTexs[v] = canvasTex(256, 256, (g) => {
      const r = rng(70 + v);
      const blobs: [number, number, number][] = [[128, 138, 66]];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + r() * 0.5;
        blobs.push([128 + Math.cos(a) * 58, 134 + Math.sin(a) * 44, 34 + r() * 16]);
      }
      const dots = (fill: string, grow: number) => {
        g.fillStyle = fill;
        for (const [x, y, rad] of blobs) { g.beginPath(); g.arc(x, y, rad + grow, 0, 7); g.fill(); }
      };
      dots("#456212", 9);
      dots("#9fca2c", 0);
      g.fillStyle = "#c6e85a";
      g.beginPath(); g.arc(100, 108, 24, 0, 7); g.fill();
      g.beginPath(); g.arc(142, 94, 14, 0, 7); g.fill();
      g.strokeStyle = "#5d7f17"; g.lineWidth = 9; g.lineCap = "round";
      for (const [x, y] of [[96, 148], [132, 160], [164, 138]]) {
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 14, y - 14, x + 14, y - 26, x, y - 40); g.stroke();
      }
    });
  }
  return cloudTexs[v];
}

/** Cartoon puffs of stink. */
export class Stink {
  root = new THREE.Group();
  private s: THREE.Sprite[] = [];
  constructor(private n = 12, private seed = 1) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex((i + seed) % 3), transparent: true, depthWrite: false, fog: false }));
      sp.renderOrder = 5;
      this.root.add(sp);
      this.s.push(sp);
    }
  }
  hide() { this.root.visible = false; }
  private put(i: number, x: number, y: number, z: number, size: number, alpha: number, spin: number) {
    const sp = this.s[i];
    sp.visible = alpha > 0.01 && size > 0.01;
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    const m = sp.material as THREE.SpriteMaterial;
    m.opacity = alpha;
    m.rotation = spin;
  }
  /** Puffs welling up from p. k is how strong (0 to 1). */
  rise(t: number, p: V3, k: number, o: { height?: number; size?: number; rate?: number; wide?: number; drift?: number } = {}) {
    this.root.visible = k > 0.01;
    const { height = 3.5, size = 1.5, rate = 0.55, wide = 0.6, drift = 0 } = o;
    for (let i = 0; i < this.n; i++) {
      const ph = (t * rate + i / this.n + this.seed * 0.137) % 1;
      const sway = Math.sin(ph * 6 + i * 2.1 + t * 1.3) * wide * ph;
      this.put(i, p[0] + sway + drift * ph * ph, p[1] + ph * height, p[2] + (i % 3) * 0.12, size * (0.35 + 0.8 * ph) * (0.5 + 0.5 * k),
        clamp(ph * 7) * (1 - smooth((ph - 0.62) / 0.38)) * clamp(k * 1.4), Math.sin(i * 7 + t) * 0.3);
    }
  }
  /** One explosion of stink, `age` seconds old. toward pulls it at the camera. */
  burst(age: number, p: V3, o: { spread?: number; size?: number; up?: number; toward?: number; life?: number } = {}) {
    const { spread = 3, size = 2, up = 1.5, toward = 0, life = 1.4 } = o;
    this.root.visible = age >= 0 && age < life;
    if (!this.root.visible) return;
    const r = rng(this.seed * 31);
    const go = 1 - Math.exp(-age * 4);
    for (let i = 0; i < this.n; i++) {
      const a = (i / this.n) * Math.PI * 2 + r(), d = spread * (0.35 + r() * 0.65) * go;
      this.put(i, p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d * 0.7 + up * age, p[2] + toward * go * (0.4 + r() * 0.6),
        size * (0.5 + r() * 0.8) * (0.4 + 0.6 * go), 1 - smooth((age - life * 0.55) / (life * 0.45)), (r() - 0.5) * 1.2);
    }
  }
}

export class Flies {
  root = new THREE.Group();
  private f: THREE.Group[] = [];
  constructor(n = 6) {
    const wing = new THREE.MeshBasicMaterial({ color: "#e8f4ff", transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 0; i < n; i++) {
      const g = group(this.root);
      ball(g, 0.11, toy("#1c1c24"), 0, 0, 0, 10, false);
      ball(g, 0.07, toy("#1c1c24"), 0.11, 0.02, 0, 8, false);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), wing);
        w.position.set(-0.02, 0.1, s * 0.07);
        w.userData.s = s;
        g.add(w);
      }
      this.f.push(g);
    }
  }
  show(t: number, c: V3, rx = 1.6, ry = 0.9, k = 1) {
    this.root.visible = k > 0;
    this.f.forEach((g, i) => {
      g.visible = i < Math.ceil(this.f.length * k);
      const a = t * (2.6 + (i % 3) * 0.7) + i * 2.4, b = t * (4.1 + (i % 2)) + i;
      g.position.set(c[0] + Math.sin(a) * rx + Math.sin(b * 1.7) * 0.25, c[1] + Math.sin(b) * ry * 0.6 + Math.cos(a * 0.7) * 0.3, c[2] + Math.cos(a) * 0.5);
      g.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI;
      g.children.forEach((w) => { if (w.userData.s) w.rotation.x = w.userData.s * (0.6 + Math.sin(t * 90 + i) * 0.7); });
    });
  }
}

/** A little blob of pure stink with a face. */
export class Stinker {
  root = new THREE.Group();
  body = new THREE.Group();
  ring = new THREE.Group();
  private face: THREE.MeshBasicMaterial;
  constructor(size = 1) {
    this.body = group(this.root);
    const skin = toy("#9fca2c", { emissive: "#3c5200", ei: 0.45 });
    const main = ball(this.body, 0.55, skin, 0, 0, 0, 24);
    main.scale.set(1.05, 0.95, 0.85);
    for (const [x, y, r] of [[-0.34, 0.36, 0.24], [0.1, 0.52, 0.27], [0.42, 0.24, 0.2], [-0.46, -0.06, 0.18]] as const) ball(this.body, r, skin, x, y, -0.05, 14);
    this.face = new THREE.MeshBasicMaterial({ map: faceTex("neutral"), transparent: true, depthWrite: false });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), this.face);
    f.position.set(0, -0.03, 0.56);
    f.renderOrder = 4;
    this.body.add(f);
    // swim ring: red and white quarters
    for (let i = 0; i < 8; i++) {
      const q = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.17, 12, 10, Math.PI / 4 + 0.02), toy(i % 2 ? "#ffffff" : "#ff4d43"));
      q.rotation.set(-Math.PI / 2, 0, (i * Math.PI) / 4);
      q.position.y = -0.2;
      this.ring.add(q);
    }
    this.body.add(this.ring);
    this.root.scale.setScalar(size);
  }
  show(p: V3 | THREE.Vector3, mood: Mood, o: { ring?: boolean; squash?: number; tilt?: number } = {}) {
    this.root.visible = true;
    if (Array.isArray(p)) this.root.position.set(...p); else this.root.position.copy(p);
    const s = o.squash ?? 0;
    this.body.scale.set(1 + s, 1 - s, 1);
    this.body.rotation.z = o.tilt ?? 0;
    this.ring.visible = !!o.ring;
    this.face.map = faceTex(mood);
  }
}

// ------------------------------------------------------------------ ground

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], size: [number, number], seed: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    const s = lerp(size[0], size[1], r());
    g.beginPath(); g.ellipse(r() * w, r() * h, s, s * (0.55 + r() * 0.4), r() * 3, 0, 7); g.fill();
  }
}

function soilPaint(x0: number, x1: number, y0: number, y1: number, ppu: number, finds: boolean) {
  const w = Math.round((x1 - x0) * ppu), h = Math.round((y1 - y0) * ppu);
  return canvasTex(w, h, (g) => {
    const Y = (y: number) => (y1 - y) * ppu, X = (x: number) => (x - x0) * ppu;
    const bands: [number, string][] = [[y1, "#8a5a34"], [-2.6, "#784a2b"], [-6.6, "#653c24"], [-11, "#54311f"], [-18, "#43271a"]];
    bands.forEach(([top, color], i) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = x0; x <= x1 + 0.5; x += 0.5) g.lineTo(X(x), Y(top + (i ? Math.sin(x * 0.7 + i * 2) * 0.3 + Math.sin(x * 1.9 + i) * 0.12 : 0)));
      g.lineTo(w, h);
      g.fill();
    });
    speckle(g, w, h, Math.round((x1 - x0) * (y1 - y0) * 5), ["rgba(0,0,0,0.16)", "rgba(255,220,180,0.10)"], [ppu * 0.03, ppu * 0.09], 3);
    speckle(g, w, h, Math.round((x1 - x0) * (y1 - y0) * 0.35), ["#a99a86", "#8d7f6d", "#c2b29a", "#6d6257"], [ppu * 0.08, ppu * 0.26], 9);
    if (!finds) return;
    g.lineCap = "round";
    // roots
    const r = rng(12);
    g.strokeStyle = "#b98a5c";
    for (const x of [-6.6, -5.2, 6.9, 8.4]) {
      let px = X(x), py = Y(y1);
      for (let i = 0; i < 6; i++) {
        const nx = px + (r() - 0.5) * ppu * 0.7, ny = py + ppu * 0.42;
        g.lineWidth = ppu * (0.11 - i * 0.015);
        g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        px = nx; py = ny;
      }
    }
    // a bone, a fossil and a worm
    const bone = (x: number, y: number, a: number) => {
      g.save(); g.translate(X(x), Y(y)); g.rotate(a);
      g.fillStyle = "#e9dfc8";
      g.fillRect(-ppu * 0.6, -ppu * 0.12, ppu * 1.2, ppu * 0.24);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.beginPath(); g.arc(sx * ppu * 0.62, sy * ppu * 0.14, ppu * 0.17, 0, 7); g.fill(); }
      g.restore();
    };
    bone(-4.9, -7.4, 0.5); bone(7.6, -5.8, -0.35);
    g.strokeStyle = "#d8c7a4"; g.lineWidth = ppu * 0.09;
    g.beginPath();
    for (let i = 0; i <= 90; i++) { const a = i * 0.19, d = ppu * (0.05 + i * 0.0085); const x = X(-5.6) + Math.cos(a) * d, y = Y(-3.3) + Math.sin(a) * d; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    g.strokeStyle = "#f08f96"; g.lineWidth = ppu * 0.19;
    g.beginPath(); g.moveTo(X(-4.4), Y(-2.1)); g.bezierCurveTo(X(-3.9), Y(-1.5), X(-3.6), Y(-2.7), X(-3.0), Y(-2.1)); g.stroke();
    g.fillStyle = "#24161a"; g.beginPath(); g.arc(X(-3.02), Y(-2.06), ppu * 0.035, 0, 7); g.fill();
  });
}

export function soil(parent: THREE.Object3D) {
  const plane = (x0: number, x1: number, y0: number, y1: number, ppu: number, finds: boolean, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), matte("#ffffff", { map: soilPaint(x0, x1, y0, y1, ppu, finds) }));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    m.receiveShadow = true;
    parent.add(m);
  };
  plane(-36, 36, -44, -0.55, 24, false, SOIL_Z - 0.04);
  plane(-9, 11, -16.6, -0.55, 100, true, SOIL_Z);
  // the grass on top, either side of the house
  for (const s of [-1, 1]) {
    block(parent, 30, 0.55, SOIL_Z + 14, matte("#63b33f"), s * 22.1, -0.3, (SOIL_Z - 14) / 2, 0.12);
    const r = rng(40 + s);
    for (let i = 0; i < 46; i++) {
      const x = s * (7.6 + r() * 17), z = SOIL_Z - 0.3 - r() * 5;
      cone(parent, 0.11 + r() * 0.08, 0.35 + r() * 0.4, toy(r() > 0.5 ? "#7cc950" : "#4f9a33"), x, 0.15, z, 5);
      if (i % 9 === 0) ball(parent, 0.14, toy(["#ffd23f", "#ff7aa8", "#ffffff"][i % 3]), x + 0.3, 0.3, z + 0.2, 8);
    }
    for (const [tx, tz, k] of [[9.6, -7, 1], [19, -5, 1.3], [26, -9, 1.1]] as const) {
      cyl(parent, 0.3 * k, 0.42 * k, 2.6 * k, "#7a5131", s * tx, 1.3 * k, tz);
      for (const [dx, dy, rad] of [[0, 3.6, 1.6], [-0.9, 2.9, 1.1], [0.9, 3.0, 1.2], [0.1, 4.6, 1.0]] as const) ball(parent, rad * k, toy("#4f9a33"), s * tx + dx * k, dy * k, tz, 14);
    }
  }
}

/** The hole under the floor. dig 0 to 1 opens it; level fills it (0 to 1); t moves the surface. */
export class Pit {
  root = new THREE.Group();
  private hole: THREE.Group;
  private muck: THREE.Mesh;
  private bubbles: THREE.Mesh[] = [];
  private chute: THREE.Mesh;
  static W = 4.6;
  static H = 5.8;
  static TOP = -0.56;
  constructor() {
    this.hole = group(this.root, 0, Pit.TOP, SOIL_Z + 0.03);
    const tex = canvasTex(460, 580, (g, w, h) => {
      const r = rng(55);
      const ragged = (inset: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(inset, 0);
        for (let y = 0; y <= h - 90; y += 40) g.lineTo(inset + r() * 22, y);
        g.quadraticCurveTo(inset + 6, h - inset, w * 0.3, h - inset - r() * 16);
        g.quadraticCurveTo(w * 0.5, h - inset + 4, w * 0.7, h - inset - r() * 16);
        g.quadraticCurveTo(w - inset - 6, h - inset, w - inset - r() * 22, h - 90);
        for (let y = h - 130; y >= 0; y -= 40) g.lineTo(w - inset - r() * 22, y);
        g.lineTo(w - inset, 0);
        g.fill();
      };
      ragged(4, "#b07a4a");
      ragged(20, "#2a180f");
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(0,0,0,0.35)"); gr.addColorStop(1, "rgba(90,50,24,0.35)");
      g.fillStyle = gr; g.fillRect(30, 0, w - 60, h - 36);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Pit.W, Pit.H), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    m.position.y = -Pit.H / 2;
    this.hole.add(m);
    this.muck = new THREE.Mesh(new THREE.BufferGeometry(), toy("#77801f", { rim: false, emissive: "#2c3000", ei: 0.5 }));
    this.muck.position.z = SOIL_Z + 0.06;
    this.root.add(this.muck);
    for (let i = 0; i < 7; i++) this.bubbles.push(ball(this.root, 0.2, toy("#99a62b", { emissive: "#3a4200", ei: 0.5 }), 0, 0, SOIL_Z + 0.1, 14, false));
    this.chute = block(this.root, 1.3, 0.62, 0.1, matte("#1d110b"), 0, -0.3, SOIL_Z + 0.04, 0.03, false);
  }
  show(t: number, dig: number, level = 0, chute = true) {
    this.root.visible = dig > 0.001;
    this.hole.scale.set(0.55 + 0.45 * smooth(dig * 2), Math.max(0.001, dig), 1);
    this.chute.visible = chute && dig > 0.95;
    // the muck sits in the hole as it is now, not in the full-depth pit it was
    const h = Pit.H * clamp(dig), depth = Math.max(0, h - 0.45) * clamp(level);
    this.muck.visible = level > 0.001 && dig > 0.12;
    const base = Pit.TOP - h + 0.3, x = (Pit.W / 2 - 0.27) * this.hole.scale.x;
    if (this.muck.visible) {
      const top = base + Math.max(0.12, depth);
      const pts = [new THREE.Vector2(-x, base + 0.45), new THREE.Vector2(-x * 0.8, base), new THREE.Vector2(x * 0.8, base), new THREE.Vector2(x, base + 0.45)];
      for (let i = 0; i <= 24; i++) {
        const u = 1 - i / 24;
        pts.push(new THREE.Vector2(-x + 2 * x * u, Math.max(base + 0.46, top + Math.sin(u * 13 + t * 3.2) * 0.07 + Math.sin(u * 7 - t * 2.1) * 0.05)));
      }
      this.muck.geometry.dispose();
      this.muck.geometry = new THREE.ShapeGeometry(new THREE.Shape(pts));
      this.bubbles.forEach((b, i) => {
        const ph = (t * (0.7 + (i % 3) * 0.2) + i * 0.29) % 1;
        b.visible = depth > 0.5;
        b.position.set(-x + 0.4 + ((i * 1.37) % 1) * (2 * x - 0.8), top - 0.12 + ph * 0.16, SOIL_Z + 0.1);
        b.scale.setScalar(ph < 0.85 ? 0.35 + ph * 0.9 : 0.01);
      });
    } else this.bubbles.forEach((b) => (b.visible = false));
  }
}

export function sewer(parent: THREE.Object3D) {
  const root = group(parent);
  const brick = canvasTex(512, 256, (g) => {
    g.fillStyle = "#3d2a2a"; g.fillRect(0, 0, 512, 256);
    const r = rng(8);
    for (let row = 0; row < 8; row++)
      for (let i = -1; i < 9; i++) {
        g.fillStyle = ["#9a5446", "#8a4a40", "#a86251", "#7d433c"][Math.floor(r() * 4)];
        g.fillRect(i * 64 + (row % 2) * 32 + 3, row * 32 + 3, 58, 26);
      }
  });
  brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
  const strip = (y: number, h: number, z: number) => {
    const t = brick.clone();
    t.needsUpdate = true;
    t.repeat.set(80 / 4, h / 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(80, h), matte("#ffffff", { map: t }));
    m.position.set(0, y, z);
    root.add(m);
  };
  strip(-9.55, 0.7, SOIL_Z + 0.07);
  strip(-13.2, 0.9, SOIL_Z + 0.14);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(80, 3.0), matte("#221c2c"));
  inside.position.set(0, -11.3, SOIL_Z + 0.06);
  root.add(inside);
  const wave = canvasTex(256, 128, (g) => {
    g.fillStyle = "#57713a"; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = "#8fae55"; g.lineWidth = 9; g.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      const x = (i * 83) % 256, y = 18 + ((i * 37) % 96);
      for (const dx of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + dx, y); g.quadraticCurveTo(x + dx + 22, y - 12, x + dx + 44, y); g.stroke(); }
    }
  });
  wave.wrapS = THREE.RepeatWrapping;
  wave.repeat.set(20, 1);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(80, 1.25), matte("#ffffff", { map: wave, emissive: "#1b2408", ei: 0.6 }));
  water.position.set(0, -12.17, SOIL_Z + 0.1);
  root.add(water);
  const lip = block(root, 80, 0.12, 0.1, glowMat("#b9d97a", 0.5), 0, -11.55, SOIL_Z + 0.12, 0.04, false);
  // the resident
  const rat = group(root, 0, -11.45, SOIL_Z + 0.35);
  const fur = toy("#8f8a99");
  const body = ball(rat, 0.48, fur, 0, 0, 0, 18);
  body.scale.set(1.35, 0.85, 0.9);
  const head = ball(rat, 0.32, fur, 0.68, 0.2, 0.04, 16);
  head.scale.set(1.15, 0.95, 0.95);
  for (const s of [-1, 1]) ball(rat, 0.15, toy("#f2a6b4"), 0.6, 0.52, s * 0.18, 12);
  ball(rat, 0.07, toy("#ff8fa0"), 1.04, 0.16, 0.05, 8);
  ball(rat, 0.055, toy("#17141c"), 0.86, 0.3, 0.3, 8);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.55, 0, 0], [-0.95, 0.1, 0.1], [-1.25, 0.45, 0], [-1.6, 0.4, -0.1]].map((q) => new THREE.Vector3(...(q as V3)))), 20, 0.055, 8), toy("#f2a6b4"));
  rat.add(tail);
  return {
    root,
    show(t: number, on = true) {
      root.visible = on;
      wave.offset.x = -t * 0.16;
      lip.position.y = -11.55 + Math.sin(t * 2.4) * 0.03;
      rat.position.set(2.9 + Math.sin(t * 0.55) * 1.5, -11.45 + Math.sin(t * 5) * 0.07, SOIL_Z + 0.35);
      rat.rotation.y = Math.cos(t * 0.55) >= 0 ? 0 : Math.PI;
    },
  };
}

// ------------------------------------------------------------------ the house

export function house(parent: THREE.Object3D) {
  const root = group(parent);
  const wallTex = canvasTex(1300, 1000, (g) => {
    g.fillStyle = "#ffdca8"; g.fillRect(0, 0, 1300, 1000);
    const r = rng(2);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = "rgba(255,255,255,0.32)";
      g.beginPath(); g.arc(r() * 1300, r() * 540, 5 + r() * 4, 0, 7); g.fill();
    }
    // tiles to shoulder height
    for (let y = 560; y < 1000; y += 88)
      for (let x = 0; x < 1300; x += 100) {
        g.fillStyle = "#ffffff"; g.fillRect(x, y, 100, 88);
        g.fillStyle = (x / 100 + (y - 560) / 88) % 2 ? "#7fd3d6" : "#98e0e0";
        g.beginPath(); g.roundRect(x + 4, y + 4, 92, 80, 9); g.fill();
        g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x + 14, y + 12, 34, 10);
      }
    g.fillStyle = "#2f8f9d"; g.fillRect(0, 530, 1300, 34);
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(13, 10), matte("#ffffff", { map: wallTex }));
  wall.position.set(0, 5, -3.2);
  wall.receiveShadow = true;
  root.add(wall);
  const floorTex = canvasTex(1300, 480, (g) => {
    for (let y = 0; y < 480; y += 80)
      for (let x = 0; x < 1300; x += 100) { g.fillStyle = (x / 100 + y / 80) % 2 ? "#f4efe4" : "#d9785a"; g.fillRect(x, y, 100, 80); }
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, SOIL_Z + 3.2), matte("#ffffff", { map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (SOIL_Z - 3.2) / 2);
  floor.receiveShadow = true;
  root.add(floor);
  block(root, 13.6, 0.55, 0.22, toy("#b9835a"), 0, -0.29, SOIL_Z + 0.02, 0.05, false);
  // side walls, seen in section
  const brickTex = canvasTex(64, 1024, (g) => {
    g.fillStyle = "#f1d9bf"; g.fillRect(0, 0, 64, 1024);
    for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? "#c65f46" : "#b4523d"; g.fillRect(6, i * 40 + 4, 52, 34); }
  });
  for (const s of [-1, 1]) {
    block(root, 0.6, 10, SOIL_Z + 3.3, matte("#f7cf94"), s * 6.8, 5, (SOIL_Z - 3.3) / 2, 0.04);
    const cut = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 10), matte("#ffffff", { map: brickTex }));
    cut.position.set(s * 6.8, 5, SOIL_Z + 0.03);
    root.add(cut);
  }
  // roof and attic
  const attic = new THREE.Shape([new THREE.Vector2(-7.1, 10), new THREE.Vector2(7.1, 10), new THREE.Vector2(0, 14.45)]);
  const loft = new THREE.Mesh(new THREE.ShapeGeometry(attic), matte("#8a5a3c"));
  loft.position.z = -3.2;
  root.add(loft);
  block(root, 14.4, 0.42, SOIL_Z + 3.4, toy("#8a5a3c"), 0, 10.16, (SOIL_Z - 3.4) / 2, 0.08);
  const slope = Math.atan2(4.6, 7.5), len = Math.hypot(4.6, 7.5) + 0.7;
  for (const s of [-1, 1]) {
    const beam = block(root, len, 0.55, SOIL_Z + 3.9, toy("#c9483c"), s * 3.85, 12.5, (SOIL_Z - 3.4) / 2 + 0.2, 0.14);
    beam.rotation.z = -s * slope;
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const tile = block(root, 1.0, 0.2, SOIL_Z + 4.0, toy(i % 2 ? "#d65a4a" : "#b53d33"), s * (7.6 - 7.6 * u), 10.55 + 4.66 * u, (SOIL_Z - 3.4) / 2 + 0.22, 0.08);
      tile.rotation.z = -s * slope;
    }
  }
  // window
  const win = group(root, 4.85, 6.7, -3.14);
  const view = paint(256, 256, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, "#63b7f5"); sky.addColorStop(1, "#d6f0ff");
    g.fillStyle = sky; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#ffffff";
    for (const [x, y, r] of [[70, 76, 26], [100, 66, 34], [132, 80, 24]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = "#6ebd4a"; g.beginPath(); g.ellipse(190, 270, 120, 80, 0, 0, 7); g.fill();
  }, { emissive: "#506a80", ei: 0.35 });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.5), view);
  win.add(pane);
  for (const [w, h, x, y] of [[2.7, 0.22, 0, 1.33], [2.7, 0.3, 0, -1.35], [0.22, 2.7, -1.25, 0], [0.22, 2.7, 1.25, 0], [0.12, 2.5, 0, 0], [2.3, 0.12, 0, 0]] as const)
    block(win, w, h, 0.22, "#ffffff", x, y, 0.1, 0.05);
  for (const s of [-1, 1]) block(win, 0.6, 2.9, 0.16, cloth("#e5564d"), s * 1.45, -0.02, 0.28, 0.08);
  // mirror, basin, duck
  const mirror = group(root, -4.55, 5.9, -3.08);
  const frame = cyl(mirror, 1.25, 1.25, 0.18, "#c58b4a", 0, 0, 0, 36);
  frame.rotation.x = Math.PI / 2;
  frame.scale.set(0.95, 1, 1.2);
  const glass = cyl(mirror, 1.05, 1.05, 0.2, glowMat("#cdeefa", 0.25), 0, 0, 0.02, 36, false);
  glass.rotation.x = Math.PI / 2;
  glass.scale.set(0.95, 1, 1.2);
  for (const [x, y, h] of [[-0.45, 0.25, 0.9], [-0.15, 0.4, 0.45]] as const) block(mirror, 0.1, h, 0.04, bright("#ffffff", 1), x, y, 0.15, 0.03, false).rotation.z = -0.6;
  const basin = group(root, -4.55, 0, -2.3);
  cyl(basin, 0.28, 0.42, 2.3, "#ffffff", 0, 1.15, 0, 20);
  block(basin, 2.3, 0.7, 1.4, "#ffffff", 0, 2.55, 0, 0.3);
  block(basin, 1.8, 0.12, 0.95, "#bfe4ee", 0, 2.93, 0.04, 0.06);
  cyl(basin, 0.1, 0.1, 0.55, "#c9ced8", 0, 3.2, -0.45, 10);
  block(basin, 0.16, 0.14, 0.45, "#c9ced8", 0, 3.45, -0.25, 0.05);
  const duck = group(basin, 0.8, 3.02, 0.25);
  ball(duck, 0.3, "#ffd23f", 0, 0.2, 0, 16).scale.set(1.2, 0.85, 1);
  ball(duck, 0.21, "#ffd23f", 0.18, 0.55, 0, 14);
  cone(duck, 0.09, 0.22, "#ff8a2a", 0.43, 0.52, 0, 10).rotation.z = -Math.PI / 2;
  ball(duck, 0.035, "#17141c", 0.27, 0.62, 0.17, 8);
  // paper on a holder
  const roll = group(root, 2.5, 2.5, -2.95);
  const tube = cyl(roll, 0.4, 0.4, 0.62, "#ffffff", 0, 0, 0.1, 24);
  tube.rotation.z = Math.PI / 2;
  block(roll, 0.58, 0.9, 0.05, "#ffffff", 0, -0.45, 0.5, 0.02);
  block(roll, 0.9, 0.12, 0.3, "#c58b4a", 0, 0.45, -0.1, 0.04);
  // a plant and a mat
  const pot = group(root, 5.55, 0, -1.7);
  cyl(pot, 0.55, 0.4, 0.95, "#d9785a", 0, 0.48, 0, 18);
  const r = rng(61);
  for (let i = 0; i < 16; i++) {
    const leaf = ball(pot, 0.34, toy(i % 2 ? "#4f9a33" : "#63b33f"), (r() - 0.5) * 1.0, 1.2 + r() * 1.1, (r() - 0.5) * 0.7, 10);
    leaf.scale.set(0.7, 1.15, 0.45);
    leaf.rotation.z = (r() - 0.5) * 1.6;
  }
  block(root, 2.4, 0.09, 1.3, cloth("#5b7cd6"), -3.1, 0.05, 0.55, 0.04, false);
  return { root };
}

/** A plainer house for the neighbours. */
export function neighbourHouse(parent: THREE.Object3D, x: number, wallColor: string, roofColor: string) {
  const g = group(parent, x, 0, 0);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7), matte(wallColor));
  back.position.set(0, 3.5, -3.2);
  back.receiveShadow = true;
  g.add(back);
  block(g, 7.8, 0.25, SOIL_Z + 3.2, "#c79a6a", 0, -0.1, (SOIL_Z - 3.2) / 2, 0.05);
  for (const s of [-1, 1]) block(g, 0.45, 7, SOIL_Z + 3.2, matte(wallColor), s * 4, 3.5, (SOIL_Z - 3.2) / 2, 0.04);
  const slope = Math.atan2(2.9, 4.4), len = Math.hypot(2.9, 4.4) + 0.5;
  for (const s of [-1, 1]) block(g, len, 0.6, SOIL_Z + 3.6, toy(roofColor), s * 2.2, 8.5, (SOIL_Z - 3.2) / 2 + 0.2, 0.14).rotation.z = -s * slope;
  const loft = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-4.2, 7), new THREE.Vector2(4.2, 7), new THREE.Vector2(0, 9.8)])), matte(wallColor));
  loft.position.z = -3.2;
  g.add(loft);
  block(g, 2.0, 2.0, 0.18, "#ffffff", -2.0, 4.6, -3.1, 0.08);
  block(g, 1.7, 1.7, 0.2, glowMat("#9fd8ff", 0.3), -2.0, 4.6, -3.08, 0.05);
  // their own seat
  block(g, 1.9, 1.1, 1.5, "#a5744a", 1.6, 0.55, 0.1, 0.1);
  cyl(g, 0.5, 0.5, 0.12, "#24140c", 1.6, 1.13, 0.1, 20);
  return g;
}

// ------------------------------------------------------------------ the toilets

const woodTex = () =>
  canvasTex(256, 256, (g) => {
    g.fillStyle = "#b97f48"; g.fillRect(0, 0, 256, 256);
    const r = rng(33);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? "#a86f3c" : "#c28a52";
      g.fillRect(i * 52, 0, 50, 256);
      g.strokeStyle = "rgba(70,36,14,0.45)"; g.lineWidth = 3;
      for (let k = 0; k < 3; k++) { const x = i * 52 + 8 + r() * 34; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 10, 80, x - 10, 170, x + 4, 256); g.stroke(); }
      g.fillStyle = "#4f2a12"; g.fillRect(i * 52 + 50, 0, 2, 256);
    }
  });

/** A wooden box over a hole, with a lid on a hinge. */
export function privy(parent: THREE.Object3D) {
  const root = group(parent, 0, 0, 0.2);
  const wood = toy("#ffffff", { map: woodTex() });
  block(root, 2.7, 1.45, 1.9, wood, 0, 0.73, 0, 0.1);
  block(root, 2.9, 0.16, 2.06, toy("#8d5a30"), 0, 1.5, 0, 0.06);
  cyl(root, 0.62, 0.62, 0.06, matte("#1d110b"), 0, 1.6, 0.06, 32);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.11, 12, 36), toy("#d9a46a"));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 1.62, 0.06);
  root.add(ring);
  const hinge = group(root, 0, 1.76, -0.78);
  cyl(hinge, 0.86, 0.86, 0.16, toy("#c28a52"), 0, 0, 0.86, 32);
  cyl(hinge, 0.16, 0.2, 0.18, "#6a3f1e", 0, 0.16, 1.2, 14);
  return {
    root,
    /** 0 shut, 1 wide open */
    lid(open: number) { hinge.rotation.x = -1.75 * open; },
    lidOn(on: boolean) { hinge.visible = on; },
  };
}

/** The porcelain bowl with its wooden seat. */
export function bowl(parent: THREE.Object3D) {
  const root = group(parent, 0, 0, 0.2);
  const china = toy("#ffffff", { emissive: "#3a4656", ei: 0.25 });
  const prof = [[0.01, 0], [0.62, 0], [0.66, 0.14], [0.42, 0.4], [0.4, 0.74], [0.68, 1.05], [0.98, 1.36], [1.04, 1.56], [0.98, 1.64], [0.86, 1.6], [0.8, 1.45], [0.56, 1.14], [0.01, 1.02]].map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), china);
  shell.scale.z = 1.08;
  shell.castShadow = true; shell.receiveShadow = true;
  root.add(shell);
  const water = cyl(root, 0.7, 0.62, 0.08, WATER(), 0, 1.3, 0, 32, false);
  // blue band so the china does not vanish into the wall
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.05, 8, 48), toy("#3f6fd1"));
  band.rotation.x = Math.PI / 2;
  band.position.y = 1.36;
  band.scale.y = 1.08;
  root.add(band);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.13, 12, 40), toy("#c28a52"));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 1.72;
  ring.scale.y = 1.08;
  root.add(ring);
  const hinge = group(root, 0, 1.86, -1.02);
  const lid = cyl(hinge, 1.0, 1.0, 0.12, toy("#a86f3c"), 0, 0, 1.04, 36);
  lid.scale.z = 1.08;
  return {
    root,
    lid(open: number) { hinge.rotation.x = -1.72 * open; },
    water(k: number) { water.visible = k > 0.02; water.scale.setScalar(0.6 + 0.4 * clamp(k)); water.position.y = 1.08 + 0.24 * clamp(k); },
  };
}

/** The tank high on the wall, with its chain. */
export function cistern(parent: THREE.Object3D) {
  const root = group(parent, 0, 6.35, -1.7);
  const china = toy("#ffffff", { emissive: "#3a4656", ei: 0.25 });
  block(root, 2.9, 1.6, 0.95, china, 0, 0, 0, 0.18);
  block(root, 3.1, 0.22, 1.1, "#a86f3c", 0, 0.9, 0, 0.08);
  block(root, 2.2, 1.04, 0.05, matte("#27406b"), 0, -0.05, 0.48, 0.03, false);
  const fill = block(root, 2.1, 1, 0.05, WATER(), 0, -0.05, 0.5, 0.02, false);
  for (const s of [-1, 1]) {
    block(root, 0.16, 0.9, 0.16, "#3a3f55", s * 1.1, -1.2, -0.3, 0.04);
    block(root, 0.16, 0.16, 1.4, "#3a3f55", s * 1.1, -0.85, -0.8, 0.04).rotation.x = -0.5;
  }
  const lever = group(root, -1.45, 0.45, 0.1);
  block(lever, 0.75, 0.12, 0.12, "#c9a13b", -0.3, 0, 0, 0.04);
  const chain = group(root, -2.05, 0.4, 0.1);
  for (let i = 0; i < 17; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.027, 8, 14), toy("#c9a13b"));
    link.position.y = -i * 0.13;
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    chain.add(link);
  }
  const grip = cyl(chain, 0.13, 0.17, 0.62, "#8d5a30", 0, -2.45, 0, 14);
  return {
    root, grip,
    /** level 0 to 1 */
    fill(k: number) { fill.visible = k > 0.02; fill.scale.y = Math.max(0.01, k); fill.position.y = -0.53 + 0.48 * k; },
    pull(k: number) { chain.position.y = 0.4 - 0.62 * k; lever.rotation.z = 0.45 * k; },
  };
}

/** A modern close-coupled toilet with the trapway showing on its side. */
export function modernToilet(parent: THREE.Object3D) {
  const root = group(parent);
  const china = toy("#f7fbff", { emissive: "#2c3a4c", ei: 0.25 });
  // seen from the side: tank on the left (-x), bowl to the right
  block(root, 1.25, 2.3, 2.2, china, -1.75, 3.45, 0, 0.3);
  block(root, 1.4, 0.3, 2.35, china, -1.75, 4.72, 0, 0.14);
  block(root, 0.45, 0.14, 0.45, "#c9ced8", -1.75, 4.92, 0.4, 0.06);
  const prof = [[0.01, 0.0], [0.7, 0.0], [0.92, 0.3], [1.36, 0.8], [1.5, 1.14], [1.44, 1.26], [1.2, 1.2], [0.01, 1.0]].map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), china);
  shell.position.set(0.55, 1.5, 0);
  shell.scale.set(1.2, 1, 0.82);
  shell.castShadow = true; shell.receiveShadow = true;
  root.add(shell);
  block(root, 3.35, 0.2, 2.1, china, 0.35, 2.82, 0, 0.1);
  const lid = block(root, 0.22, 2.3, 2.0, china, -1.0, 4.05, 0, 0.1);
  lid.rotation.z = 0.06;
  block(root, 2.6, 1.6, 1.5, china, -0.55, 0.9, 0, 0.45);
  block(root, 3.1, 0.28, 1.7, china, -0.35, 0.14, 0, 0.12);
  // the S on the side
  const s = [[1.35, 1.95], [1.0, 1.0], [0.45, 0.72], [-0.05, 1.05], [-0.4, 1.7], [-0.95, 1.85], [-1.38, 1.45], [-1.45, 0.8], [-1.45, 0.3]] as P2[];
  const curve = new THREE.CatmullRomCurve3(s.map(([x, y]) => new THREE.Vector3(x, y, 0.86)), false, "centripetal");
  const bulge = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, 0.27, 18), china);
  bulge.castShadow = true;
  root.add(bulge);
  const hotMat = new THREE.MeshBasicMaterial({ color: "#ffd23f", transparent: true, opacity: 0 });
  const hot = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, 0.3, 18), hotMat);
  const haloMat = new THREE.MeshBasicMaterial({ color: "#ffb400", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, 0.44, 18), haloMat);
  root.add(hot, halo);
  return {
    root,
    /** light up the first `grow` of the S at strength k */
    glow(k: number, grow = 1) {
      hot.visible = halo.visible = k > 0.01 && grow > 0.01;
      hotMat.opacity = 0.92 * k;
      haloMat.opacity = 0.32 * k;
      const count = (m: THREE.Mesh) => m.geometry.setDrawRange(0, Math.floor((m.geometry.index!.count * clamp(grow)) / 108) * 108);
      count(hot); count(halo);
    },
  };
}

// ------------------------------------------------------------------ props

export function shovel(parent: THREE.Object3D) {
  const g = group(parent);
  cyl(g, 0.09, 0.09, 2.2, "#a8743f", 0, -0.5, 0, 10);
  block(g, 0.55, 0.12, 0.16, "#a8743f", 0, 0.62, 0, 0.05);
  block(g, 0.72, 0.9, 0.12, "#9aa3b2", 0, -2.0, 0, 0.1);
  return g;
}

export function magicDoor(parent: THREE.Object3D) {
  const g = group(parent);
  block(g, 1.62, 2.1, 0.16, "#7a4a2a", 0, 0, 0, 0.08);
  block(g, 1.34, 1.84, 0.18, "#d99a52", 0, 0, 0.02, 0.06);
  for (const y of [0.45, -0.45]) block(g, 0.9, 0.62, 0.2, "#c5853f", 0, y, 0.03, 0.06);
  ball(g, 0.12, glowMat("#ffe27a", 0.6), 0.45, -0.02, 0.2, 12);
  return g;
}

/** A tall glass with a straw, to show what "sucks it dry" looks like. */
export function drink(parent: THREE.Object3D) {
  const root = group(parent);
  const glass = new THREE.MeshBasicMaterial({ color: "#eaf8ff", transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.66, 2.5, 30, 1, true), glass);
  wall.position.y = 1.25;
  cyl(root, 0.67, 0.67, 0.12, "#dff4ff", 0, 0.06, 0, 30);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.05, 8, 40), toy("#ffffff"));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 2.5;
  const juice = cyl(root, 0.74, 0.62, 1, glowMat("#ff9d2e", 0.35), 0, 0.6, 0, 30, false);
  const straw = group(root, 0.1, 0.25, 0.15);
  for (let i = 0; i < 12; i++) cyl(straw, 0.13, 0.13, 0.3, i % 2 ? "#ffffff" : "#ff4d43", 0, 0.15 + i * 0.3, 0, 14);
  straw.rotation.z = -0.28;
  root.add(wall, rim);
  return {
    root,
    level(k: number) { juice.visible = k > 0.02; juice.scale.y = Math.max(0.01, 1.9 * k); juice.position.y = 0.12 + 0.95 * k; },
  };
}

// ------------------------------------------------------------------ 1775

/** The watchmaker's workshop. */
export function workshop(parent: THREE.Object3D) {
  const planks = canvasTex(1024, 1024, (g) => {
    const r = rng(77);
    for (let x = 0; x < 1024; x += 128) {
      g.fillStyle = ["#8a5c36", "#7c5130", "#93643c"][Math.floor(r() * 3)];
      g.fillRect(x, 0, 128, 1024);
      g.fillStyle = "#4a2e1a"; g.fillRect(x, 0, 4, 1024);
    }
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), matte("#ffffff", { map: planks }));
  wall.position.set(0, 8, -3.4);
  wall.receiveShadow = true;
  parent.add(wall);
  block(parent, 26, 0.4, 10, "#5d3d24", 0, -0.22, 1, 0.05);
  const hands: THREE.Object3D[] = [];
  const clock = (x: number, y: number, r: number, speed: number) => {
    const g = group(parent, x, y, -3.2);
    const rim = cyl(g, r, r, 0.3, "#c9a13b", 0, 0, 0, 36);
    rim.rotation.x = Math.PI / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(r * 0.85, 36), paint(256, 256, (c) => {
      c.fillStyle = "#fbf3df"; c.fillRect(0, 0, 256, 256);
      c.fillStyle = "#33241a";
      for (let i = 0; i < 12; i++) {
        c.save(); c.translate(128, 128); c.rotate((i * Math.PI) / 6);
        c.fillRect(-4, -116, 8, i % 3 ? 16 : 30); c.restore();
      }
    }));
    dial.position.z = 0.17;
    g.add(dial);
    for (const [len, w, k] of [[r * 0.45, r * 0.09, speed / 12], [r * 0.7, r * 0.055, speed]] as const) {
      const h = group(g, 0, 0, 0.22);
      block(h, w, len, 0.04, "#24161a", 0, len / 2, 0, 0.02, false);
      h.userData.speed = k;
      hands.push(h);
    }
    ball(g, r * 0.08, "#c9a13b", 0, 0, 0.26, 10);
  };
  clock(-3.6, 8.4, 1.15, 2.2); clock(3.9, 7.2, 0.95, -3.1); clock(2.6, 10.4, 0.7, 4); clock(-1.6, 11.2, 0.6, -5);
  // the Saltire
  const flag = paint(300, 200, (g) => {
    g.fillStyle = "#0065bd"; g.fillRect(0, 0, 300, 200);
    g.strokeStyle = "#ffffff"; g.lineWidth = 38;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(300, 200); g.moveTo(300, 0); g.lineTo(0, 200); g.stroke();
  }, { emissive: "#000000" });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.2), flag);
  f.position.set(-4.0, 5.2, -3.3);
  parent.add(f);
  // bench with gears
  block(parent, 4.4, 0.3, 1.8, "#6b4426", 3.3, 2.1, -1.6, 0.08);
  for (const x of [1.4, 5.2]) block(parent, 0.3, 2.1, 1.5, "#553520", x, 1.0, -1.6, 0.06);
  const gears: THREE.Object3D[] = [];
  const gear = (x: number, y: number, z: number, r: number, speed: number) => {
    const g = group(parent, x, y, z);
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.16, 8, 30), toy("#d8b04a"));
    g.add(t);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      block(g, r * 0.24, r * 0.3, r * 0.26, "#d8b04a", Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, 0, 0.03).rotation.z = a - Math.PI / 2;
    }
    for (let i = 0; i < 2; i++) block(g, r * 2, r * 0.14, r * 0.14, "#d8b04a", 0, 0, 0, 0.03).rotation.z = (i * Math.PI) / 2;
    g.userData.speed = speed;
    gears.push(g);
  };
  gear(2.4, 2.85, -1.2, 0.52, 1.4); gear(3.45, 2.7, -1.2, 0.36, -2.0); gear(4.6, 2.8, -1.4, 0.46, 1.1);
  // the patent, on its own stand
  const paper = group(parent, 2.3, 5.9, -0.6);
  const sheet = canvas(512, 640);
  {
    const g = sheet.getContext("2d")!;
    g.fillStyle = "#f6e7c1"; g.fillRect(0, 0, 512, 640);
    g.strokeStyle = "#8a6a3a"; g.lineWidth = 10; g.strokeRect(22, 22, 468, 596);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#3c2814";
    g.font = "900 96px Nunito, sans-serif"; g.fillText("PATENT", 256, 112);
    g.font = "900 176px Nunito, sans-serif"; g.fillText("1775", 256, 262);
    // the S itself, drawn like a plan
    g.strokeStyle = "#3c2814"; g.lineWidth = 34; g.lineCap = "round";
    g.beginPath(); g.moveTo(132, 372); g.bezierCurveTo(132, 560, 262, 560, 262, 468); g.bezierCurveTo(262, 374, 392, 374, 392, 566); g.stroke();
    g.strokeStyle = "#f6e7c1"; g.lineWidth = 14; g.stroke();
  }
  const art = new THREE.CanvasTexture(sheet);
  art.colorSpace = THREE.SRGBColorSpace; art.anisotropy = 8;
  const page = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.75), new THREE.MeshLambertMaterial({ map: art, side: THREE.DoubleSide }));
  page.position.y = -1.9;
  const roll = group(paper);
  roll.add(page);
  const top = cyl(paper, 0.16, 0.16, 3.3, "#8d5a30", 0, 0, 0, 14);
  top.rotation.z = Math.PI / 2;
  const bottom = cyl(paper, 0.16, 0.16, 3.3, "#8d5a30", 0, -3.85, 0.02, 14);
  bottom.rotation.z = Math.PI / 2;
  const seal = cyl(paper, 0.36, 0.36, 0.14, "#c4302b", 1.05, -3.25, 0.12, 24);
  seal.rotation.x = Math.PI / 2;
  return {
    paper, seal,
    show(t: number) {
      hands.forEach((h) => (h.rotation.z = -t * h.userData.speed));
      gears.forEach((g) => (g.rotation.z = t * g.userData.speed));
    },
    unroll(k: number) {
      paper.visible = k > 0.001;
      const open = Math.max(0.02, k);
      roll.scale.y = open;
      bottom.position.y = -3.85 * open;
      seal.position.y = -3.25 * open;
      seal.visible = k > 0.9;
    },
  };
}

// ------------------------------------------------------------------ the shed out back

/** A back garden with the toilet moved into a shed; by day, or at two in the morning in the snow. */
export function backyard(parent: THREE.Object3D) {
  const ground = (color: string) => {
    const g = group(parent);
    block(g, 80, 0.6, 80, matte(color), 0, -0.31, 0, 0.05);
    return g;
  };
  const grass = ground("#69b844"), snowy = ground("#dfe8ff");
  // the house you left, with a warm window
  block(parent, 6, 11, 4, "#f7cf94", -8.6, 5.5, -3.6, 0.1);
  block(parent, 6.8, 0.5, 4.8, "#c9483c", -8.6, 11.2, -3.6, 0.14);
  const pane = new THREE.MeshBasicMaterial({ color: "#ffd98a" });
  block(parent, 2.0, 2.3, 0.2, "#ffffff", -6.9, 4.4, -1.55, 0.06);
  const window_ = block(parent, 1.6, 1.9, 0.22, pane, -6.9, 4.4, -1.52, 0.04, false);
  block(parent, 0.1, 1.9, 0.26, "#ffffff", -6.9, 4.4, -1.5, 0.02, false);
  block(parent, 1.6, 0.1, 0.26, "#ffffff", -6.9, 4.4, -1.5, 0.02, false);
  // fence and trees
  for (let x = -5.4; x <= 14; x += 0.95) {
    block(parent, 0.42, 2.0, 0.18, "#c28a52", x, 1.0, -6.2, 0.06);
    cone(parent, 0.3, 0.42, "#c28a52", x, 2.2, -6.2, 4).rotation.y = Math.PI / 4;
  }
  block(parent, 20, 0.2, 0.14, "#a86f3c", 4.3, 1.35, -6.05, 0.04);
  for (const [x, z, k] of [[6.6, -9, 1.35], [-3.6, -11, 1.1], [11.5, -12, 1.6]] as const) {
    cyl(parent, 0.3 * k, 0.45 * k, 2.6 * k, "#6e482c", x, 1.3 * k, z);
    for (let i = 0; i < 3; i++) cone(parent, (2.0 - i * 0.45) * k, 2.2 * k, i % 2 ? "#3d8a3c" : "#2f7534", x, (3.0 + i * 1.2) * k, z, 9);
  }
  // a path to the shed, and things growing
  const r = rng(91);
  for (let i = 0; i < 9; i++) block(parent, 0.95, 0.1, 0.7, toy("#cdb89a"), -5.6 + i * 0.8, 0.02, 1.9 - i * 0.12 + Math.sin(i * 2.1) * 0.16, 0.04).rotation.y = (r() - 0.5) * 0.5;
  const summer = group(parent);
  for (let i = 0; i < 90; i++) {
    const x = -5 + r() * 16, z = -5.6 + r() * 10.5;
    if (Math.abs(x - 1.3) < 2.4 && z < 1.8) continue;
    if (z > 1 && x < 1.5) continue;
    cone(summer, 0.1 + r() * 0.08, 0.3 + r() * 0.35, toy(r() > 0.5 ? "#7cc950" : "#4f9a33"), x, 0.14, z, 5);
    if (i % 5 === 0) ball(summer, 0.13, toy(["#ffd23f", "#ff7aa8", "#ffffff"][i % 3]), x + 0.25, 0.26, z + 0.1, 8);
  }
  for (const [x, y, k] of [[-3.2, 12.5, 1.1], [4.8, 10.6, 0.8], [1.0, 15.2, 0.7]] as const) {
    for (const [dx, dy, rad] of [[0, 0, 1.0], [1.0, -0.15, 0.75], [-1.0, -0.2, 0.7], [0.4, 0.45, 0.7]] as const)
      ball(summer, rad * k, toy("#ffffff", { emissive: "#6a7890", ei: 0.35, rim: false }), x + dx * k, y + dy * k, -18, 14, false);
  }
  // the shed
  const shed = group(parent, 1.3, 0, -0.3);
  const planks = woodTex();
  const wood = toy("#ffffff", { map: planks });
  const dark = toy("#d09a63", { map: planks });
  block(shed, 3.5, 5.2, 0.25, matte("#3a2416"), 0, 2.6, -1.25, 0.04);
  for (const s of [-1, 1]) block(shed, 0.3, 5.2, 2.7, wood, s * 1.62, 2.6, 0, 0.06);
  block(shed, 3.55, 0.75, 0.3, wood, 0, 4.9, 1.25, 0.05);
  const roof = block(shed, 4.5, 0.36, 3.7, "#8d4a35", 0, 5.55, 0.1, 0.1);
  roof.rotation.z = 0.09;
  const cap = block(shed, 4.6, 0.34, 3.8, toy("#ffffff", { emissive: "#5a6a90", ei: 0.25 }), 0, 5.85, 0.1, 0.16);
  cap.rotation.z = 0.09;
  // the seat inside
  block(shed, 2.6, 1.3, 1.4, dark, 0, 0.65, -0.4, 0.08);
  cyl(shed, 0.5, 0.5, 0.08, matte("#1d110b"), 0, 1.33, -0.2, 24);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.1, 10, 30), toy("#e7b57b"));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 1.36, -0.2);
  shed.add(ring);
  const hinge = group(shed, 1.48, 0, 1.36);
  block(hinge, 2.96, 4.4, 0.2, wood, -1.48, 2.3, 0, 0.06);
  for (const y of [0.9, 3.7]) block(hinge, 2.6, 0.26, 0.08, "#6e482c", -1.48, y, 0.13, 0.03);
  const moonTex = canvasTex(128, 128, (g) => {
    g.fillStyle = "#1a0f08"; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.fill();
    g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.arc(88, 50, 40, 0, 7); g.fill();
  });
  const cut = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshBasicMaterial({ map: moonTex, transparent: true }));
  cut.position.set(-1.48, 3.2, 0.12);
  hinge.add(cut);
  ball(hinge, 0.11, "#3a3f55", -2.55, 2.2, 0.18, 10);
  const moon = group(parent, 6.4, 15.5, -14);
  ball(moon, 1.5, new THREE.MeshBasicMaterial({ color: "#fdf6d8", fog: false }), 0, 0, 0, 30, false);
  ball(moon, 1.36, new THREE.MeshBasicMaterial({ color: "#1b2255", fog: false }), 0.75, 0.45, 0.45, 30, false);
  return {
    shed,
    /** 0 shut, 1 open */
    door(k: number) { hinge.rotation.y = 1.95 * k; },
    night(on: boolean) {
      grass.visible = summer.visible = !on;
      snowy.visible = cap.visible = moon.visible = on;
      window_.visible = true;
      pane.color.set(on ? "#ffd98a" : "#bfe4ff");
    },
  };
}
