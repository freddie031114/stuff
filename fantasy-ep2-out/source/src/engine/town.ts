// The village: cobbled square, fountain, timber houses, a church with a tall spire, fair stalls and
// lanterns; plus the night rooftop and the training yard.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { group, canvasTex, rng, clamp, cyl, ball, cone } from "./kit";
import { toy, matte, block, ground, paint } from "./look";
import { halo, soft } from "./fx";

/** Merge static meshes that share a material: a few draw calls instead of thousands. */
export function bake(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const bins = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.userData.keep) return;
    let p: THREE.Object3D | null = m.parent;
    while (p && p !== root) { if (p.userData.keep) return; p = p.parent; }
    const key = m.material.uuid + (m.castShadow ? "c" : "") + (m.receiveShadow ? "r" : "") + m.renderOrder;
    let b = bins.get(key);
    if (!b) bins.set(key, (b = { mat: m.material, cast: m.castShadow, receive: m.receiveShadow, geos: [] }));
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {};
    b.geos.push(g);
    gone.push(m);
  });
  for (const m of gone) m.removeFromParent();
  for (const b of bins.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(b.geos)!, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    root.add(mesh);
  }
  return root;
}

function cobbles(g: CanvasRenderingContext2D, px: number) {
  const r = rng(61);
  g.fillStyle = "#5d5046"; g.fillRect(0, 0, px, px);
  const tones = ["#b9a68e", "#a8957f", "#c6b49b", "#98877a", "#b2a18f", "#cdbb9f"];
  const c = px / 2;
  // rings of stones around the middle of the square
  for (let radius = 0, ring = 0; radius < px * 0.75; ring++) {
    const h = 30 + r() * 8;
    const count = Math.max(1, Math.floor((2 * Math.PI * (radius + h / 2)) / 44));
    const off = r() * 6.28;
    for (let i = 0; i < count; i++) {
      const a0 = off + (i / count) * Math.PI * 2 + 0.004, a1 = off + ((i + 1) / count) * Math.PI * 2 - 2.6 / (radius + h);
      const j = () => (r() - 0.5) * 3;
      g.fillStyle = tones[Math.floor(r() * tones.length)];
      g.beginPath();
      const p = (rad: number, a: number): [number, number] => [c + Math.cos(a) * rad + j(), c + Math.sin(a) * rad + j()];
      g.moveTo(...p(radius + 3, a0));
      g.lineTo(...p(radius + 3, (a0 + a1) / 2));
      g.lineTo(...p(radius + 3, a1));
      g.lineTo(...p(radius + h - 2, a1));
      g.lineTo(...p(radius + h - 2, (a0 + a1) / 2));
      g.lineTo(...p(radius + h - 2, a0));
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(255,245,225,0.3)"; g.lineWidth = 2.5; g.stroke();
    }
    radius += h + 2;
  }
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(40,28,20,0.16)" : "rgba(255,248,232,0.13)";
    g.fillRect(r() * px, r() * px, 2 + r() * 3, 2 + r() * 3);
  }
  for (let i = 0; i < 140; i++) {
    const x = r() * px, y = r() * px, s = 30 + r() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, r() < 0.6 ? "rgba(60,42,30,0.14)" : "rgba(255,238,205,0.12)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
}

function shingleMat(color: string) {
  return paint(256, 256, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    const r = rng(color.length * 31 + color.charCodeAt(2));
    for (let row = 0; row < 9; row++) for (let i = -1; i < 9; i++) {
      const x = i * 32 + (row % 2) * 16, y = row * 30;
      g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${0.04 + r() * 0.12})`;
      g.beginPath(); g.roundRect(x + 1, y, 30, 36, [0, 0, 12, 12]); g.fill();
      g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 2, y + 34); g.quadraticCurveTo(x + 16, y + 42, x + 30, y + 34); g.stroke();
    }
  });
}

/** A gabled roof: ridge along x, width w, depth d, height h. */
function roof(parent: THREE.Object3D, w: number, d: number, h: number, y: number, color: string, wall: string) {
  const slope = Math.hypot(d / 2 + 0.5, h);
  const m = shingleMat(color);
  for (const s of [-1, 1]) {
    const geo = new THREE.BoxGeometry(w + 0.9, 0.28, slope + 0.1);
    const uv = geo.attributes.uv as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, uv.getX(i) * (w / 3.2), uv.getY(i) * (slope / 3.2));
    (m.map as THREE.Texture).wrapS = (m.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
    const panel = new THREE.Mesh(geo, m);
    panel.position.set(0, y + h / 2 + 0.05, s * (d / 4 + 0.24));
    panel.rotation.x = s * Math.atan2(h, d / 2 + 0.5);
    panel.castShadow = panel.receiveShadow = true;
    parent.add(panel);
  }
  block(parent, w + 1.0, 0.26, 0.4, toy("#4a2f22"), 0, y + h + 0.14, 0, 0.1);
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, h); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w - 0.06, bevelEnabled: false });
  gable.translate(0, 0, -(w - 0.06) / 2);
  gable.rotateY(Math.PI / 2);
  const gm = new THREE.Mesh(gable, toy(wall));
  gm.position.y = y;
  gm.castShadow = gm.receiveShadow = true;
  parent.add(gm);
}

export type Lit = { window: THREE.MeshBasicMaterial; strings: THREE.MeshBasicMaterial[]; glows: THREE.Sprite[][] };

function arched(w: number, h: number, depth: number, m: THREE.Material) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

function house(parent: THREE.Object3D, lit: Lit, x: number, z: number, ry: number, w: number, h: number, wall: string, roofColor: string, seed: number) {
  const r = rng(seed);
  const g = group(parent, x, 0, z);
  g.rotation.y = ry;
  const d = 5.2;
  const beam = toy("#5a3a26"), frame = toy("#6b462c"), stone = toy("#948578");
  block(g, w + 0.3, 1.1, d + 0.3, stone, 0, 0.55, 0, 0.12);
  block(g, w, h, d, toy(wall), 0, h / 2 + 0.5, 0, 0.08);
  const F = d / 2 + 0.04;
  for (const y of [1.15, h * 0.52 + 0.5, h + 0.42]) block(g, w + 0.16, 0.22, 0.14, beam, 0, y, F, 0.04, false);
  for (let i = 0; i <= 3; i++) block(g, 0.22, h - 0.2, 0.14, beam, -w / 2 + 0.11 + (i / 3) * (w - 0.22), h / 2 + 0.55, F, 0.04, false);
  for (let i = 0; i < 3; i++) if (r() < 0.75) {
    const b = block(g, 0.16, Math.hypot(w / 3, h * 0.46), 0.1, beam, -w / 3 + (i * w) / 3, h * 0.76 + 0.5, F - 0.01, 0.03, false);
    b.rotation.z = (r() < 0.5 ? 1 : -1) * Math.atan2(w / 3, h * 0.46);
  }
  const win = (wx: number, wy: number) => {
    block(g, 1.16, 1.36, 0.12, frame, wx, wy, F + 0.06, 0.05, false);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.12), lit.window);
    pane.position.set(wx, wy, F + 0.13); pane.userData.keep = false; g.add(pane);
    block(g, 0.08, 1.14, 0.06, frame, wx, wy, F + 0.14, 0.02, false);
    block(g, 0.94, 0.08, 0.06, frame, wx, wy, F + 0.14, 0.02, false);
    block(g, 1.34, 0.16, 0.34, stone, wx, wy - 0.74, F + 0.12, 0.05, false);
    if (r() < 0.55) {
      block(g, 1.2, 0.24, 0.3, toy("#7a4a2c"), wx, wy - 0.96, F + 0.14, 0.06, false);
      for (let k = 0; k < 5; k++) ball(g, 0.17, toy(["#e2574c", "#f0b23a", "#d96fa0"][k % 3]), wx - 0.44 + k * 0.22, wy - 0.78 + r() * 0.08, F + 0.18, 8, false);
    }
    for (const s of [-1, 1]) block(g, 0.42, 1.3, 0.1, toy(roofColor), wx + s * 0.84, wy, F + 0.04, 0.05, false);
  };
  const n = w > 7.5 ? 3 : 2;
  for (let i = 0; i < n; i++) win(-w / 2 + (w / n) * (i + 0.5), h * 0.74 + 0.5);
  const door = arched(1.6, 2.7, 0.14, toy("#6a3f24"));
  door.position.set(-w / 4, 0.3, F); g.add(door);
  const surround = arched(1.96, 2.92, 0.08, stone);
  surround.position.set(-w / 4, 0.3, F - 0.02); g.add(surround);
  ball(g, 0.09, toy("#e8c25a"), -w / 4 + 0.45, 1.55, F + 0.18, 8, false);
  win(w / 4, 2.3);
  roof(g, w, d, 2.6 + r() * 1.2, h + 0.5, roofColor, wall);
  block(g, 0.8, 2.2, 0.8, toy("#8d6a5a"), w / 4, h + 2.6, -0.8, 0.08);
  block(g, 1.0, 0.26, 1.0, stone, w / 4, h + 3.75, -0.8, 0.06);
}

function church(parent: THREE.Object3D, lit: Lit, x: number, z: number) {
  const g = group(parent, x, 0, z);
  const stone = toy("#c9bba6"), trim = toy("#8f8072"), dark = toy("#4a3b34");
  block(g, 12, 10, 9, stone, 0, 5, -5, 0.15);
  const nave = group(g, 0, 0, -5); nave.rotation.y = Math.PI / 2;
  roof(nave, 9, 12, 5, 10, "#3d5a7a", "#c9bba6");
  block(g, 6.4, 19, 6.4, stone, 0, 9.5, 0, 0.2);
  for (const y of [0.4, 9.6, 14.6, 19.1]) block(g, 6.9, 0.45, 6.9, trim, 0, y, 0, 0.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(g, 0.9, 19.6, 0.9, trim, sx * 3.1, 9.8, sz * 3.1, 0.12);
  const door = arched(2.6, 4.4, 0.2, toy("#5a341f")); door.position.set(0, 0, 3.2); g.add(door);
  const sur = arched(3.2, 4.85, 0.1, trim); sur.position.set(0, 0, 3.16); g.add(sur);
  const rose = new THREE.Mesh(new THREE.CircleGeometry(1.15, 28), lit.window); rose.position.set(0, 7.4, 3.25); g.add(rose);
  const rring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.18, 8, 32), trim); rring.position.set(0, 7.4, 3.27); g.add(rring);
  for (let i = 0; i < 4; i++) { const s = block(g, 0.1, 2.3, 0.06, trim, 0, 7.4, 3.29, 0.02, false); s.rotation.z = (i * Math.PI) / 4; }
  for (const sx of [-1.4, 1.4]) { const w = arched(0.9, 2.4, 0.12, lit.window); w.position.set(sx, 10.6, 3.14); g.add(w); }
  const clock = new THREE.Mesh(new THREE.CircleGeometry(1.5, 36), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (c) => {
    c.fillStyle = "#f6ead2"; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill();
    c.strokeStyle = "#5b4030"; c.lineWidth = 10; c.beginPath(); c.arc(128, 128, 120, 0, 7); c.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; c.lineWidth = i % 3 ? 5 : 10; c.beginPath(); c.moveTo(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96); c.lineTo(128 + Math.sin(a) * 110, 128 - Math.cos(a) * 110); c.stroke(); }
    c.lineCap = "round"; c.lineWidth = 9; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 52); c.stroke();
    c.lineWidth = 12; c.beginPath(); c.moveTo(128, 128); c.lineTo(176, 156); c.stroke();
  }), color: "#d8cdb8" }));
  clock.position.set(0, 16.9, 3.27); clock.userData.keep = true; g.add(clock);
  const cr = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.2, 8, 40), trim); cr.position.set(0, 16.9, 3.28); g.add(cr);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.3, 10.5, 8), shingleMat("#3d5a7a")); spire.position.set(0, 24.5, 0); spire.rotation.y = Math.PI / 8; spire.castShadow = true; g.add(spire);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cone(g, 0.6, 2.4, toy("#3d5a7a"), sx * 3.1, 20.8, sz * 3.1, 8);
  cyl(g, 0.09, 0.09, 1.8, dark, 0, 30.4, 0, 8);
  ball(g, 0.34, toy("#e8c25a", { emissive: "#402c08" }), 0, 31.3, 0, 12);
}

export class Town {
  root = new THREE.Group();
  lit: Lit;
  private fair = new THREE.Group();
  private day = new THREE.Group();
  private water: THREE.Mesh;
  private jets: THREE.Mesh[] = [];
  private cracks: THREE.Mesh[] = [];
  stall = new THREE.Group();
  private stallBase = new THREE.Vector3(8.6, 0, -6.5);

  constructor(parent: THREE.Object3D) {
    this.lit = { window: new THREE.MeshBasicMaterial({ color: "#35485c" }), strings: [], glows: [] };
    const s = group(this.root);
    ground(s, 70, 2048, (g) => cobbles(g, 2048));
    const far = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), matte("#7b6e5c"));
    far.rotation.x = -Math.PI / 2; far.position.y = -0.05; far.receiveShadow = true; this.root.add(far);
    church(s, this.lit, 2.5, -34);
    const walls = ["#f1e2c2", "#e9c9a0", "#d9e0df", "#f3d6bd", "#e3d3e0"], roofs = ["#a8412f", "#2f6d70", "#b5602c", "#7a4358", "#46628c"];
    const spots: [number, number, number, number, number][] = [
      [-19, -27, 0.3, 8.5, 7], [-9.5, -30, 0.06, 7, 8], [14, -30, -0.08, 8, 7.4], [23, -25, -0.45, 8.5, 6.6],
      [-23, -15, 1.15, 8, 7.2], [-24, -4, 1.5, 7, 6.4], [-23, 7, 1.75, 8.5, 7], [23, -13, -1.2, 8, 7.6],
      [24, -2, -1.55, 7.5, 6.8], [23, 9, -1.85, 8.5, 7.2], [-15, 24, 2.7, 8, 7], [0, 27, 3.14, 9, 7.4], [15, 24, -2.7, 8, 6.8],
    ];
    spots.forEach(([x, z, ry, w, h], i) => house(s, this.lit, x, z, ry, w, h, walls[i % 5], roofs[(i * 3) % 5], 100 + i));
    // far ridges
    const r = rng(23);
    for (const [dist, color, hh] of [[140, "#5f7394", 34], [200, "#7d93b4", 52]] as const) {
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + r() * 0.2;
        const m = new THREE.Mesh(new THREE.ConeGeometry(28 + r() * 26, hh * (0.6 + r() * 0.8), 5), matte(color));
        m.position.set(Math.sin(a) * dist, 2, -Math.cos(a) * dist); m.rotation.y = r() * 3; s.add(m);
      }
    }
    // trees
    const tree = (x: number, z: number, size: number, hue: number) => {
      const t = group(s, x, 0, z);
      cyl(t, 0.34 * size, 0.55 * size, 3.4 * size, toy("#6b4630"), 0, 1.7 * size, 0, 8);
      const cols = [["#e2862f", "#cf5a26", "#eaa63a"], ["#7fa63e", "#5f8a34", "#b3bb45"], ["#c8402c", "#a82f26", "#e0602e"]][hue % 3];
      const rr = rng(Math.round(x * 7 + z * 3) + 500);
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry((0.8 + rr() * 0.75) * size, 1), toy(cols[i % 3], { flat: true }));
        m.position.set((rr() - 0.5) * 3.3 * size, (4.0 + rr() * 2.4) * size, (rr() - 0.5) * 3.0 * size);
        m.rotation.set(rr() * 3, rr() * 3, rr() * 3); m.castShadow = true; t.add(m);
      }
    };
    tree(-14.5, -18, 1.25, 0); tree(17.5, -18, 1.3, 2); tree(-16, 13, 1.2, 1); tree(16.5, 14, 1.25, 0); tree(-5.5, -25, 0.9, 1);
    // barrels, crates and sacks by the walls
    const prop = (x: number, z: number, kind: number) => {
      if (kind === 0) { cyl(s, 0.7, 0.62, 1.5, toy("#8a5a32"), x, 0.75, z, 14); for (const y of [0.3, 1.2]) cyl(s, 0.74, 0.74, 0.12, toy("#3d3a3c"), x, y, z, 16); }
      else if (kind === 1) { block(s, 1.3, 1.1, 1.3, toy("#a9753f"), x, 0.55, z, 0.08); block(s, 1.36, 0.14, 1.36, toy("#7c5128"), x, 0.55, z, 0.05); }
      else { const m = ball(s, 0.68, toy("#c9b083"), x, 0.52, z, 14); m.scale.set(1, 0.82, 1); cone(s, 0.2, 0.34, toy("#b59a6c"), x, 1.18, z, 8); }
    };
    [[-13, -21], [-11.8, -20.5], [12.5, -22], [18, -8], [-18, -10], [-18.5, 3], [18.5, 5], [13.6, -20.6]].forEach(([x, z], i) => prop(x, z, i % 3));

    // fountain
    const f = group(s, -6.6, 0, -8);
    const stone = toy("#b9ac9c"), trim = toy("#8f8274");
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, seg = block(f, 2.62, 1.0, 0.56, stone, Math.sin(a) * 3.05, 0.5, Math.cos(a) * 3.05, 0.12);
      seg.rotation.y = a;
      const lip = block(f, 2.8, 0.22, 0.8, trim, Math.sin(a) * 3.05, 1.08, Math.cos(a) * 3.05, 0.08);
      lip.rotation.y = a;
    }
    cyl(f, 0.55, 0.75, 2.9, stone, 0, 1.45, 0, 12);
    cyl(f, 1.5, 0.7, 0.46, trim, 0, 2.9, 0, 16);
    cyl(f, 0.3, 0.42, 1.3, stone, 0, 3.7, 0, 10);
    cyl(f, 0.8, 0.36, 0.34, trim, 0, 4.4, 0, 14);
    ball(f, 0.34, stone, 0, 4.85, 0, 12);
    const wt = canvasTex(256, 256, (g) => {
      g.fillStyle = "#3d8db0"; g.fillRect(0, 0, 256, 256);
      const rr = rng(8);
      for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(215,245,255,${0.18 + rr() * 0.4})`; g.lineWidth = 2 + rr() * 3; const x = rr() * 256, y = rr() * 256; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y - 7, x + 28, y); g.stroke(); }
    });
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2, 2);
    this.water = new THREE.Mesh(new THREE.CircleGeometry(2.85, 32), new THREE.MeshLambertMaterial({ map: wt, transparent: true, opacity: 0.92, emissive: "#0c2a3a" }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(-6.6, 0.86, -8); this.water.receiveShadow = true; this.root.add(this.water);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.sin(a) * 1.3, 3.1, Math.cos(a) * 1.3), new THREE.Vector3(Math.sin(a) * 2.2, 3.5, Math.cos(a) * 2.2), new THREE.Vector3(Math.sin(a) * 2.45, 0.95, Math.cos(a) * 2.45));
      const jet = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.055, 5), new THREE.MeshBasicMaterial({ color: "#cdeeff", transparent: true, opacity: 0.55, depthWrite: false }));
      jet.position.set(-6.6, 0, -8); this.jets.push(jet); this.root.add(jet);
    }

    // market stalls (the near one can be smashed)
    const stall = (parent2: THREE.Object3D, x: number, z: number, ry: number, c1: string, c2: string, goods: number) => {
      const g = group(parent2, x, 0, z);
      g.rotation.y = ry;
      const wood = toy("#8b5c34");
      for (const sx of [-1.9, 1.9]) for (const sz of [-0.9, 0.9]) block(g, 0.2, sz > 0 ? 3.6 : 4.3, 0.2, wood, sx, (sz > 0 ? 3.6 : 4.3) / 2, sz, 0.04);
      block(g, 4.1, 0.24, 1.9, wood, 0, 1.5, 0, 0.06);
      block(g, 4.0, 1.2, 0.14, toy("#a06c3e"), 0, 0.82, 0.86, 0.04);
      const stripes = canvasTex(256, 64, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? c2 : c1; c.fillRect(i * 32, 0, 32, 64); } });
      const awn = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 2.7), toy("#ffffff", { map: stripes }));
      awn.position.set(0, 3.98, 0.02); awn.rotation.x = 0.27; awn.castShadow = true; g.add(awn);
      for (let i = 0; i < 9; i++) { const tab = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12, Math.PI, Math.PI), toy(i % 2 ? c2 : c1, { side: THREE.DoubleSide })); tab.position.set(-2.05 + i * 0.51, 3.57, 1.34); g.add(tab); }
      const rr = rng(goods * 13 + 2);
      const fruit = [["#d8362c", "#e95a3a"], ["#f09a2a", "#e8b838"], ["#8fb83a", "#b9cc4c"]][goods % 3];
      for (let k = 0; k < 3; k++) {
        block(g, 1.1, 0.34, 1.1, toy("#75492a"), -1.3 + k * 1.3, 1.78, 0.1, 0.05);
        for (let i = 0; i < 9; i++) ball(g, 0.2, toy(fruit[(i + k) % 2]), -1.3 + k * 1.3 + (i % 3 - 1) * 0.3 + rr() * 0.05, 2.02 + rr() * 0.12, 0.1 + (Math.floor(i / 3) - 1) * 0.3, 10);
      }
      return g;
    };
    stall(s, 12.5, -14, -0.5, "#2f8a86", "#f2ead8", 1);
    stall(s, -14, -3, 1.35, "#c8473a", "#f2ead8", 2);
    stall(s, -12.5, 9, 1.9, "#8456a8", "#f2ead8", 0);
    this.stall.userData.keep = true;
    stall(this.stall, 0, 0, 0, "#c8473a", "#f2ead8", 0);
    this.stall.position.copy(this.stallBase);
    this.stall.rotation.y = -0.55;
    this.root.add(this.stall);

    // bunting across the square
    const bunting = (a: THREE.Vector3, b: THREE.Vector3, parent2: THREE.Object3D) => {
      const cols = ["#d8462f", "#f0b32e", "#2f8a86", "#e9ddc4", "#7d55a0"];
      const n = Math.floor(a.distanceTo(b) / 0.9);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * 1.8;
        const flag = new THREE.Mesh(new THREE.CircleGeometry(0.42, 3, -Math.PI / 2), toy(cols[i % 5], { side: THREE.DoubleSide }));
        flag.position.copy(p).add(new THREE.Vector3(0, -0.3, 0)); flag.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2; parent2.add(flag);
      }
      const curve = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -3.6, 0)), b);
      parent2.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.04, 4), toy("#5a4636")));
    };
    bunting(new THREE.Vector3(-20, 9.5, -16), new THREE.Vector3(19, 9, -20), s);
    bunting(new THREE.Vector3(-21, 8.5, 2), new THREE.Vector3(-4, 11, -28), s);
    bunting(new THREE.Vector3(21, 9, 1), new THREE.Vector3(9, 11, -28), s);

    // lantern strings for the fair: six groups that can go out one by one
    const strings: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(-18, 8.2, -15), new THREE.Vector3(0, 8.8, -22)], [new THREE.Vector3(0, 8.8, -22), new THREE.Vector3(18, 8, -16)],
      [new THREE.Vector3(-17, 7.6, -5), new THREE.Vector3(-2, 8.4, -14)], [new THREE.Vector3(17, 7.8, -4), new THREE.Vector3(3, 8.6, -15)],
      [new THREE.Vector3(-18, 7.4, 6), new THREE.Vector3(-9, 7.6, -9)], [new THREE.Vector3(18, 7.4, 6), new THREE.Vector3(10, 7.2, -8)],
    ];
    strings.forEach(([a, b], k) => {
      const m = new THREE.MeshBasicMaterial({ color: "#ffc061" });
      this.lit.strings.push(m);
      const glows: THREE.Sprite[] = [];
      const curve = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -3.4, 0)), b);
      this.fair.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.035, 4), toy("#2a2024")));
      for (let i = 1; i < 11; i++) {
        const p = curve.getPoint(i / 11);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), m);
        bulb.position.set(p.x, p.y - 0.34, p.z); bulb.scale.y = 1.25; bulb.userData.keep = true; this.fair.add(bulb);
        const cap = cyl(this.fair, 0.13, 0.13, 0.12, toy("#3a2a26"), p.x, p.y - 0.04, p.z, 8, false);
        void cap;
        if (i % 2) { const h = halo(this.fair, "#ffb050", 2.4, 0.42); h.position.set(p.x, p.y - 0.34, p.z); glows.push(h); }
      }
      this.lit.glows[k] = glows;
    });
    // pumpkins, jack-o-lanterns and hay for the harvest
    const pumpkin = (x: number, z: number, size: number, face: boolean, ry = 0) => {
      const g = group(this.fair, x, 0, z); g.rotation.y = ry;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const lobe = ball(g, 0.52 * size, toy("#e8761f"), Math.sin(a) * 0.3 * size, 0.46 * size, Math.cos(a) * 0.3 * size, 14);
        lobe.scale.set(0.95, 0.9, 0.95);
      }
      cyl(g, 0.07 * size, 0.12 * size, 0.34 * size, toy("#5f7a2e"), 0, 0.98 * size, 0, 7);
      if (face) {
        const fm = new THREE.MeshBasicMaterial({ color: "#ffd45e" }); fm.color.multiplyScalar(2.2);
        for (const s2 of [-1, 1]) { const eye = new THREE.Mesh(new THREE.CircleGeometry(0.12 * size, 3, Math.PI / 2), fm); eye.position.set(s2 * 0.24 * size, 0.6 * size, 0.83 * size); g.add(eye); }
        const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.34 * size, 5, Math.PI, Math.PI), fm); mouth.position.set(0, 0.38 * size, 0.84 * size); mouth.scale.y = 0.55; g.add(mouth);
      }
    };
    pumpkin(-9, -5, 1.1, true, 0.5); pumpkin(-10.2, -6, 0.8, false); pumpkin(6, -10, 1.0, true, -0.4); pumpkin(11, -5, 1.2, true, -0.8); pumpkin(12.3, -5.8, 0.8, false);
    pumpkin(-3.5, -15, 1.3, true, 0.2); pumpkin(4.5, -16, 0.9, false); pumpkin(-12, 2, 1.0, true, 1.2); pumpkin(12, 3, 1.0, true, -1.2);
    for (const [x, z, ry] of [[-11, -7.5, 0.6], [13, -8.5, -0.6], [6.8, -17, 0.2], [-13, 5, 1.3]] as const) {
      const bale = block(this.fair, 2.4, 1.3, 1.4, toy("#d9ac48"), x, 0.65, z, 0.3); bale.rotation.y = ry;
      for (const k of [-0.6, 0.6]) { const band = block(this.fair, 0.1, 1.36, 1.46, toy("#8a5a2a"), x + Math.cos(ry) * k, 0.65, z - Math.sin(ry) * k, 0.03); band.rotation.y = ry; }
    }
    stall(this.fair, 5.2, -18.5, -0.15, "#e0922f", "#f2ead8", 1);
    stall(this.fair, -10.5, -17, 0.45, "#2f8a86", "#f2ead8", 0);
    this.root.add(this.fair);
    this.root.add(this.day);
    bake(s);
    bake(this.fair);
    bake(this.stall);

    // cracks that open under a hard landing
    const crack = canvasTex(512, 512, (g) => {
      const rr = rng(44);
      g.strokeStyle = "rgba(20,10,8,0.92)"; g.lineCap = "round";
      for (let i = 0; i < 11; i++) {
        let x = 256, y = 256, a = (i / 11) * 6.283 + rr() * 0.4;
        for (let k = 0; k < 7; k++) {
          const nx = x + Math.cos(a) * (18 + rr() * 30), ny = y + Math.sin(a) * (18 + rr() * 30);
          g.lineWidth = 9 - k * 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          if (rr() < 0.4) { g.lineWidth = 3; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(a + 1) * 30, ny + Math.sin(a + 1) * 30); g.stroke(); }
          x = nx; y = ny; a += (rr() - 0.5) * 1.1;
        }
      }
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: crack, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.04; this.cracks.push(m); this.root.add(m);
    }
    parent.add(this.root);
  }

  /** fair: decorations up. lights: how many lantern strings are lit (0 to 6). windows: glow colour. */
  set(t: number, o: { fair?: boolean; lights?: number; windows?: "day" | "warm" | "off"; stall?: boolean } = {}) {
    this.fair.visible = !!o.fair;
    this.stall.visible = o.stall !== false;
    this.stall.position.copy(this.stallBase);
    const lights = o.lights ?? (o.fair ? 6 : 0);
    this.lit.strings.forEach((m, k) => {
      const on = k < lights;
      m.color.set(on ? "#ffc061" : "#2a2228");
      if (on) m.color.multiplyScalar(2.6 + Math.sin(t * 7 + k * 2) * 0.25);
      for (const g of this.lit.glows[k]) g.visible = on;
    });
    const w = o.windows ?? (o.fair ? "warm" : "day");
    this.lit.window.color.set(w === "warm" ? "#ffb85a" : w === "day" ? "#4f6f8c" : "#0c1013");
    if (w === "warm") this.lit.window.color.multiplyScalar(1.7);
    const tex = (this.water.material as THREE.MeshLambertMaterial).map!;
    tex.offset.set((t * 0.04) % 1, (t * 0.025) % 1);
    this.jets.forEach((j, i) => (j.scale.y = 1 + Math.sin(t * 9 + i) * 0.03));
    this.cracks.forEach((c) => (c.visible = false));
  }

  crack(i: number, x: number, z: number, size = 1, spin = 0) {
    const c = this.cracks[i % this.cracks.length];
    c.visible = true;
    c.position.set(x, 0.04 + i * 0.003, z);
    c.rotation.z = spin;
    c.scale.setScalar(size);
  }
}

/** The rooftop where the two of them sit at night, the town asleep below. */
export class Roof {
  root = new THREE.Group();
  constructor(parent: THREE.Object3D) {
    const s = group(this.root);
    const lit: Lit = { window: new THREE.MeshBasicMaterial({ color: "#ffb85a" }), strings: [], glows: [] };
    lit.window.color.multiplyScalar(1.5);
    // the roof they sit on: a wide shallow deck of shingles with a ridge behind
    const m = shingleMat("#3d4f72");
    (m.map as THREE.Texture).wrapS = (m.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
    (m.map as THREE.Texture).repeat.set(5, 5);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(17, 0.6, 15), m);
    deck.position.set(0, -0.32, 0); deck.receiveShadow = true; s.add(deck);
    for (const x of [-8.7, 8.7]) block(s, 0.6, 0.5, 15.2, toy("#4a2f22"), x, -0.02, 0, 0.14);
    block(s, 17.6, 0.5, 0.6, toy("#4a2f22"), 0, -0.02, 7.6, 0.14);
    block(s, 17.6, 0.7, 0.7, toy("#4a2f22"), 0, 0.05, -7.7, 0.2);
    block(s, 16.8, 9, 14.6, toy("#d9c6a4"), 0, -5.2, 0, 0.2);
    block(s, 2.0, 3.4, 2.0, toy("#8d6a5a"), 5.8, 1.5, -5.4, 0.12);
    block(s, 2.4, 0.4, 2.4, toy("#948578"), 5.8, 3.3, -5.4, 0.1);
    // the town below
    const r = rng(77);
    const walls = ["#b9a98e", "#a8917a", "#9aa4a8", "#b89c8a"], roofs = ["#6a3a34", "#2f4d58", "#70462e", "#4a3352"];
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = 22 + r() * 62;
      const x = Math.sin(a) * d, z = -Math.cos(a) * d;
      if (z > 12 && Math.abs(x) < 14) continue;
      const g = group(s, x, -11 - r() * 3, z); g.rotation.y = r() * 3;
      const w = 5 + r() * 3, h = 4 + r() * 3;
      block(g, w, h, 4.6, toy(walls[i % 4]), 0, h / 2, 0, 0.1, false);
      roof(g, w, 4.6, 2.2 + r(), h, roofs[i % 4], walls[i % 4]);
      for (let k = 0; k < 4; k++) if (r() < 0.55) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), lit.window);
        p.position.set(-w / 2 + 0.9 + r() * (w - 1.8), 1 + r() * (h - 1.6), 2.33); g.add(p);
      }
    }
    church(s, lit, -13, -55);
    s.children[s.children.length - 1].position.y = -12;
    const base = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), matte("#1a1c2c"));
    base.rotation.x = -Math.PI / 2; base.position.y = -14; this.root.add(base);
    for (const [dist, color, hh] of [[130, "#1c2850", 40], [190, "#2a3a6c", 60]] as const) for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + r() * 0.2;
      const c = new THREE.Mesh(new THREE.ConeGeometry(30 + r() * 26, hh * (0.6 + r() * 0.7), 5), matte(color));
      c.position.set(Math.sin(a) * dist, -10, -Math.cos(a) * dist); s.add(c);
    }
    bake(s);
    parent.add(this.root);
  }
}

function grass(g: CanvasRenderingContext2D, px: number) {
  const r = rng(31);
  g.fillStyle = "#7d8f3f"; g.fillRect(0, 0, px, px);
  for (let i = 0; i < 240; i++) {
    const x = r() * px, y = r() * px, s = 40 + r() * 130;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, ["rgba(150,160,60,0.5)", "rgba(80,110,45,0.45)", "rgba(190,150,70,0.4)"][i % 3]); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  const c = px / 2;
  const ring = g.createRadialGradient(c, c, 40, c, c, px * 0.1);
  ring.addColorStop(0, "#b8915f"); ring.addColorStop(0.8, "#a9835a"); ring.addColorStop(1, "rgba(150,120,70,0)");
  g.fillStyle = ring; g.beginPath(); g.arc(c, c, px * 0.1, 0, 7); g.fill();
  for (let i = 0; i < 9000; i++) {
    const x = r() * px, y = r() * px, inRing = Math.hypot(x - c, y - c) < px * 0.085;
    g.strokeStyle = inRing ? "rgba(90,62,36,0.35)" : ["#a2b04c", "#5f7a30", "#b9a94e"][i % 3];
    g.lineWidth = inRing ? 3 : 2.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 7, y - (inRing ? 2 : 6 + r() * 7)); g.stroke();
  }
}

/** The training yard. */
export class Yard {
  root = new THREE.Group();
  constructor(parent: THREE.Object3D) {
    const s = group(this.root);
    ground(s, 70, 2048, (g) => grass(g, 2048));
    const far = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), matte("#66733a"));
    far.rotation.x = -Math.PI / 2; far.position.y = -0.05; this.root.add(far);
    const wood = toy("#8b5c34"), dark = toy("#6b4428");
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2, x = Math.sin(a) * 19, z = Math.cos(a) * 19;
      if (z > 9 && Math.abs(x) < 9) continue;
      cyl(s, 0.22, 0.26, 2.3, wood, x, 1.15, z, 7);
      const rail = block(s, 1.75, 0.18, 0.14, dark, x, 1.6, z, 0.04); rail.rotation.y = a;
      const rail2 = block(s, 1.75, 0.18, 0.14, dark, x, 0.9, z, 0.04); rail2.rotation.y = a;
    }
    const dummy = (x: number, z: number) => {
      cyl(s, 0.24, 0.3, 4.4, dark, x, 2.2, z, 8);
      block(s, 2.8, 0.28, 0.28, dark, x, 3.5, z, 0.08);
      const sack = ball(s, 0.85, toy("#d4b46a"), x, 3.1, z, 14); sack.scale.set(0.9, 1.25, 0.8);
      ball(s, 0.55, toy("#d4b46a"), x, 4.55, z, 12);
      for (const y of [2.5, 3.6]) cyl(s, 0.74, 0.74, 0.1, toy("#8a3a2a"), x, y, z, 16);
    };
    dummy(-9, -8); dummy(10, -6); dummy(8, -13);
    for (let i = 0; i < 5; i++) { const st = cyl(s, 0.1, 0.1, 4.6, wood, -12 + i * 0.6, 2.2, -10 + i * 0.1, 8); st.rotation.z = -0.22; }
    block(s, 4, 0.3, 0.3, dark, -10.8, 1.8, -10.4, 0.08);
    const r = rng(52);
    const tree = (x: number, z: number, size: number) => {
      cyl(s, 0.4 * size, 0.62 * size, 4 * size, toy("#5e3e2a"), x, 2 * size, z, 8);
      const cols = ["#d9772c", "#b9a63a", "#8f9e3a", "#c9502a"];
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry((0.9 + r() * 0.8) * size, 1), toy(cols[i % 4], { flat: true }));
        m.position.set(x + (r() - 0.5) * 3.8 * size, (4.6 + r() * 3) * size, z + (r() - 0.5) * 3.4 * size); m.rotation.set(r() * 3, r() * 3, 0); m.castShadow = true; s.add(m);
      }
    };
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + r() * 0.2, d = 24 + r() * 10;
      if (Math.cos(a) * d > 14 && Math.abs(Math.sin(a) * d) < 12) continue;
      tree(Math.sin(a) * d, Math.cos(a) * d, 1.0 + r() * 0.5);
    }
    const lit: Lit = { window: new THREE.MeshBasicMaterial({ color: "#8a6a52" }), strings: [], glows: [] };
    church(s, lit, 9, -52);
    for (const [dist, color, hh] of [[130, "#a86a62", 36], [200, "#c48a78", 56]] as const) for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + r() * 0.2;
      const c = new THREE.Mesh(new THREE.ConeGeometry(28 + r() * 28, hh * (0.6 + r() * 0.7), 5), matte(color));
      c.position.set(Math.sin(a) * dist, 0, -Math.cos(a) * dist); s.add(c);
    }
    bake(s);
    parent.add(this.root);
  }
}

export function fogSheet(parent: THREE.Object3D, color: string, count = 26, seed = 14) {
  const r = rng(seed);
  const items: { s: THREE.Sprite; x: number; z: number; ph: number; size: number }[] = [];
  const g = group(parent);
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color, transparent: true, opacity: 0.2, depthWrite: false }));
    g.add(s);
    items.push({ s, x: (r() - 0.5) * 36, z: (r() - 0.5) * 30, ph: r() * 6.28, size: 4 + r() * 7 });
  }
  return {
    group: g,
    show(t: number, cx: number, cz: number, opacity = 0.2) {
      g.visible = opacity > 0.01;
      for (const it of items) {
        it.s.position.set(cx + it.x + Math.sin(t * 0.3 + it.ph) * 2, 0.5 + Math.sin(it.ph) * 0.3, cz + it.z + Math.cos(t * 0.23 + it.ph) * 1.5);
        it.s.scale.set(it.size * 1.8, it.size * 0.42, 1);
        (it.s.material as THREE.SpriteMaterial).opacity = opacity * clamp(0.7 + Math.sin(t * 0.7 + it.ph) * 0.3);
      }
    },
  };
}
