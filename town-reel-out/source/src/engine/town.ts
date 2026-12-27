// The town square: clock tower with a real bell, rope and clock hands, snowy houses and pines,
// string lights, lamp posts and two distant towns.
import * as THREE from "three";
import { group, canvasTex, rng, box, cyl, ball, cone, basic, glow, clamp } from "./kit";
import { toy, matte, block, ground } from "./look";

export const ROPE_X = 2.4;
export const ROPE_Z = -7.4;
export const BELL: [number, number, number] = [0, 19.6, -10.7];
export const CLOCK: [number, number, number] = [0, 14.0, -9.25];

/** Basic (unlit) colour pushed above 1 so the camera pass gives it a halo. Cached: shots call this every frame. */
const brights = new Map<string, THREE.MeshBasicMaterial>();
export function bright(color: string, k = 2.6) {
  const key = color + "|" + k;
  let m = brights.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    m.color.multiplyScalar(k);
    brights.set(key, m);
  }
  return m;
}

const bricks = new Map<string, THREE.Texture>();
export function brickTex(rx: number, ry: number, base = "#a4513f") {
  const key = `${rx},${ry},${base}`;
  let t = bricks.get(key);
  if (!t) {
    t = canvasTex(256, 256, (g) => {
      g.fillStyle = "#d8c3ab"; g.fillRect(0, 0, 256, 256);
      const r = rng(61), c = new THREE.Color(base), hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl, THREE.SRGBColorSpace);
      for (let row = 0; row < 8; row++) {
        for (let i = -1; i < 5; i++) {
          const x = i * 64 + (row % 2 ? 32 : 0), y = row * 32;
          const k = new THREE.Color().setHSL(hsl.h + (r() - 0.5) * 0.02, hsl.s, clamp(hsl.l + (r() - 0.5) * 0.12), THREE.SRGBColorSpace);
          g.fillStyle = "#" + k.getHexString(THREE.SRGBColorSpace);
          g.beginPath(); g.roundRect(x + 3, y + 3, 58, 26, 5); g.fill();
          g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x + 6, y + 5, 52, 4);
        }
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    bricks.set(key, t);
  }
  return t;
}

function brickBox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number) {
  const tex = brickTex(Math.round(w / 2.2), Math.round(h / 2.2));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toy("#ffffff", { map: tex, rim: false }));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

const snow = () => toy("#f4f7ff", { rim: true });

export function bellShape(parent: THREE.Object3D, s = 1) {
  const g = group(parent);
  g.scale.setScalar(s);
  const pts = [[0.02, 0], [0.5, -0.04], [0.82, -0.34], [0.94, -1.0], [1.08, -1.62], [1.36, -2.04], [1.74, -2.3], [1.78, -2.46], [1.6, -2.5], [1.42, -2.3]].map(([x, y]) => new THREE.Vector2(x, y));
  const gold = toy("#e2a52e", { emissive: "#5a3600", ei: 0.55, side: THREE.DoubleSide });
  const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), gold);
  bell.castShadow = true;
  g.add(bell);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.11, 10, 40), toy("#f6c851", { emissive: "#6a4300", ei: 0.6 }));
  lip.rotation.x = Math.PI / 2; lip.position.y = -2.42; g.add(lip);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.06, 8, 32), toy("#b87d1c"));
  band.rotation.x = Math.PI / 2; band.position.y = -0.62; g.add(band);
  ball(g, 0.34, toy("#6b4a1c"), 0, -2.3, 0, 14);
  cyl(g, 0.07, 0.07, 1.8, toy("#6b4a1c"), 0, -1.3, 0, 8);
  box(g, 0.5, 0.5, 0.5, toy("#5c3b2a"), 0, 0.2, 0, 0.14);
  return g;
}

export type Tower = {
  g: THREE.Group; bell: THREE.Group; rope: THREE.Group;
  setTime: (h: number, m: number, s?: number) => void;
  /** swing the bell: angle in radians */
  swing: (a: number) => void;
};

export function clockTower(parent: THREE.Object3D): Tower {
  const g = group(parent, 0, 0, -12);
  const stone = toy("#c9bfb2"), trim = toy("#e9dfcd"), wood = toy("#6d4330");
  // plinth and door
  block(g, 9.4, 2.3, 7.0, stone, 0, 1.15, 0, 0.2);
  block(g, 9.9, 0.42, 7.5, trim, 0, 2.5, 0, 0.14);
  block(g, 10.1, 0.24, 7.7, snow(), 0, 2.82, 0, 0.12);
  block(g, 2.3, 2.0, 0.2, wood, 2.7, 1.0, 3.52, 0.1);
  ball(g, 0.12, toy("#f2c14e"), 3.4, 1.0, 3.68, 10);
  // shaft and clock storey
  brickBox(g, 6.6, 9.0, 5.2, 0, 7.4, 0);
  for (const x of [-3.3, 3.3]) block(g, 0.55, 14.2, 0.55, trim, x, 9.7, 2.6, 0.12);
  block(g, 7.3, 0.5, 5.9, trim, 0, 12.0, 0, 0.14);
  brickBox(g, 6.6, 4.3, 5.2, 0, 14.35, 0);
  block(g, 7.7, 0.55, 6.3, trim, 0, 16.75, 0, 0.14);
  block(g, 7.9, 0.2, 6.5, snow(), 0, 17.1, 0, 0.1);
  for (const x of [-1.6, 1.6]) for (const y of [5.4, 8.8]) {
    block(g, 1.15, 1.75, 0.18, trim, x, y, 2.62, 0.3);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.4), bright("#ffc766", 1.5));
    w.position.set(x, y, 2.73); g.add(w);
    block(g, 0.08, 1.42, 0.05, trim, x, y, 2.75, 0.02, false);
  }
  // clock face
  const face = canvasTex(512, 512, (c) => {
    c.fillStyle = "#3a2a22"; c.beginPath(); c.arc(256, 256, 255, 0, 7); c.fill();
    c.fillStyle = "#fff6df"; c.beginPath(); c.arc(256, 256, 232, 0, 7); c.fill();
    c.fillStyle = "#2a1c14"; c.font = "900 58px Nunito, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; c.fillText(String(i), 256 + Math.sin(a) * 180, 258 - Math.cos(a) * 180); }
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, r0 = i % 5 ? 218 : 212;
      c.strokeStyle = "#2a1c14"; c.lineWidth = i % 5 ? 3 : 7;
      c.beginPath(); c.moveTo(256 + Math.sin(a) * r0, 256 - Math.cos(a) * r0); c.lineTo(256 + Math.sin(a) * 230, 256 - Math.cos(a) * 230); c.stroke();
    }
  });
  const fz = CLOCK[2] + 12;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.2, 12, 48), toy("#d9a441", { emissive: "#402c00" }));
  ring.position.set(0, CLOCK[1], fz); g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 48), new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.05, 1.02, 0.96) }));
  disc.position.set(0, CLOCK[1], fz); g.add(disc);
  const hand = (len: number, w: number, color: string, z: number) => {
    const pivot = group(g, 0, CLOCK[1], fz + z);
    block(pivot, w, len, 0.06, basic(color), 0, len / 2 - 0.2, 0, 0.03, false);
    return pivot;
  };
  const hh = hand(1.25, 0.2, "#1c120c", 0.06), mm = hand(1.85, 0.13, "#1c120c", 0.1), ss = hand(1.9, 0.05, "#d8362f", 0.14);
  ball(g, 0.17, toy("#d9a441"), 0, CLOCK[1], fz + 0.14, 12);
  const setTime = (h: number, m: number, s = 0) => {
    ss.rotation.z = -(s / 60) * Math.PI * 2;
    mm.rotation.z = -((m + s / 60) / 60) * Math.PI * 2;
    hh.rotation.z = -(((h % 12) + m / 60) / 12) * Math.PI * 2;
  };
  setTime(11, 59, 0);
  // belfry
  for (const x of [-3.05, 3.05]) for (const z of [-2.3, 2.3]) {
    brickBox(g, 1.05, 5.3, 1.05, x, 19.85, z);
    block(g, 1.35, 0.32, 1.35, trim, x, 22.35, z, 0.1);
  }
  block(g, 6.4, 5.4, 0.3, matte("#3a2432"), 0, 19.85, -2.55, 0.05);
  block(g, 7.6, 0.9, 6.2, trim, 0, 22.95, 0, 0.16);
  block(g, 7.8, 0.22, 6.4, snow(), 0, 23.5, 0, 0.11);
  block(g, 5.2, 0.45, 0.55, wood, 0, 22.3, BELL[2] + 12, 0.12);
  const bellPivot = group(g, 0, BELL[1] + 2.3, BELL[2] + 12);
  bellShape(bellPivot, 1).position.y = -0.1;
  // roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.7, 6.4, 4), toy("#2f6d74"));
  roof.rotation.y = Math.PI / 4; roof.position.set(0, 26.8, 0); roof.castShadow = true; g.add(roof);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.0, 3.4, 4), snow());
  cap.rotation.y = Math.PI / 4; cap.position.set(0, 28.36, 0); g.add(cap);
  cyl(g, 0.09, 0.09, 1.8, toy("#d9a441"), 0, 30.6, 0, 8);
  ball(g, 0.34, toy("#f2c14e", { emissive: "#553a00" }), 0, 31.6, 0, 14);
  // the arm the rope hangs from, and the rope with its knots
  block(g, 0.5, 0.5, 3.2, wood, ROPE_X, 22.3, ROPE_Z + 12 - 1.45, 0.12);
  const rope = group(g, ROPE_X, 22.1, ROPE_Z + 12);
  const hemp = toy("#d8b06a"), knot = toy("#c39a55");
  cyl(rope, 0.13, 0.13, 21.3, hemp, 0, -10.65, 0, 10);
  for (let y = 1.6; y < 21; y += 1.35) {
    const k = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.085, 8, 14), knot);
    k.rotation.x = Math.PI / 2 + 0.18; k.position.y = -y; rope.add(k);
  }
  ball(rope, 0.3, knot, 0, -21.4, 0, 12);
  return { g, bell: bellPivot, rope, setTime, swing: (a) => (bellPivot.rotation.z = a) };
}

export type Cottage = { g: THREE.Group; windows: THREE.Mesh[] };
export function cottage(parent: THREE.Object3D, x: number, z: number, o: { w?: number; h?: number; d?: number; wall?: string; roof?: string; ry?: number; lit?: THREE.Material } = {}): Cottage {
  const { w = 7.5, h = 5.6, d = 6, wall = "#c4705a", roof = "#57425f", ry = 0 } = o;
  const g = group(parent, x, 0, z);
  g.rotation.y = ry;
  block(g, w, h, d, toy(wall, { rim: false }), 0, h / 2, 0, 0.24);
  const gable = (extra: number, depth: number, rise: number, m: THREE.Material, y: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 - extra, 0); s.lineTo(0, rise); s.lineTo(w / 2 + extra, 0); s.closePath();
    const r = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 2 }), m);
    r.position.set(0, y, -depth / 2); r.castShadow = true; r.receiveShadow = true; g.add(r);
    return r;
  };
  gable(0.55, d + 0.6, h * 0.5, toy(roof), h);
  gable(0.3, d + 0.75, h * 0.34, snow(), h + h * 0.19);
  block(g, 0.85, 2.0, 0.85, toy("#8a4a44"), w * 0.27, h + h * 0.36, -d * 0.12, 0.08);
  block(g, 1.0, 0.24, 1.0, snow(), w * 0.27, h + h * 0.36 + 1.08, -d * 0.12, 0.08);
  const lit = o.lit ?? bright("#ffc46a", 1.55);
  const windows: THREE.Mesh[] = [];
  const cols = w >= 6.5 ? [-w * 0.29, w * 0.29] : [0];
  for (const y of [h * 0.73, h * 0.3]) for (const wx of cols) {
    if (y < h * 0.5 && wx > 0 && w >= 6.5) continue;
    block(g, 1.6, 1.6, 0.2, toy("#f1e9da"), wx, y, d / 2 + 0.02, 0.08, false);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 1.26), lit);
    win.position.set(wx, y, d / 2 + 0.14); g.add(win); windows.push(win);
    block(g, 0.1, 1.3, 0.06, toy("#f1e9da"), wx, y, d / 2 + 0.16, 0.02, false);
    block(g, 1.3, 0.1, 0.06, toy("#f1e9da"), wx, y, d / 2 + 0.16, 0.02, false);
    block(g, 1.8, 0.22, 0.45, snow(), wx, y - 0.88, d / 2 + 0.2, 0.1, false);
  }
  const door = w >= 6.5 ? w * 0.29 : 0;
  if (w >= 6.5) {
    block(g, 1.7, 2.7, 0.22, toy("#7a3f38"), door, 1.35, d / 2 + 0.04, 0.1, false);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.13, 8, 20), toy("#2f7a4a"));
    wreath.position.set(door, 1.85, d / 2 + 0.24); g.add(wreath);
    ball(g, 0.1, toy("#e0453f"), door, 1.5, d / 2 + 0.34, 8, false);
    ball(g, 0.11, toy("#f2c14e"), door + 0.6, 1.25, d / 2 + 0.2, 8, false);
  }
  return { g, windows };
}

export function pine(parent: THREE.Object3D, x: number, z: number, s = 1, snowy = true) {
  const g = group(parent, x, 0, z);
  g.scale.setScalar(s);
  cyl(g, 0.3, 0.4, 1.2, toy("#6a4332"), 0, 0.6, 0, 8);
  const leaf = toy("#2e6652");
  for (const [y, r, h] of [[2.2, 2.0, 2.4], [3.5, 1.6, 2.2], [4.7, 1.15, 2.0]]) {
    cone(g, r, h, leaf, 0, y, 0, 10);
    if (snowy) cone(g, r * 0.62, h * 0.5, snow(), 0, y + h * 0.27, 0, 10);
  }
  return g;
}

export function lampPost(parent: THREE.Object3D, x: number, z: number, on = true) {
  const g = group(parent, x, 0, z);
  const iron = toy("#2c3050");
  cyl(g, 0.34, 0.42, 0.4, iron, 0, 0.2, 0, 12);
  cyl(g, 0.13, 0.17, 5.6, iron, 0, 3.0, 0, 10);
  block(g, 0.86, 0.14, 0.86, iron, 0, 5.86, 0, 0.05);
  const bulb = block(g, 0.6, 0.72, 0.6, on ? bright("#ffd27a", 2.4) : toy("#8a8f9e"), 0, 6.3, 0, 0.14, false);
  cone(g, 0.66, 0.5, iron, 0, 6.92, 0, 4).rotation.y = Math.PI / 4;
  block(g, 0.8, 0.16, 0.8, snow(), 0, 7.14, 0, 0.07, false);
  const halo = glow(g, 3.4, "#ffc468", on ? 0.55 : 0);
  halo.position.set(0, 6.3, 0);
  return { g, bulb, halo };
}

/** Sagging cable of coloured bulbs between two points. */
export function stringLights(parent: THREE.Object3D, a: [number, number, number], b: [number, number, number], n = 16, sag = 1.2) {
  const cols = ["#ffd166", "#ff7a7a", "#7ad7ff", "#9cff9a"];
  const pa = new THREE.Vector3(...a), pb = new THREE.Vector3(...b);
  const at = (k: number) => { const p = pa.clone().lerp(pb, k); p.y -= Math.sin(Math.PI * k) * sag; return p; };
  const line: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) line.push(at(i / 24));
  const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: "#1a1c2c" }));
  const g = group(parent);
  g.add(wire);
  const geo = new THREE.SphereGeometry(0.14, 8, 6);
  const meshes = cols.map((c) => new THREE.InstancedMesh<THREE.SphereGeometry, THREE.Material>(geo, bright(c, 3.0), Math.ceil(n / cols.length)));
  const d = new THREE.Object3D(), count = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n);
    d.position.copy(p); d.position.y -= 0.15; d.updateMatrix();
    meshes[i % 4].setMatrixAt(count[i % 4]++, d.matrix);
  }
  meshes.forEach((m, i) => { m.count = count[i]; m.frustumCulled = false; g.add(m); });
  return { g, lit: (on: boolean) => meshes.forEach((m, i) => (m.material = on ? bright(cols[i], 3.0) : toy("#b9bfcb"))) };
}

function banner(parent: THREE.Object3D, text: string, w: number, h: number, x: number, y: number, z: number, bg = "#b3263c") {
  const t = canvasTex(1024, Math.round((1024 * h) / w), (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = "#ffd76a"; g.lineWidth = 14; g.strokeRect(16, 16, cw - 32, ch - 32);
    // set a little left of centre: the bell rope hangs across the right-hand end of the banner
    g.fillStyle = "#fff7e0"; g.font = `900 ${Math.round(ch * 0.55)}px Nunito, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, cw * 0.46, ch / 2 + ch * 0.04);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toy("#ffffff", { map: t, rim: false, emissive: "#222222" }));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function townSquare(root: THREE.Group) {
  ground(root, 150, 2048, (g, u, s) => {
    g.fillStyle = "#cdd8ef"; g.fillRect(0, 0, 2048, 2048);
    const r = rng(77);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.35)" : "rgba(130,150,200,0.16)";
      g.beginPath(); g.ellipse(r() * 2048, r() * 2048, 8 + r() * 38, 6 + r() * 22, r() * 3, 0, 7); g.fill();
    }
    // the cobbled plaza in front of the tower, showing through the snow
    g.save();
    g.beginPath(); g.ellipse(u(0), u(1.5), 15 * s, 12.5 * s, 0, 0, 7); g.clip();
    g.fillStyle = "#8d93ad"; g.fillRect(0, 0, 2048, 2048);
    for (let z = -12; z < 16; z += 0.95) for (let x = -17; x < 17; x += 1.25) {
      const jx = (Math.round(z / 0.95) % 2) * 0.6;
      g.fillStyle = ["#a7adc4", "#9aa0b9", "#b3b8cc", "#9499b0"][Math.floor(r() * 4)];
      g.beginPath(); g.roundRect(u(x + jx), u(z), 1.1 * s, 0.82 * s, 0.26 * s); g.fill();
    }
    for (let i = 0; i < 240; i++) {
      const a = r() * Math.PI * 2, k = 0.55 + r() * 0.55;
      g.fillStyle = "rgba(225,233,250,0.8)";
      g.beginPath(); g.ellipse(u(Math.cos(a) * 15 * k), u(1.5 + Math.sin(a) * 12.5 * k), (0.4 + r() * 1.4) * s, (0.3 + r()) * s, r() * 3, 0, 7); g.fill();
    }
    g.restore();
    // trampled paths
    g.strokeStyle = "rgba(120,140,190,0.28)"; g.lineWidth = 3.4 * s; g.lineCap = "round";
    for (const [x0, z0, x1, z1] of [[-30, 8, -8, 2], [30, 9, 8, 2], [0, 30, 0, 10]]) { g.beginPath(); g.moveTo(u(x0), u(z0)); g.lineTo(u(x1), u(z1)); g.stroke(); }
    g.fillStyle = "rgba(110,125,175,0.35)";
    for (let i = 0; i < 90; i++) { const x = -1.2 + (i % 2) * 0.9 + Math.sin(i) * 0.3, z = 9 + i * 0.45; g.beginPath(); g.ellipse(u(x), u(z), 0.22 * s, 0.34 * s, 0, 0, 7); g.fill(); }
  });
  const tower = clockTower(root);
  const happy = banner(root, "HAPPY 2027", 6.2, 1.5, 0, 10.6, -9.3);
  const houses: Cottage[] = [];
  const palette: [string, string][] = [["#c9705a", "#5d3b52"], ["#8571bd", "#40356a"], ["#5799a8", "#2c4a60"], ["#d9a457", "#7c4a34"], ["#86a86a", "#45583a"], ["#c96f8e", "#5a3456"]];
  const spots: [number, number, number][] = [[-13.5, -14, 0.34], [13.5, -14, -0.34], [-23, -9, 0.7], [23, -9, -0.7], [-28, 3, 1.25], [28, 3, -1.25], [-27, 16, 1.6], [27, 16, -1.6], [-9, -27, 0.12], [9, -28, -0.12], [-22, -25, 0.4], [22, -25, -0.4]];
  const r = rng(8);
  spots.forEach(([x, z, ry], i) => {
    const [wall, roof] = palette[i % palette.length];
    houses.push(cottage(root, x, z, { wall, roof, ry, h: 5.2 + r() * 1.8, w: 7.2 + r() * 1.2 }));
  });
  for (const [x, z, s] of [[-8.6, -13.5, 1.15], [8.6, -13.5, 1.25], [-18, -17, 1.6], [18, -18, 1.5], [-33, -4, 1.7], [33, -6, 1.8], [-17, -4, 0.9], [17.5, -3, 0.95], [-4, -24, 1.8], [4.5, -23, 1.6], [-33, -20, 2.0], [32, -22, 2.1]] as const) pine(root, x, z, s);
  const lamps = [[-9.5, -5.5], [9.5, -5.5], [-13.5, 7], [13.5, 7]].map(([x, z]) => lampPost(root, x, z));
  const strings = [
    stringLights(root, [-9.5, 6.6, -5.5], [-3.6, 11.6, -9.2], 14, 1.0),
    stringLights(root, [9.5, 6.6, -5.5], [3.6, 11.6, -9.2], 14, 1.0),
    stringLights(root, [-13.5, 6.6, 7], [-9.5, 6.6, -5.5], 18, 1.4),
    stringLights(root, [13.5, 6.6, 7], [9.5, 6.6, -5.5], 18, 1.4),
    stringLights(root, [-24, 7, -6], [-9.5, 6.6, -5.5], 16, 1.5),
    stringLights(root, [24, 7, -6], [9.5, 6.6, -5.5], 16, 1.5),
  ];
  // snow drifts
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, d = 17 + r() * 16;
    const m = ball(root, 0.8 + r() * 1.4, snow(), Math.cos(a) * d, -0.25, Math.sin(a) * d - 3, 12, false);
    m.scale.y = 0.4;
  }
  // hills and two other towns, far off
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.2, d = 150 + (i % 3) * 16;
    const hill = ball(root, 34 + (i % 4) * 9, matte("#8f9cc8"), Math.cos(a) * d, -14, Math.sin(a) * d, 18, false);
    hill.scale.y = 0.55;
  }
  const farLit = bright("#ffc46a", 2.2);
  const towns: THREE.Group[] = [];
  for (const [cx, cz] of [[-28, -92], [31, -84]] as const) {
    const t = group(root, cx, 0, cz);
    towns.push(t);
    for (let i = 0; i < 15; i++) cottage(t, (r() - 0.5) * 30, (r() - 0.5) * 20, { wall: palette[i % 6][0], roof: palette[i % 6][1], w: 4.6, h: 3.6, d: 4, ry: (r() - 0.5) * 0.8, lit: farLit });
    block(t, 3, 12, 3, toy("#a4513f"), 0, 6, -4, 0.3);
    cone(t, 3, 4, toy("#2f6d74"), 0, 14, -4, 4).rotation.y = Math.PI / 4;
  }
  const lit = (on: boolean) => {
    strings.forEach((s) => s.lit(on));
    const win = on ? bright("#ffc46a", 1.55) : toy("#56607c");
    houses.forEach((h) => h.windows.forEach((w) => (w.material = win)));
    lamps.forEach((l) => { l.bulb.material = on ? bright("#ffd27a", 2.4) : toy("#8a8f9e"); (l.halo.material as THREE.SpriteMaterial).opacity = on ? 0.55 : 0; });
    towns.forEach((t) => (t.visible = true));
  };
  return { tower, houses, lamps, strings, happy, towns, lit };
}
