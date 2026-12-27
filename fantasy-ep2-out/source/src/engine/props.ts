// Small things the second episode turns on: silver scissors, two birthday cakes, a child's drawing, a note,
// the newborns and the blanket, candles, and the furniture they sit on.
import * as THREE from "three";
import { canvasTex, group, rng, clamp, cyl, ball } from "./kit";
import { toy, cloth, block, paint } from "./look";
import { halo } from "./fx";
import { faceTex, Mood } from "./face";
import { strand } from "./rig";
import { shadowMaterial } from "./shadows";

const silver = () => toy("#e6edf5", { emissive: "#343b45" });

/** Dressmaker's scissors. open: the angle between the blades in radians. They lie in the XZ plane, points to -x. */
export class Scissors {
  root = new THREE.Group();
  private halves: THREE.Group[] = [];
  private glint: THREE.Sprite;
  constructor(parent: THREE.Object3D) {
    const m = silver();
    for (const s of [-1, 1]) {
      const half = group(this.root);
      const blade = new THREE.Shape();
      blade.moveTo(-1.55, 0); blade.lineTo(0.05, -0.02); blade.lineTo(0.05, 0.16); blade.lineTo(-0.2, 0.16); blade.closePath();
      const geo = new THREE.ExtrudeGeometry(blade, { depth: 0.06, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const b = new THREE.Mesh(geo, m);
      b.scale.z = s; b.position.y = s * 0.035; b.castShadow = true;
      half.add(b);
      const shank = block(half, 0.62, 0.09, 0.11, m, 0.3, s * 0.035, s * 0.09, 0.03);
      shank.rotation.y = -s * 0.22;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 10, 24), m);
      ring.rotation.x = Math.PI / 2; ring.scale.set(1.18, 0.92, 1);
      ring.position.set(0.82, s * 0.035, s * 0.3); ring.castShadow = true;
      half.add(ring);
      this.halves.push(half);
    }
    ball(this.root, 0.075, toy("#b9c2cf", { emissive: "#20252c" }), 0, 0.09, 0, 12);
    this.glint = halo(this.root, "#ffffff", 0.7, 0);
    this.glint.position.set(-0.55, 0.2, 0);
    parent.add(this.root);
  }
  set(open: number, glint = 0) {
    this.halves[0].rotation.y = open / 2;
    this.halves[1].rotation.y = -open / 2;
    (this.glint.material as THREE.SpriteMaterial).opacity = clamp(glint);
    this.glint.scale.setScalar(0.4 + 1.3 * clamp(glint));
  }
}

/** A small candle flame that breathes. */
export class Flame {
  root = new THREE.Group();
  private core: THREE.Mesh;
  private glow: THREE.Sprite;
  constructor(parent: THREE.Object3D, size = 1, private ph = 0) {
    const m = new THREE.MeshBasicMaterial({ color: "#ffd47a", fog: false });
    m.color.multiplyScalar(3);
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.075 * size, 10, 8), m);
    this.core.scale.y = 1.9;
    this.core.position.y = 0.11 * size;
    this.root.add(this.core);
    this.glow = halo(this.root, "#ffae4a", 1.1 * size, 0.7);
    this.glow.position.y = 0.13 * size;
    parent.add(this.root);
  }
  update(t: number, lit = 1) {
    this.root.visible = lit > 0.02;
    const f = 1 + Math.sin(t * 17 + this.ph) * 0.12 + Math.sin(t * 29 + this.ph * 3) * 0.08;
    this.core.scale.set(f * lit, 1.9 * f * lit, f * lit);
    (this.glow.material as THREE.SpriteMaterial).opacity = 0.62 * f * lit;
  }
}

/** A little iced cake on a plate, with candles. */
export class Cake {
  root = new THREE.Group();
  private flames: Flame[] = [];
  private cake: THREE.Group;
  constructor(parent: THREE.Object3D, candles = 5, icing = "#f4a6b4") {
    const plate = cyl(this.root, 0.95, 0.78, 0.08, toy("#e9eef2"), 0, 0.04, 0, 48);
    plate.receiveShadow = true;
    // a well, a blue line and a raised lip, so that an empty plate seen from above does not read as a blank disc
    const lay = (geo: THREE.BufferGeometry, color: string, y: number) => {
      const m = new THREE.Mesh(geo, toy(color));
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
      this.root.add(m);
    };
    lay(new THREE.CircleGeometry(0.68, 56), "#cfd8e4", 0.0815);
    lay(new THREE.RingGeometry(0.79, 0.835, 56), "#5f7fb4", 0.082);
    lay(new THREE.TorusGeometry(0.915, 0.035, 10, 56), "#f6f8fa", 0.085);
    this.cake = group(this.root);
    cyl(this.cake, 0.64, 0.66, 0.5, toy("#c98a4a"), 0, 0.33, 0, 28);
    cyl(this.cake, 0.665, 0.665, 0.12, toy(icing), 0, 0.6, 0, 28);
    const r = rng(9);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const drip = block(this.cake, 0.14, 0.12 + r() * 0.2, 0.08, toy(icing), Math.sin(a) * 0.65, 0.52 - r() * 0.04, Math.cos(a) * 0.65, 0.05);
      drip.rotation.y = a;
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.4;
      ball(this.cake, 0.075, toy("#c4314a"), Math.sin(a) * 0.47, 0.7, Math.cos(a) * 0.47, 10);
    }
    for (let i = 0; i < candles; i++) {
      const a = (i / candles) * Math.PI * 2;
      const x = candles > 1 ? Math.sin(a) * 0.24 : 0, z = candles > 1 ? Math.cos(a) * 0.24 : 0;
      cyl(this.cake, 0.038, 0.038, 0.36, toy(i % 2 ? "#7ab6e8" : "#f7e08a"), x, 0.82, z, 8);
      const f = new Flame(this.cake, 0.8, i * 2.1);
      f.root.position.set(x, 1.0, z);
      this.flames.push(f);
    }
    parent.add(this.root);
  }
  /** lit 0..1; gone: only the empty plate is left */
  set(t: number, lit = 1, gone = false) {
    this.cake.visible = !gone;
    for (const f of this.flames) f.update(t, lit);
    return this;
  }
}

/** The drawing left under the plate, in a child's crayon. */
export function drawingTexture() {
  return canvasTex(1024, 768, (g) => {
    const r = rng(33);
    g.fillStyle = "#efe4cc"; g.fillRect(0, 0, 1024, 768);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? "120,96,60" : "255,250,236"},0.08)`;
      g.fillRect(r() * 1024, r() * 768, 3, 3);
    }
    const crayon = (pts: number[], color: string, w = 11) => {
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = color; g.globalAlpha = 0.55; g.lineWidth = w * (0.6 + r() * 0.5); g.lineCap = "round"; g.lineJoin = "round";
        g.beginPath(); g.moveTo(pts[0] + (r() - 0.5) * 7, pts[1] + (r() - 0.5) * 7);
        for (let i = 2; i < pts.length; i += 2) {
          const mx = (pts[i - 2] + pts[i]) / 2 + (r() - 0.5) * 12, my = (pts[i - 1] + pts[i + 1]) / 2 + (r() - 0.5) * 12;
          g.quadraticCurveTo(mx, my, pts[i] + (r() - 0.5) * 7, pts[i + 1] + (r() - 0.5) * 7);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    const ring = (x: number, y: number, rx: number, ry: number, color: string, w = 10) => {
      const pts: number[] = [];
      for (let i = 0; i <= 14; i++) pts.push(x + Math.cos((i / 14) * 6.3) * rx, y + Math.sin((i / 14) * 6.3) * ry);
      crayon(pts, color, w);
    };
    // ground
    crayon([30, 660, 300, 668, 640, 656, 1000, 664], "#4f8a3a", 16);
    // the house, with a window and a door
    crayon([110, 660, 112, 340, 560, 344, 556, 658], "#8a4a2a", 13);
    crayon([80, 350, 332, 150, 594, 352], "#b5432f", 16);
    crayon([360, 410, 500, 412, 498, 540, 362, 538, 360, 410], "#3a5aa0", 10);
    crayon([430, 412, 431, 538], "#3a5aa0", 7); crayon([361, 474, 499, 476], "#3a5aa0", 7);
    crayon([170, 658, 172, 480, 262, 478, 264, 656], "#6a3a20", 11);
    // inside the window: the woman and the little boy
    ring(404, 462, 22, 24, "#4a2c1e"); crayon([404, 486, 382, 536, 428, 534, 404, 486], "#7b5275", 9);
    ring(466, 486, 17, 18, "#4a2c1e", 8); crayon([466, 504, 466, 534], "#2f7a70", 9);
    // outside, very tall, looking in: all black, two green eyes
    for (let k = 0; k < 5; k++) crayon([668 + k * 7, 656, 686 + k * 4, 420, 684 + k * 3, 190], "#141016", 14);
    crayon([656, 660, 690, 540, 738, 660], "#141016", 13);
    crayon([690, 300, 596, 392, 566, 452], "#141016", 10);
    crayon([700, 300, 770, 420, 776, 470], "#141016", 10);
    ring(690, 150, 44, 46, "#141016", 14);
    for (let k = 0; k < 4; k++) ring(690, 150, 12 + k * 9, 12 + k * 9, "#141016", 12);
    for (const x of [674, 706]) { g.fillStyle = "#4dd68a"; g.beginPath(); g.arc(x, 150, 9, 0, 7); g.fill(); }
    // sun, a little anxious
    ring(900, 110, 56, 56, "#e8a020", 13);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; crayon([900 + Math.cos(a) * 76, 110 + Math.sin(a) * 76, 900 + Math.cos(a) * 112, 110 + Math.sin(a) * 112], "#e8a020", 9); }
  });
}

/** Soren's note, in a quick slanted hand. reveal writes it on, 0 to 1. */
export class Note {
  root = new THREE.Group();
  private tex: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private shown = -1;
  constructor(parent: THREE.Object3D, private lines: string[]) {
    this.tex = canvasTex(1024, 768, () => {});
    this.canvas = this.tex.image as HTMLCanvasElement;
    const m = new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, color: "#e9e2d2" });
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4, 2, 1), m);
    const p = paper.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.01) p.setZ(i, 0.12); // the fold
    paper.geometry.computeVertexNormals();
    this.root.add(paper);
    parent.add(this.root);
    this.write(1);
  }
  write(reveal: number) {
    const k = Math.round(clamp(reveal) * 60) / 60;
    if (k === this.shown) return;
    this.shown = k;
    const g = this.canvas.getContext("2d")!;
    const r = rng(12);
    g.fillStyle = "#f3ead6"; g.fillRect(0, 0, 1024, 768);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "130,108,76" : "255,252,240"},0.09)`; g.fillRect(r() * 1024, r() * 768, 3, 3); }
    g.strokeStyle = "rgba(120,100,70,0.35)"; g.lineWidth = 4; g.beginPath(); g.moveTo(512, 0); g.lineTo(512, 768); g.stroke();
    g.fillStyle = "#1c1720"; g.textBaseline = "alphabetic";
    const total = this.lines.reduce((n, l) => n + l.length, 0);
    let left = k * total;
    this.lines.forEach((l, i) => {
      const last = i === this.lines.length - 1;
      g.font = `700 ${last ? 92 : 118}px Caveat`;
      const part = l.slice(0, Math.max(0, Math.round(left)));
      left -= l.length;
      const x = last ? 640 : 86 + (i % 2) * 22;
      g.save(); g.translate(x, 170 + i * 160); g.rotate(-0.025); g.fillText(part, 0, 0); g.restore();
    });
    this.tex.needsUpdate = true;
  }
}

/** A swaddled newborn, lying on its back: head toward +x, heels toward -x. Built so two look exactly alike. */
export class Baby {
  root = new THREE.Group();
  private head: THREE.Group;
  private face: THREE.Mesh;
  private faceMat: THREE.MeshBasicMaterial;
  private headParts: THREE.Mesh[] = [];
  private handParts: THREE.Mesh[] = [];
  private bodyParts: THREE.Mesh[] = [];
  private noseMesh: THREE.Mesh;
  private skins = new Map<THREE.Mesh, THREE.Material>();
  private dark: THREE.ShaderMaterial;
  /** not breathing: grey-blue skin */
  private chill = toy("#aab6c4");
  private eyes: THREE.Sprite[] = [];
  private eyeCores: THREE.Mesh[] = [];
  private hands: THREE.Group[] = [];

  constructor(parent: THREE.Object3D, seed = 1) {
    const skin = toy("#f1c3a1"), wrap = cloth("#eadfc6"), band = cloth("#c9b48e");
    this.dark = shadowMaterial("#07060d", "#2a7a5c", 0.07, 3.2, 2.2);
    const add = (list: THREE.Mesh[], m: THREE.Mesh) => { list.push(m); this.skins.set(m, m.material as THREE.Material); return m; };
    // the swaddle: a bundle that narrows to the feet
    const bundle = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.72, 8, 20), wrap);
    bundle.rotation.z = Math.PI / 2; bundle.position.set(-0.12, 0.34, 0); bundle.scale.set(0.82, 1, 1.02); bundle.castShadow = true;
    this.root.add(bundle); add(this.bodyParts, bundle);
    for (const [x, sc] of [[0.12, 1.0], [-0.36, 0.93]] as const) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.415 * sc, 0.05, 8, 28), band);
      t.rotation.y = Math.PI / 2 + 0.25; t.position.set(x, 0.34, 0); t.scale.set(1, 0.84, 1);
      this.root.add(t); add(this.bodyParts, t);
    }
    // bare heels poking out of the bottom of the bundle
    for (const s of [-1, 1]) add(this.bodyParts, block(this.root, 0.26, 0.17, 0.19, skin, -0.98, 0.24, s * 0.12, 0.075));
    // head
    this.head = group(this.root, 0.72, 0.44, 0);
    add(this.headParts, block(this.head, 0.78, 0.66, 0.8, skin, 0, 0, 0, 0.3));
    for (const s of [-1, 1]) add(this.headParts, block(this.head, 0.12, 0.16, 0.09, skin, -0.05, 0.02, s * 0.42, 0.04));
    this.faceMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: "#f6f0ee" });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), this.faceMat);
    this.face.rotation.order = "YXZ";
    this.face.rotation.set(-Math.PI / 2, -Math.PI / 2, 0);
    this.face.position.set(0, 0.337, 0);
    this.face.renderOrder = 2;
    this.head.add(this.face);
    this.noseMesh = add(this.headParts, block(this.head, 0.075, 0.06, 0.075, toy("#e8b394"), -0.06, 0.345, 0, 0.03));
    // a few wisps of dark hair
    const r = rng(seed * 7 + 2);
    const hair = toy("#4a2c1e");
    for (let i = 0; i < 9; i++) {
      const h = new THREE.Mesh(strand(new THREE.Vector3(0.34, 0.12 + r() * 0.2, (r() - 0.5) * 0.5), new THREE.Vector3(0.8, 0.5 + r() * 0.3, (r() - 0.5)), 0.22 + r() * 0.12, 0.06, new THREE.Vector3(0.2, -0.5, (r() - 0.5) * 0.6), 4, 4), hair);
      this.head.add(h); add(this.headParts, h);
    }
    // tiny hands on top of the wrap
    for (const s of [-1, 1]) {
      const hand = group(this.root, 0.22, 0.72, s * 0.24);
      add(this.handParts, block(hand, 0.19, 0.12, 0.17, skin, 0, 0, 0, 0.055));
      for (let i = 0; i < 3; i++) add(this.handParts, block(hand, 0.1, 0.06, 0.045, skin, 0.12, 0.0, -0.055 + i * 0.055, 0.022));
      this.hands.push(hand);
    }
    // the eyes of a shadow: two green points
    for (const s of [-1, 1]) {
      const cm = new THREE.MeshBasicMaterial({ color: "#8dffc8", fog: false });
      cm.color.multiplyScalar(3);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), cm);
      core.position.set(0.04, 0.38, s * 0.17); core.scale.set(0.55, 0.45, 1.1);
      this.head.add(core); this.eyeCores.push(core);
      const e = halo(this.head, "#4dffb0", 0.34, 0.75);
      e.position.set(0.04, 0.42, s * 0.17);
      this.eyes.push(e);
    }
    parent.add(this.root);
    this.set(0);
  }

  /**
   * shadow: which parts are still darkness. eyes: how far the shadow's eyes are open (0 to 1).
   * mood and open drive the face; kick waves the hands.
   */
  set(t: number, o: { mood?: Mood; open?: number; shadow?: { body?: boolean; head?: boolean; face?: boolean; hands?: boolean; nose?: boolean }; eyes?: number; kick?: number; cold?: boolean } = {}) {
    const s = o.shadow ?? {};
    for (const m of this.bodyParts) m.material = s.body ? this.dark : this.skins.get(m)!;
    for (const m of this.headParts) m.material = s.head ? this.dark : this.skins.get(m)!;
    for (const m of this.handParts) m.material = s.hands ? this.dark : this.skins.get(m)!;
    this.noseMesh.visible = !s.nose;
    // nose: false on a dark head gives it a nose of its own before the rest of the face
    if (s.nose === false) this.noseMesh.material = this.skins.get(this.noseMesh)!;
    this.dark.uniforms.uTime.value = t;
    this.face.visible = !s.face;
    if (o.cold) for (const m of [...this.headParts, ...this.handParts]) if (m === this.noseMesh || this.skins.get(m) === this.skins.get(this.headParts[0])) m.material = this.chill;
    this.faceMat.map = faceTex(o.cold ? "closed" : o.mood ?? "asleep", { iris: "#27a06c", brow: "#a8826a", open: o.open ?? 0, blush: o.cold ? 0 : 1 });
    const eyes = clamp(o.eyes ?? 0);
    this.eyeCores.forEach((c) => { c.visible = eyes > 0.02; c.scale.set(0.55, 0.45 * eyes, 1.1); });
    this.eyes.forEach((e) => { e.visible = eyes > 0.02; (e.material as THREE.SpriteMaterial).opacity = 0.9 * eyes; });
    const kick = o.kick ?? 0;
    this.hands.forEach((h, i) => { h.position.y = 0.72 + Math.max(0, Math.sin(t * 9 + i * 2.6)) * 0.16 * kick; h.rotation.x = Math.sin(t * 7 + i) * 0.4 * kick; });
    return this;
  }
}

/** A rumpled blanket, striped. */
export function blanket(parent: THREE.Object3D, w = 5.2, d = 3.4, color = "#9c4450") {
  const tex = canvasTex(512, 512, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, 512, 512);
    g.fillStyle = "#e4cfa6"; for (const y of [40, 70, 442, 472]) g.fillRect(0, y, 512, 12);
    const r = rng(5);
    for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},0.07)`; g.fillRect(r() * 512, r() * 512, 5, 3); }
  });
  const geo = new THREE.PlaneGeometry(w, d, 40, 28);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const edge = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    p.setY(i, (Math.sin(x * 2.7 + z * 1.3) * 0.045 + Math.sin(z * 4.1 - x * 1.7) * 0.03) * clamp(edge * 1.6) - (edge > 0.9 ? (edge - 0.9) * 1.2 : 0));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, toy("#ffffff", { map: tex, side: THREE.DoubleSide, rim: false }));
  m.receiveShadow = true; m.castShadow = true;
  parent.add(m);
  return m;
}

/** A plank table: top surface at height h. */
export function table(parent: THREE.Object3D, w: number, d: number, h: number) {
  const g = group(parent);
  const top = paint(512, 256, (c) => {
    const r = rng(8);
    for (let i = 0; i < 5; i++) {
      c.fillStyle = ["#a8713f", "#9d683a", "#b27a46", "#a06c3c", "#ad7542"][i];
      c.fillRect(0, i * 51.2, 512, 51.2);
      c.strokeStyle = "rgba(60,34,16,0.55)"; c.lineWidth = 3; c.beginPath(); c.moveTo(0, i * 51.2); c.lineTo(512, i * 51.2); c.stroke();
      for (let k = 0; k < 16; k++) { c.strokeStyle = "rgba(80,48,24,0.22)"; c.lineWidth = 1 + r() * 2; const y = i * 51.2 + 6 + r() * 40, x = r() * 512; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 40, y + 4, x + 70, y - 4, x + 120, y); c.stroke(); }
    }
  });
  block(g, w, 0.26, d, top, 0, h - 0.13, 0, 0.07);
  const leg = toy("#7a4d2a");
  for (const x of [-1, 1]) for (const z of [-1, 1]) block(g, 0.34, h - 0.2, 0.34, leg, x * (w / 2 - 0.45), (h - 0.2) / 2, z * (d / 2 - 0.4), 0.08);
  for (const z of [-1, 1]) block(g, w - 0.9, 0.34, 0.12, leg, 0, h - 0.42, z * (d / 2 - 0.4), 0.04);
  return g;
}

/** A ladder-back chair. Its front faces +z. */
export function chair(parent: THREE.Object3D, x: number, z: number, ry = 0) {
  const g = group(parent, x, 0, z);
  g.rotation.y = ry;
  const wood = toy("#8b5a32"), seat = toy("#a9743f");
  block(g, 1.7, 0.2, 1.4, seat, 0, 1.02, 0, 0.07);
  for (const sx of [-0.72, 0.72]) {
    block(g, 0.18, 1.0, 0.18, wood, sx, 0.5, 0.56, 0.05);
    block(g, 0.18, 3.0, 0.18, wood, sx, 1.5, -0.62, 0.05);
  }
  for (const y of [2.0, 2.45, 2.9]) block(g, 1.6, 0.24, 0.1, wood, 0, y, -0.62, 0.05);
  return g;
}
