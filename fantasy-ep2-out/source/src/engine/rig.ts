// Original blocky fantasy folk: elbows, knees, fingers, strand hair, painted faces, cloth that moves.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { group, rng, clamp, canvasTex } from "./kit";
import { toy, cloth, block, blob } from "./look";
import { faceTex, FaceOpts, Mood } from "./face";

export const HEAD_W = 1.5, HEAD_H = 1.38, HEAD_D = 1.38, FACE_Y = 0.77;

export type HairStyle = "tousled" | "swept" | "braids" | "bun" | "updo" | "crop" | "long" | "bald" | "wisps";
export type OutfitKind = "hero" | "coat" | "dress" | "tunic" | "apron" | "shawl" | "robe";

export type Spec = {
  name: string; skin: string; hair: string; hairStyle: HairStyle; iris: string; brow?: string; lashes?: boolean;
  outfit: OutfitKind; top: string; trim: string; accent: string; pants: string; boots: string; sleeve?: string;
  cape?: string; scarf?: string; fur?: string; hat?: "straw" | "cap" | "hood"; hatColor?: string; mustache?: string;
  size?: number; head?: number; kid?: boolean; /** ribbon colours tied into braids */ ribbons?: string[];
};

export const darken = (hex: string, amt: number) => {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, h.s, clamp(h.l - amt), THREE.SRGBColorSpace);
  return "#" + c.getHexString(THREE.SRGBColorSpace);
};

/** One lock of hair: a tapering curved tube from base along dir, bending by bend. */
export function strand(base: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, bend: THREE.Vector3, segs = 6, sides = 5, flat = 0.6) {
  const d = dir.clone().normalize();
  const p0 = base.clone(), p1 = base.clone().addScaledVector(d, len * 0.55).addScaledVector(bend, len * 0.12), p2 = base.clone().addScaledVector(d, len).addScaledVector(bend, len * 0.55);
  const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
  const pos: number[] = [], idx: number[] = [];
  const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, c = curve.getPoint(u), t = curve.getTangent(u);
    const a = new THREE.Vector3().crossVectors(t, up).normalize(), b = new THREE.Vector3().crossVectors(t, a).normalize();
    const r = rad * Math.pow(1 - u, 0.75) * (u < 0.15 ? 0.85 + u : 1) + 0.004;
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const v = c.clone().addScaledVector(a, Math.cos(ang) * r).addScaledVector(b, Math.sin(ang) * r * flat);
      pos.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, dd = b + sides;
    idx.push(a, b, c, b, dd, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TOP = FACE_Y + HEAD_H / 2;

function hairGeos(style: HairStyle, seed: number) {
  const r = rng(seed), out: THREE.BufferGeometry[] = [];
  const j = (k: number) => (r() - 0.5) * k;
  if (style === "tousled") {
    // crown: short locks fanning forward and to the sides
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + j(0.3), rr = 0.35 + r() * 0.3;
      const base = V(Math.sin(a) * rr, TOP - 0.02, Math.cos(a) * rr * 0.9);
      out.push(strand(base, V(Math.sin(a) * 0.9, 0.5 + r() * 0.35, Math.cos(a) * 0.9), 0.55 + r() * 0.3, 0.2 + r() * 0.06, V(j(0.5), -0.75, j(0.3))));
    }
    // fringe over the brow, parted off centre
    for (let i = 0; i < 9; i++) {
      const x = -0.68 + i * 0.17 + j(0.05), side = x < 0.1 ? -1 : 1;
      out.push(strand(V(x * 0.85, TOP + 0.02, HEAD_D / 2 - 0.22), V(side * 0.35 + j(0.3), -0.18, 0.75), 0.56 + r() * 0.2, 0.15, V(side * 0.2, -0.85, -0.05)));
    }
    // cowlick
    out.push(strand(V(0.14, TOP + 0.05, -0.1), V(0.25, 1, 0.15), 0.72, 0.13, V(0.75, -0.35, 0.2), 8));
    for (let i = 0; i < 14; i++) {
      const x = -0.72 + (i / 13) * 1.44;
      out.push(strand(V(x, TOP - 0.45 - r() * 0.2, -HEAD_D / 2 + 0.02), V(x * 0.5, -0.1, -0.8), 0.5 + r() * 0.22, 0.2, V(j(0.2), -0.9, 0.05)));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++)
      out.push(strand(V(s * (HEAD_W / 2 - 0.02), TOP - 0.22 - i * 0.16, 0.34 - i * 0.24), V(s * 0.4, -0.3, 0.1 - i * 0.15), 0.46 + r() * 0.15, 0.17, V(s * 0.05, -0.9, 0.05)));
  } else if (style === "swept") {
    // long spikes swept back and to the side, one lock over the left eye
    for (let i = 0; i < 24; i++) {
      const x = -0.62 + (i % 6) * 0.25 + j(0.1), z = 0.5 - Math.floor(i / 6) * 0.34 + j(0.08);
      out.push(strand(V(x, TOP - 0.02, z), V(0.35 + x * 0.3, 0.42 + r() * 0.28 - i * 0.006, -0.75), 0.9 + r() * 0.42, 0.22, V(0.2 + j(0.2), -0.55, -0.2), 8));
    }
    for (let i = 0; i < 5; i++) out.push(strand(V(-0.55 + i * 0.13, TOP + 0.03, HEAD_D / 2 - 0.2), V(0.55, 0.35, 0.5), 0.62 + r() * 0.2, 0.15, V(0.5, -0.6, -0.2)));
    out.push(strand(V(-0.2, TOP - 0.02, HEAD_D / 2 - 0.1), V(-0.55, -0.2, 0.5), 1.05, 0.15, V(-0.05, -0.85, -0.1), 9));
    for (let i = 0; i < 12; i++) {
      const x = -0.72 + (i / 11) * 1.44;
      out.push(strand(V(x, TOP - 0.5 - r() * 0.2, -HEAD_D / 2), V(x * 0.3, -0.05, -0.9), 0.6, 0.21, V(0.15, -0.8, 0)));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++)
      out.push(strand(V(s * (HEAD_W / 2 - 0.02), TOP - 0.18 - i * 0.14, 0.3 - i * 0.2), V(s * 0.22, -0.1, -0.7), 0.6, 0.17, V(0, -0.7, 0)));
    // the tied tail
    for (let i = 0; i < 9; i++) out.push(strand(V(j(0.14), FACE_Y + 0.05 + j(0.1), -HEAD_D / 2 - 0.24), V(j(0.4), -0.35 + j(0.3), -1), 0.82 + r() * 0.3, 0.17, V(j(0.3), -0.9, 0.1), 8));
  } else if (style === "braids") {
    for (let i = 0; i < 9; i++) {
      const x = -0.66 + i * 0.165;
      out.push(strand(V(x * 0.9, TOP + 0.02, HEAD_D / 2 - 0.2), V(x * 0.25, -0.35, 0.75), 0.5 + (i % 2) * 0.08, 0.16, V(0, -0.9, -0.1)));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++)
      out.push(strand(V(s * (HEAD_W / 2 - 0.03), TOP - 0.15 - i * 0.14, 0.4 - i * 0.2), V(s * 0.25, -0.75, 0.05), 0.55, 0.17, V(0, -0.7, 0)));
    for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
      const g = new THREE.SphereGeometry(0.2 - k * 0.012, 10, 8);
      g.scale(1, 1.15, 0.9);
      g.translate(s * (0.86 + k * 0.035 + (k % 2) * 0.05 * s), FACE_Y - 0.12 - k * 0.24, -0.12 + k * 0.03);
      out.push(g.toNonIndexed());
    }
  } else if (style === "bun") {
    const g = new THREE.SphereGeometry(0.46, 16, 12);
    g.translate(0, TOP + 0.3, -0.36);
    out.push(g);
    for (let i = 0; i < 9; i++) out.push(strand(V(-0.62 + i * 0.155, TOP + 0.02, HEAD_D / 2 - 0.24), V((i - 4) * 0.12, -0.3, 0.6), 0.4, 0.14, V(0, -0.8, -0.3)));
  } else if (style === "updo") {
    // a loose low knot, with soft strands left to fall beside the face
    const knot = new THREE.SphereGeometry(0.44, 16, 12);
    knot.scale(1.15, 0.95, 0.9);
    knot.translate(0.05, TOP - 0.55, -HEAD_D / 2 - 0.2);
    out.push(knot);
    for (let i = 0; i < 9; i++) out.push(strand(V(-0.62 + i * 0.155, TOP + 0.04, HEAD_D / 2 - 0.26), V((i - 4) * 0.2, -0.28, 0.55), 0.5 + Math.abs(i - 4) * 0.05, 0.16, V((i - 4) * 0.08, -0.85, -0.25)));
    for (const s of [-1, 1]) {
      out.push(strand(V(s * (HEAD_W / 2 - 0.05), TOP - 0.3, 0.45), V(s * 0.18, -0.9, 0.1), 1.35, 0.11, V(s * 0.2, -0.35, -0.05), 9));
      for (let i = 0; i < 3; i++) out.push(strand(V(s * (HEAD_W / 2 - 0.02), TOP - 0.2 - i * 0.12, 0.25 - i * 0.25), V(s * 0.3, -0.45, -0.55), 0.7, 0.18, V(0, -0.6, -0.1)));
    }
    for (let i = 0; i < 10; i++) {
      const x = -0.68 + (i / 9) * 1.36;
      out.push(strand(V(x, TOP - 0.2, -HEAD_D / 2 + 0.05), V(-x * 0.55, -0.55, -0.55), 0.75, 0.2, V(-x * 0.2, -0.4, 0.1)));
    }
  } else if (style === "crop") {
    for (let i = 0; i < 40; i++) {
      const x = -0.66 + (i % 8) * 0.19 + j(0.06), z = 0.55 - Math.floor(i / 8) * 0.27 + j(0.06);
      out.push(strand(V(x, TOP - 0.05, z), V(x * 0.4, 0.8, z * 0.4), 0.3 + r() * 0.12, 0.17, V(j(0.3), -0.3, 0.6)));
    }
  } else if (style === "long") {
    for (let i = 0; i < 34; i++) {
      const a = Math.PI * 0.35 + (i / 33) * Math.PI * 1.3 + j(0.1);
      out.push(strand(V(Math.sin(a) * 0.7, TOP - 0.1 - r() * 0.2, Math.cos(a) * 0.62), V(Math.sin(a) * 0.35, -0.7, Math.cos(a) * 0.35), 1.5 + r() * 0.5, 0.2, V(j(0.3), -0.55, j(0.2)), 9));
    }
    for (let i = 0; i < 7; i++) out.push(strand(V(-0.6 + i * 0.2, TOP + 0.02, HEAD_D / 2 - 0.22), V((i - 3) * 0.14, -0.35, 0.65), 0.55, 0.15, V(0, -0.8, -0.2)));
  } else if (style === "wisps") {
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * 0.3 + (i / 25) * Math.PI * 1.4;
      out.push(strand(V(Math.sin(a) * 0.68, TOP - 0.45, Math.cos(a) * 0.6), V(Math.sin(a) * 0.4, -0.9, Math.cos(a) * 0.4), 1.3 + r() * 1.1, 0.09, V(j(0.8), -0.3, j(0.6)), 10, 4));
    }
  }
  return out;
}

let weaveBands: THREE.CanvasTexture | undefined;
function wrapTex() {
  weaveBands ??= canvasTex(128, 128, (g) => {
    g.fillStyle = "#e6dcc6"; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(110,90,60,0.55)"; g.lineWidth = 3;
    for (let y = -64; y < 192; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + 34); g.stroke(); }
  });
  return weaveBands;
}

/** A hanging sheet or tail of cloth whose vertices are redrawn each frame. */
export class Flow {
  mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  constructor(parent: THREE.Object3D, public wTop: number, public wBot: number, public len: number, color: string, public segs = 10, trim?: string) {
    this.geo = new THREE.PlaneGeometry(1, 1, 6, segs);
    let mat: THREE.Material = toy(color, { side: THREE.DoubleSide });
    if (trim) {
      const tex = canvasTex(64, 256, (g) => {
        g.fillStyle = color; g.fillRect(0, 0, 64, 256);
        g.fillStyle = trim; g.fillRect(0, 228, 64, 12); g.fillRect(0, 248, 64, 8);
      });
      mat = toy("#ffffff", { side: THREE.DoubleSide, map: tex });
    }
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  /** lift: how much wind carries it back and up (0 hangs straight); side: sideways drift */
  update(t: number, lift: number, side: number, wobble: number, phase = 0) {
    const p = this.geo.attributes.position as THREE.BufferAttribute;
    const uv = this.geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i) - 0.5, s = 1 - uv.getY(i); // s: 0 at the top edge
      const w = this.wTop + (this.wBot - this.wTop) * s;
      const wave = Math.sin(t * 6.2 - s * 5.5 + u * 2.4 + phase) * wobble * s + Math.sin(t * 3.7 - s * 3 + phase * 2) * wobble * 0.6 * s;
      const a = lift * s * 1.15;
      const x = u * w + side * s * s * this.len + wave * 0.35;
      const y = -s * this.len * Math.cos(a * 0.9) + wave * 0.25 * lift;
      const z = -s * this.len * Math.sin(a * 0.9) - Math.abs(u) * 0.14 + wave * 0.6 - s * 0.22;
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

export type Hands = "relaxed" | "open" | "fist" | "offer" | "point" | "grab";

export class Character {
  root = new THREE.Group();
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL!: THREE.Group; armR!: THREE.Group; foreL!: THREE.Group; foreR!: THREE.Group;
  handL!: THREE.Group; handR!: THREE.Group;
  legL!: THREE.Group; legR!: THREE.Group; shinL!: THREE.Group; shinR!: THREE.Group;
  shadow?: THREE.Mesh;
  faceMat: THREE.MeshBasicMaterial;
  faceMesh: THREE.Mesh;
  props: Record<string, THREE.Object3D> = {};
  private fingers: { L: THREE.Group[]; R: THREE.Group[] } = { L: [], R: [] };
  private cape?: Flow;
  private tails: Flow[] = [];
  private coatTails: Flow[] = [];
  private braidish: THREE.Object3D[] = [];
  private ribbons: Flow[] = [];
  size: number;
  private headScale: number;
  /** how hard the wind pulls the cloth this frame */
  wind = 0.18;
  sideWind = 0.02;
  castsShadow: boolean;
  private blinkPhase: number;

  constructor(public spec: Spec, parent?: THREE.Object3D, seed = 1, castsShadow = true) {
    this.size = spec.size ?? 1;
    this.headScale = spec.head ?? 1;
    this.castsShadow = castsShadow;
    this.blinkPhase = rng(seed * 13 + 1)() * 4;
    this.root.scale.setScalar(this.size);
    if (castsShadow) this.shadow = blob(this.root, 1.6, 0.38);
    this.body = group(this.root);
    this.buildLegs();
    this.torso = group(this.body, 0, 2.0, 0);
    this.buildTorso();
    this.buildArms();
    this.head = group(this.torso, 0, 1.9, 0);
    this.head.scale.setScalar(this.headScale);
    const skin = toy(spec.skin);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.3, 16), skin);
    neck.position.y = 0.04;
    this.head.add(neck);
    block(this.head, HEAD_W, HEAD_H, HEAD_D, skin, 0, FACE_Y, 0, 0.42);
    for (const x of [-1, 1]) block(this.head, 0.16, 0.34, 0.24, skin, x * (HEAD_W / 2 + 0.02), FACE_Y - 0.08, -0.04, 0.08);
    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTex("calm", this.faceOpts({})), transparent: true, depthWrite: false, color: "#f6f0ee" });
    this.faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.36), this.faceMat);
    this.faceMesh.position.set(0, FACE_Y - 0.02, HEAD_D / 2 + 0.014);
    this.faceMesh.renderOrder = 2;
    this.head.add(this.faceMesh);
    this.buildHead(seed);
    if (!castsShadow) this.root.traverse((o) => { o.castShadow = false; });
    parent?.add(this.root);
  }

  private faceOpts(o: Partial<FaceOpts>): FaceOpts {
    return { iris: this.spec.iris, brow: this.spec.brow ?? this.spec.hair, lashes: this.spec.lashes, ...o };
  }

  private buildLegs() {
    const { pants, boots, outfit } = this.spec;
    const leg = (x: number) => {
      const hip = group(this.body, x, 2.0, 0);
      block(hip, 0.9, 1.04, 0.9, cloth(pants), 0, -0.47, 0, 0.16);
      const knee = group(hip, 0, -0.98, 0);
      block(knee, 0.84, 0.56, 0.84, cloth(pants), 0, -0.22, 0, 0.14);
      // boot: shaft, turned-down cuff, foot, sole, strap
      block(knee, 0.92, 0.56, 0.94, toy(boots), 0, -0.64, 0, 0.16);
      block(knee, 1.02, 0.18, 1.04, toy(darken(boots, -0.08)), 0, -0.38, 0, 0.07);
      block(knee, 0.96, 0.3, 1.2, toy(boots), 0, -0.83, 0.1, 0.13);
      block(knee, 1.0, 0.1, 1.24, toy(darken(boots, 0.14)), 0, -0.97, 0.1, 0.04);
      if (outfit === "hero" || outfit === "coat") {
        block(knee, 0.96, 0.09, 0.98, toy(darken(boots, 0.08)), 0, -0.62, 0, 0.03);
        block(knee, 0.14, 0.13, 0.05, toy("#c9a24a", { emissive: "#3a2a08" }), x > 0 ? 0.24 : -0.24, -0.62, 0.5, 0.02);
      }
      return [hip, knee] as const;
    };
    [this.legL, this.shinL] = leg(-0.48);
    [this.legR, this.shinR] = leg(0.48);
  }

  private buildTorso() {
    const L = this.spec, t = this.torso, main = cloth(L.top);
    const gold = toy("#dcae4c", { emissive: "#2a1c04" });
    block(t, 1.9, 1.94, 1.04, main, 0, 0.98, 0, 0.24);
    const belt = (col: string) => {
      block(t, 1.98, 0.26, 1.12, toy(col), 0, 0.14, 0, 0.07);
      block(t, 0.42, 0.34, 0.12, gold, 0, 0.14, 0.57, 0.05);
      block(t, 0.2, 0.14, 0.05, toy(col), 0, 0.14, 0.64, 0.02);
    };
    if (L.outfit === "hero") {
      // linen tunic with a laced neck, hip skirt, belt and pouch
      const v = new THREE.Shape(); v.moveTo(-0.34, 0.5); v.lineTo(0.34, 0.5); v.lineTo(0, -0.28); v.closePath();
      const neck = new THREE.Mesh(new THREE.ShapeGeometry(v), toy(darken(L.skin, 0.06), { rim: false }));
      neck.position.set(0, 1.46, 0.525); t.add(neck);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
        const lace = block(t, 0.34 - i * 0.07, 0.035, 0.03, toy("#5a3a26"), 0, 1.72 - i * 0.17, 0.545, 0.01, false);
        lace.rotation.z = s * 0.45;
      }
      for (const s of [-1, 1]) { const e = block(t, 0.07, 0.86, 0.04, toy(L.trim), s * 0.2, 1.56, 0.53, 0.02, false); e.rotation.z = -s * 0.42; }
      block(t, 2.02, 0.62, 1.14, main, 0, -0.2, 0, 0.14);
      block(t, 2.06, 0.1, 1.18, toy(L.trim), 0, -0.45, 0, 0.04);
      belt(L.accent);
      block(t, 0.46, 0.5, 0.26, toy(darken(L.accent, 0.04)), -0.66, -0.18, 0.58, 0.1);
      block(t, 0.5, 0.18, 0.3, toy(darken(L.accent, -0.06)), -0.66, 0.02, 0.58, 0.07);
      const strap = block(t, 0.16, 2.3, 0.07, toy(L.accent), 0.06, 0.96, 0.555, 0.03);
      strap.rotation.z = -0.72;
    } else if (L.outfit === "coat") {
      // long coat over a shirt, fur collar, straps and a wolf clasp
      block(t, 0.58, 1.72, 0.05, cloth(L.accent), 0, 0.98, 0.525, 0.02);
      for (const s of [-1, 1]) {
        const lapel = block(t, 0.3, 1.7, 0.09, main, s * 0.42, 1.08, 0.545, 0.04); lapel.rotation.z = -s * 0.1;
        block(t, 0.05, 1.76, 0.04, toy(L.trim), s * 0.27, 0.98, 0.6, 0.02, false);
        block(t, 0.62, 0.95, 1.1, main, s * 0.68, -0.3, 0, 0.14);
      }
      belt("#4a2f1c");
      const strap = block(t, 0.2, 2.34, 0.07, toy("#5a3820"), 0, 0.98, 0.63, 0.03); strap.rotation.z = 0.7;
      for (const k of [-0.5, 0.05, 0.6]) { const b = block(t, 0.16, 0.16, 0.06, gold, -Math.sin(0.7) * k, 0.98 + Math.cos(0.7) * k, 0.68, 0.03); b.rotation.z = 0.7; }
      // wolf-head clasp
      const clasp = group(t, 0, 1.72, 0.66);
      const silver = toy("#cfd8e2", { emissive: "#20262e" });
      block(clasp, 0.3, 0.26, 0.1, silver, 0, 0, 0, 0.07);
      block(clasp, 0.14, 0.18, 0.12, silver, 0, -0.14, 0.01, 0.05);
      for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), silver); ear.position.set(s * 0.11, 0.17, 0); ear.rotation.z = -s * 0.25; clasp.add(ear); }
    } else if (L.outfit === "dress") {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.55, 1.5, 24), main);
      skirt.position.set(0, -0.6, 0); skirt.scale.z = 0.66; skirt.castShadow = true; t.add(skirt);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(1.56, 1.6, 0.14, 24), toy(L.trim));
      hem.position.set(0, -1.34, 0); hem.scale.z = 0.66; t.add(hem);
      block(t, 1.1, 1.6, 0.06, cloth("#f7f1e8"), 0, -0.1, 0.92, 0.03);
      block(t, 1.96, 0.2, 1.1, toy(L.trim), 0, 0.3, 0, 0.06);
      for (const s of [-1, 1]) block(t, 0.14, 1.2, 0.05, toy("#f7f1e8"), s * 0.42, 1.2, 0.54, 0.02);
    } else if (L.outfit === "tunic") {
      block(t, 2.0, 0.6, 1.12, main, 0, -0.2, 0, 0.14);
      belt(L.accent);
      block(t, 0.1, 1.2, 0.04, toy(L.trim), 0, 1.3, 0.53, 0.02);
      for (const y of [1.7, 1.35, 1.0]) block(t, 0.14, 0.14, 0.06, gold, 0, y, 0.55, 0.06);
    } else if (L.outfit === "apron") {
      block(t, 1.3, 2.2, 0.07, cloth(L.trim), 0, 0.42, 0.56, 0.03);
      block(t, 1.98, 0.16, 1.1, toy(L.accent), 0, 0.3, 0, 0.05);
      block(t, 0.54, 0.4, 0.05, toy(darken(L.trim, 0.08)), 0, 0.02, 0.61, 0.03);
      for (const s of [-1, 1]) block(t, 0.14, 0.8, 0.05, toy(L.trim), s * 0.5, 1.6, 0.54, 0.02);
    } else if (L.outfit === "shawl") {
      block(t, 2.14, 0.72, 1.24, cloth(L.accent), 0, 1.6, 0, 0.3);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.9, 4), cloth(L.accent));
      tip.position.set(0, 0.98, 0.56); tip.rotation.z = Math.PI; tip.scale.z = 0.2; t.add(tip);
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 1.5, 20), main);
      skirt.position.set(0, -0.62, 0); skirt.scale.z = 0.7; skirt.castShadow = true; t.add(skirt);
    } else if (L.outfit === "robe") {
      block(t, 2.02, 1.6, 1.14, main, 0, -0.5, 0, 0.18);
      belt(L.accent);
    }
    if (L.fur) {
      const r = rng(77), m = toy(L.fur);
      const geos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 90; i++) {
        const a = r() * Math.PI * 2, rx = 0.78 + r() * 0.2, rz = 0.52 + r() * 0.16;
        const base = V(Math.sin(a) * rx, 1.86 + r() * 0.16, Math.cos(a) * rz);
        geos.push(strand(base, V(Math.sin(a), -0.15 + r() * 0.5, Math.cos(a)), 0.3 + r() * 0.22, 0.13, V((r() - 0.5) * 0.4, -0.5, 0), 4, 4, 0.8));
      }
      const fur = new THREE.Mesh(mergeGeometries(geos)!, m);
      fur.castShadow = true;
      t.add(fur);
      block(t, 1.6, 0.3, 1.1, m, 0, 1.92, -0.02, 0.15);
    }
    if (L.scarf) {
      const m = cloth(L.scarf);
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.21, 12, 28), m);
      wrap.rotation.x = Math.PI / 2; wrap.position.set(0, 1.98, 0.02); wrap.scale.set(1.12, 1.0, 1.25); wrap.castShadow = true; t.add(wrap);
      const fold = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.13, 10, 28), cloth(darken(L.scarf, 0.06)));
      fold.rotation.x = Math.PI / 2 - 0.14; fold.position.set(0, 1.84, 0.08); fold.scale.set(1.12, 1.0, 1.2); t.add(fold);
      for (const [x, z, len] of [[0.5, -0.5, 2.3], [0.2, -0.6, 1.8]] as const) {
        const g = group(t, x, 1.98, z);
        this.tails.push(new Flow(g, 0.44, 0.58, len, L.scarf, 12));
      }
      const knot = block(t, 0.44, 0.4, 0.3, m, 0.42, 1.8, 0.58, 0.14);
      knot.rotation.z = -0.3;
      const front = block(t, 0.36, 0.86, 0.1, m, 0.5, 1.3, 0.64, 0.05);
      front.rotation.z = 0.14;
      block(t, 0.36, 0.08, 0.11, toy(darken(L.scarf, 0.1)), 0.56, 0.9, 0.65, 0.02);
    }
    if (L.cape) {
      block(t, 2.14, 0.4, 1.2, cloth(L.cape), 0, 1.86, -0.08, 0.18);
      block(t, 1.36, 0.56, 0.6, cloth(L.cape), 0, 1.74, -0.6, 0.26);
      block(t, 1.0, 0.36, 0.3, cloth(darken(L.cape, 0.1)), 0, 1.86, -0.86, 0.14);
      const g = group(t, 0, 1.82, -0.6);
      this.cape = new Flow(g, 1.86, 2.5, 2.9, L.cape, 12, L.trim);
      for (const s of [-1, 1]) block(t, 0.22, 0.22, 0.1, toy("#dcae4c", { emissive: "#2a1c04" }), s * 0.8, 1.84, 0.56, 0.1);
    }
    if (L.outfit === "coat") {
      for (const s of [-1, 1]) {
        const g = group(t, s * 0.52, -0.1, -0.52);
        this.coatTails.push(new Flow(g, 0.96, 1.2, 1.9, L.top, 8, L.trim));
      }
    }
  }

  private buildArms() {
    const L = this.spec, skin = toy(L.skin), sleeve = cloth(L.sleeve ?? L.top);
    const arm = (side: number, key: "L" | "R") => {
      const shoulder = group(this.torso, side * 1.38, 1.66, 0);
      block(shoulder, 0.8, 1.02, 0.86, sleeve, 0, -0.3, 0, 0.26);
      const elbow = group(shoulder, 0, -0.72, 0);
      if (L.outfit === "hero") {
        block(elbow, 0.7, 0.34, 0.76, sleeve, 0, -0.08, 0, 0.14);
        block(elbow, 0.6, 0.62, 0.66, toy("#ffffff", { map: wrapTex() }), 0, -0.48, 0, 0.18);
        block(shoulder, 0.86, 0.12, 0.92, toy(L.trim), 0, -0.62, 0, 0.05);
      } else if (L.outfit === "coat") {
        block(elbow, 0.76, 0.8, 0.82, sleeve, 0, -0.26, 0, 0.22);
        block(elbow, 0.82, 0.44, 0.88, toy("#3b2416"), 0, -0.55, 0, 0.14);
        for (const y of [-0.45, -0.66]) block(elbow, 0.86, 0.07, 0.92, toy("#6a4526"), 0, y, 0, 0.03);
      } else {
        block(elbow, 0.74, 0.84, 0.8, sleeve, 0, -0.3, 0, 0.22);
        block(elbow, 0.8, 0.18, 0.86, toy(darken(L.sleeve ?? L.top, 0.1)), 0, -0.64, 0, 0.07);
      }
      const hand = group(elbow, 0, -0.96, 0.02);
      block(hand, 0.56, 0.4, 0.5, skin, 0, 0.02, 0, 0.14);
      for (let i = 0; i < 4; i++) {
        const root = group(hand, -0.195 + i * 0.13, -0.17, 0.08);
        block(root, 0.122, 0.22, 0.17, skin, 0, -0.08, 0, 0.055);
        const tip = group(root, 0, -0.18, 0);
        block(tip, 0.118, 0.19, 0.16, skin, 0, -0.07, 0, 0.055);
        this.fingers[key].push(root, tip);
      }
      const thumb = group(hand, -side * 0.3, 0.04, 0.16);
      block(thumb, 0.15, 0.3, 0.17, skin, 0, -0.1, 0, 0.065);
      thumb.rotation.z = -side * 0.45;
      this.fingers[key].push(thumb);
      return { shoulder, elbow, hand };
    };
    const l = arm(-1, "L"), r = arm(1, "R");
    this.armL = l.shoulder; this.foreL = l.elbow; this.handL = l.hand;
    this.armR = r.shoulder; this.foreR = r.elbow; this.handR = r.hand;
  }

  private buildHead(seed: number) {
    const L = this.spec, h = this.head, m = toy(L.hair);
    if (L.hairStyle !== "bald") {
      const geos = hairGeos(L.hairStyle, seed * 31 + 5);
      if (geos.length) {
        const merged = mergeGeometries(geos.map((g) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute("uv"); if (!n.attributes.normal) n.computeVertexNormals(); return n; }))!;
        const mesh = new THREE.Mesh(merged, m);
        mesh.castShadow = true;
        h.add(mesh);
      }
      if (L.hairStyle !== "wisps") {
        if (L.hairStyle === "updo") {
          // a soft dome: the flat cap reads as a box on her
          const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), m);
          dome.scale.set(HEAD_W / 2 + 0.13, 0.55, HEAD_D / 2 + 0.11);
          dome.position.set(0, TOP - 0.3, -0.04);
          dome.castShadow = true;
          h.add(dome);
        } else block(h, HEAD_W + 0.08, 0.42, HEAD_D + 0.04, m, 0, TOP - 0.1, -0.05, 0.2);
        block(h, HEAD_W + 0.06, 0.96, 0.42, m, 0, FACE_Y + 0.2, -HEAD_D / 2 + 0.14, 0.2);
        for (const x of [-1, 1]) block(h, 0.14, 0.56, 0.7, m, x * (HEAD_W / 2 + 0.01), FACE_Y + 0.34, -0.3, 0.07);
      }
      if (L.hairStyle === "swept") block(h, 0.42, 0.24, 0.3, toy("#2a1a12"), 0, FACE_Y + 0.06, -HEAD_D / 2 - 0.18, 0.08);
      if (L.hairStyle === "braids") for (const s of [-1, 1]) {
        const ribbon = group(h, s * 1.12, FACE_Y - 1.66, 0.09);
        block(ribbon, 0.34, 0.16, 0.34, toy(L.trim), 0, 0, 0, 0.07);
        this.braidish.push(ribbon);
        if (L.ribbons) for (const [k, color] of L.ribbons.entries()) {
          const g = group(ribbon, s * (k % 2 ? 0.06 : -0.04), -0.04, 0.14 + k * 0.02);
          g.rotation.z = s * (0.18 + k * 0.22);
          this.ribbons.push(new Flow(g, 0.16, 0.2, 0.95 - k * 0.14, color, 8));
        }
      }
    }
    if (L.hat === "straw") {
      const straw = toy("#d9b566");
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 1.42, 0.1, 28), straw);
      brim.position.y = TOP + 0.02; brim.castShadow = true; h.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 0.62, 24), straw);
      crown.position.y = TOP + 0.36; crown.castShadow = true; h.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.81, 0.16, 24), toy(L.accent));
      band.position.y = TOP + 0.16; h.add(band);
    } else if (L.hat === "cap") {
      block(h, HEAD_W + 0.16, 0.42, HEAD_D + 0.16, cloth(L.hatColor ?? "#f1ece2"), 0, TOP + 0.04, -0.02, 0.2);
      block(h, HEAD_W - 0.1, 0.42, HEAD_D - 0.1, cloth(L.hatColor ?? "#f1ece2"), 0, TOP + 0.36, -0.06, 0.2);
    } else if (L.hat === "hood") {
      block(h, HEAD_W + 0.24, 0.5, HEAD_D + 0.2, cloth(L.hatColor ?? L.top), 0, TOP - 0.02, -0.1, 0.24);
      block(h, HEAD_W + 0.24, HEAD_H + 0.2, 0.5, cloth(L.hatColor ?? L.top), 0, FACE_Y, -HEAD_D / 2 + 0.02, 0.24);
      for (const x of [-1, 1]) block(h, 0.26, HEAD_H, HEAD_D - 0.1, cloth(L.hatColor ?? L.top), x * (HEAD_W / 2 + 0.08), FACE_Y + 0.05, -0.1, 0.12);
    }
    if (L.mustache) for (const s of [-1, 1]) {
      const ms = block(h, 0.4, 0.17, 0.14, toy(L.mustache), s * 0.17, FACE_Y - 0.21, HEAD_D / 2 + 0.05, 0.08);
      ms.rotation.z = -s * 0.24;
    }
  }

  /** Back to standing, hidden. Called every frame before a shot poses anyone. */
  reset() {
    this.root.visible = false;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(this.size);
    for (const g of [this.body, this.torso, this.head, this.armL, this.armR, this.foreL, this.foreR, this.handL, this.handR, this.legL, this.legR, this.shinL, this.shinR]) g.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.body.scale.set(1, 1, 1);
    this.torso.position.set(0, 2.0, 0);
    this.head.position.set(0, 1.9, 0);
    this.head.scale.setScalar(this.headScale);
    this.legL.position.set(-0.48, 2.0, 0);
    this.legR.position.set(0.48, 2.0, 0);
    this.armL.position.set(-1.38, 1.66, 0);
    this.armR.position.set(1.38, 1.66, 0);
    this.armL.rotation.z = -0.07;
    this.armR.rotation.z = 0.07;
    this.handL.scale.setScalar(1);
    this.handR.scale.setScalar(1);
    this.hands("relaxed");
    this.wind = 0.18;
    this.sideWind = 0.02;
    if (this.shadow) this.shadow.visible = true;
    for (const k in this.props) this.props[k].visible = false;
    this.face("calm");
  }

  show(x: number, z: number, ry = 0, y = 0) {
    this.root.visible = true;
    this.root.position.set(x, y, z);
    this.root.rotation.y = ry;
    if (this.shadow) this.shadow.visible = y < 0.3;
    return this;
  }

  face(mood: Mood, o: Partial<FaceOpts> & { t?: number } = {}) {
    const blink = o.blink ?? (o.t !== undefined && (o.t + this.blinkPhase) % 3.4 < 0.12);
    const { t: _t, ...rest } = o;
    this.faceMat.map = faceTex(mood, this.faceOpts({ ...rest, blink }));
    return this;
  }

  hands(pose: Hands, which: "L" | "R" | "both" = "both") {
    const curl = { relaxed: 0.35, open: 0.04, fist: 1.45, offer: 0.22, point: 1.4, grab: 0.9 }[pose];
    for (const k of which === "both" ? (["L", "R"] as const) : [which]) {
      const f = this.fingers[k];
      for (let i = 0; i < 4; i++) {
        const c = pose === "point" && i === (k === "L" ? 3 : 0) ? 0.05 : curl + (pose === "relaxed" ? i * 0.05 : 0);
        f[i * 2].rotation.x = -c * 0.85;
        f[i * 2 + 1].rotation.x = -c * 0.9;
        f[i * 2].rotation.z = pose === "open" || pose === "offer" ? (i - 1.5) * 0.07 : 0;
      }
      const side = k === "L" ? -1 : 1;
      f[8].rotation.set(pose === "fist" || pose === "grab" ? -0.8 : 0, 0, -side * (pose === "fist" ? 0.1 : pose === "offer" || pose === "open" ? 0.75 : 0.45));
    }
    return this;
  }

  /** Let the cloth and hair move. Call after posing. */
  animate(t: number) {
    const ph = this.blinkPhase * 3;
    this.cape?.update(t, this.wind, this.sideWind, 0.05 + this.wind * 0.22, ph);
    this.tails.forEach((f, i) => f.update(t * 1.15, Math.min(1.35, this.wind * 1.6 + 0.08 + i * 0.05), this.sideWind * 2 + (i ? -0.04 : 0.06), 0.09 + this.wind * 0.26, ph + i * 2.1));
    this.coatTails.forEach((f, i) => f.update(t, this.wind * 0.8, this.sideWind * (i ? 1 : -1) * 0.4, 0.03 + this.wind * 0.18, ph + i));
    this.ribbons.forEach((f, i) => f.update(t * 1.3, this.wind * 0.9 + 0.05, this.sideWind, 0.04 + this.wind * 0.3, ph + i * 1.7));
    return this;
  }

  /** World position of a point on the body. */
  at(part: THREE.Object3D, x = 0, y = 0, z = 0) {
    this.root.updateWorldMatrix(true, true);
    return part.localToWorld(new THREE.Vector3(x, y, z));
  }
  headPos(y = FACE_Y) { return this.at(this.head, 0, y, 0); }
  handPos(which: "L" | "R" = "R") { return this.at(which === "L" ? this.handL : this.handR, 0, -0.15, 0); }
}
