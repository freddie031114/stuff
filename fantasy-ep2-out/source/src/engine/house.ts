// Milo's house: the kitchen (window, hearth, front door) and the back step outside.
import * as THREE from "three";
import { canvasTex, group, rng, clamp, cyl, ball, cone } from "./kit";
import { toy, matte, block, paint, ground } from "./look";
import { halo, soft } from "./fx";
import { bake } from "./town";
import { chair, table } from "./props";

const WOOD = "#6b4228", BEAM = "#4e2f1e";

function planks(size: number) {
  return (g: CanvasRenderingContext2D, px: number) => {
    const r = rng(14), n = 26, h = px / n;
    for (let i = 0; i < n; i++) {
      let x = -r() * 400;
      while (x < px) {
        const len = 320 + r() * 500;
        g.fillStyle = ["#8a5a34", "#7f5230", "#946238", "#86572f", "#8f5f36"][Math.floor(r() * 5)];
        g.fillRect(x, i * h, len - 4, h - 3);
        for (let k = 0; k < 10; k++) {
          g.strokeStyle = "rgba(50,28,12,0.2)"; g.lineWidth = 1.5 + r() * 2;
          const yy = i * h + 5 + r() * (h - 10), xx = x + r() * len;
          g.beginPath(); g.moveTo(xx, yy); g.quadraticCurveTo(xx + 30, yy + 4 - r() * 8, xx + 80 + r() * 60, yy); g.stroke();
        }
        x += len;
      }
      g.fillStyle = "rgba(30,16,8,0.55)"; g.fillRect(0, i * h + h - 3, px, 3);
    }
    void size;
  };
}

function plaster(color: string, seed: number) {
  return paint(512, 512, (g) => {
    const r = rng(seed);
    g.fillStyle = color; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) {
      const x = r() * 512, y = r() * 512, s = 6 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, r() < 0.5 ? "rgba(120,90,60,0.07)" : "rgba(255,250,235,0.09)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
    }
  });
}

/** Window geometry on the back wall, shared with the shots. */
export const WIN = { x: 0, y: 5.9, w: 5.4, h: 5.0, z: -7.0 };
export const DOOR = { x: 7.3, w: 3.4, h: 6.8 };
export const HEARTH = { x: -7.6 };

export class Kitchen {
  root = new THREE.Group();
  private glass: THREE.MeshBasicMaterial;
  private rain: THREE.Mesh;
  private frost: THREE.Mesh;
  private rainTex: THREE.CanvasTexture;
  private doorHinge: THREE.Group;
  private flames: THREE.Sprite[] = [];
  private sparks: THREE.Sprite[] = [];
  private fireGlow: THREE.Sprite;
  private day: THREE.Group;
  furniture: THREE.Group;
  private chairs: THREE.Group;

  constructor(parent: THREE.Object3D) {
    const s = group(this.root);
    const floor = ground(s, 28, 2048, (g) => planks(28)(g, 2048), 0);
    floor.userData.keep = false;
    const wall = plaster("#e7d3b0", 3), trim = toy(BEAM), wood = toy(WOOD);
    const slab = (x0: number, x1: number, y0: number, y1: number, m: THREE.Material = wall, z = WIN.z - 0.25, d = 0.5) => {
      const b = block(s, x1 - x0, y1 - y0, d, m, (x0 + x1) / 2, (y0 + y1) / 2, z, 0.02, false);
      b.receiveShadow = true;
      return b;
    };
    // back wall around the window and the door
    const L = WIN.x - WIN.w / 2, R = WIN.x + WIN.w / 2, B = WIN.y - WIN.h / 2, T = WIN.y + WIN.h / 2;
    const DL = DOOR.x - DOOR.w / 2, DR = DOOR.x + DOOR.w / 2;
    slab(-13, L, 0, 13);
    slab(L, R, 0, B);
    slab(L, R, T, 13);
    slab(R, DL, 0, 13);
    slab(DL, DR, DOOR.h, 13);
    slab(DR, 13, 0, 13);
    // side walls
    for (const x of [-12.2, 12.2]) block(s, 0.5, 13, 22, wall, x, 6.5, 3.5, 0.02, false);
    // timber frame
    const F = WIN.z + 0.04;
    for (const y of [0.25, 9.4]) block(s, 25, 0.42, 0.22, trim, 0, y, F, 0.05, false);
    for (const x of [-11.8, -4.6, 4.3, 11.8]) block(s, 0.42, 9.4, 0.22, trim, x, 4.8, F, 0.05, false);
    for (const [x, rz] of [[-4.0, 0.7], [3.9, -0.7]] as const) { const b = block(s, 0.3, 2.6, 0.2, trim, x, 1.55, F, 0.04, false); b.rotation.z = rz; }
    for (let i = 0; i < 6; i++) block(s, 0.5, 0.55, 20, trim, -10 + i * 4, 11.2, 2, 0.08, false);
    // window frame, cross bars, sill
    for (const x of [L - 0.14, R + 0.14]) block(s, 0.34, WIN.h + 0.55, 0.7, wood, x, WIN.y, WIN.z, 0.06, false);
    block(s, WIN.w + 0.62, 0.34, 0.7, wood, WIN.x, T + 0.14, WIN.z, 0.06, false);
    block(s, WIN.w + 1.0, 0.3, 1.0, wood, WIN.x, B - 0.1, WIN.z + 0.18, 0.08, false);
    block(s, 0.12, WIN.h, 0.12, wood, WIN.x, WIN.y, WIN.z - 0.1, 0.02, false);
    block(s, WIN.w, 0.12, 0.12, wood, WIN.x, WIN.y + 0.45, WIN.z - 0.1, 0.02, false);
    // curtains
    for (const side of [-1, 1]) {
      const cm = toy("#9a3f3a");
      for (let i = 0; i < 4; i++) block(s, 0.34, WIN.h - 0.2 - (i === 3 ? 0.6 : 0), 0.3, cm, WIN.x + side * (WIN.w / 2 - 0.06 - i * 0.2 + 0.4), WIN.y - (i === 3 ? 0.3 : 0), WIN.z + 0.35 + (i % 2) * 0.12, 0.14, false);
      block(s, 0.5, 0.18, 0.55, toy("#d9a94e"), WIN.x + side * (WIN.w / 2 + 0.05), WIN.y - 1.2, WIN.z + 0.42, 0.06, false);
    }
    block(s, WIN.w + 2.0, 0.14, 0.14, toy("#3a2a22"), WIN.x, T + 0.45, WIN.z + 0.45, 0.05, false);
    // shelves with crockery
    const pot = (x: number, y: number, n: number) => {
      const k = Math.abs(n);
      const c = ["#5c7f9a", "#b4553a", "#e3d7bd", "#6f8a52", "#8a5a7a"][k % 5];
      if (k % 3 === 0) { cyl(s, 0.28, 0.36, 0.62, toy(c), x, y + 0.31, WIN.z + 0.55, 14, false); cyl(s, 0.2, 0.2, 0.1, toy(c), x, y + 0.66, WIN.z + 0.55, 14, false); }
      else if (k % 3 === 1) { const m = ball(s, 0.32, toy(c), x, y + 0.27, WIN.z + 0.55, 14, false); m.scale.y = 0.85; }
      else { cyl(s, 0.36, 0.3, 0.28, toy(c), x, y + 0.14, WIN.z + 0.55, 18, false); }
    };
    for (const [x, y] of [[-3.75, 5.2], [-3.75, 7.1], [4.0, 6.2]] as const) {
      block(s, 1.25, 0.16, 0.8, wood, x, y, WIN.z + 0.4, 0.04, false);
      pot(x - 0.3, y + 0.08, Math.round(x * 3 + y)); pot(x + 0.3, y + 0.08, Math.round(x * 5 + y) + 1);
    }
    // hanging pans and dried herbs
    for (let i = 0; i < 4; i++) {
      const x = -4.2 + i * 0.42, y = 8.6;
      cyl(s, 0.025, 0.025, 0.7, toy("#8a7a4a"), x, y - 0.35, WIN.z + 0.35, 5, false);
      cone(s, 0.17, 0.6, toy(i % 2 ? "#8a9a4a" : "#a57c3e"), x, y - 0.95, WIN.z + 0.35, 7, false).rotation.x = Math.PI;
    }
    // hearth and chimney breast
    const stone = toy("#9a8d80"), dark = toy("#1a1210");
    const hx = HEARTH.x;
    for (const side of [-1, 1]) block(s, 0.95, 3.5, 1.3, stone, hx + side * 1.85, 1.75, WIN.z + 0.55, 0.16, false);
    block(s, 4.9, 0.7, 1.5, stone, hx, 3.8, WIN.z + 0.65, 0.18, false);
    block(s, 5.5, 0.26, 1.7, wood, hx, 4.28, WIN.z + 0.75, 0.08, false);
    block(s, 3.6, 7.6, 0.9, stone, hx, 8.2, WIN.z + 0.35, 0.2, false);
    block(s, 2.75, 3.45, 0.1, dark, hx, 1.72, WIN.z + 0.06, 0.02, false);
    block(s, 4.9, 0.22, 2.0, stone, hx, 0.11, WIN.z + 1.1, 0.08, false);
    for (let i = 0; i < 3; i++) { const log = cyl(s, 0.2, 0.2, 2.0 - i * 0.3, toy("#4a2c1a"), hx + (i - 1) * 0.25, 0.4 + (i === 2 ? 0.28 : 0), WIN.z + 0.75, 8, false); log.rotation.z = Math.PI / 2 + (i - 1) * 0.14; }
    cyl(s, 0.55, 0.42, 0.75, toy("#2e2a2c"), hx + 0.1, 1.95, WIN.z + 0.75, 16, false);
    cyl(s, 0.03, 0.03, 1.5, toy("#2e2a2c"), hx + 0.1, 2.95, WIN.z + 0.75, 5, false);
    // things on the mantel
    for (const [dx, k] of [[-1.9, 0], [-1.3, 2], [1.7, 1]] as const) pot(hx + dx, 4.4, k);
    // rug
    const rug = paint(512, 384, (g) => {
      g.fillStyle = "#7a2f36"; g.fillRect(0, 0, 512, 384);
      g.strokeStyle = "#d9b36a"; g.lineWidth = 12; g.strokeRect(24, 24, 464, 336);
      g.strokeStyle = "#2f5f66"; g.lineWidth = 16; g.strokeRect(52, 52, 408, 280);
      const r = rng(4);
      for (let i = 0; i < 26; i++) { g.fillStyle = ["#d9b36a", "#e8dcc0", "#2f5f66"][i % 3]; g.save(); g.translate(96 + (i % 7) * 54, 110 + Math.floor(i / 7) * 56); g.rotate(Math.PI / 4); g.fillRect(-9, -9, 18, 18); g.restore(); void r; }
    });
    const rm = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 7), rug);
    rm.rotation.x = -Math.PI / 2; rm.position.set(0, 0.015, -1.6); rm.receiveShadow = true; s.add(rm);
    // the ground and a few trees outside the window
    const out = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), matte("#6f7f44"));
    out.rotation.x = -Math.PI / 2; out.position.set(0, -0.2, WIN.z - 46); this.root.add(out);
    this.day = group(this.root);
    const rr = rng(21);
    for (let i = 0; i < 26; i++) {
      const x = -60 + i * 4.8 + rr() * 3, z = -30 - rr() * 30;
      cyl(this.day, 0.3, 0.45, 3, toy("#5e3e2a"), x, 1.4, z, 7, false);
      for (let k = 0; k < 5; k++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 + rr(), 1), toy(["#d9772c", "#b9a63a", "#8f9e3a", "#c9502a"][(i + k) % 4], { flat: true }));
        m.position.set(x + (rr() - 0.5) * 2.6, 3.8 + rr() * 2.2, z + (rr() - 0.5) * 2); this.day.add(m);
      }
    }
    bake(this.day);
    // glass and rain
    this.glass = new THREE.MeshBasicMaterial({ color: "#cfe6ff", transparent: true, opacity: 0.08, depthWrite: false });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), this.glass);
    pane.position.set(WIN.x, WIN.y, WIN.z - 0.3); pane.userData.keep = true; this.root.add(pane);
    this.rainTex = canvasTex(512, 512, (g) => {
      const r = rng(71);
      for (let i = 0; i < 260; i++) {
        g.strokeStyle = `rgba(200,215,255,${0.12 + r() * 0.35})`; g.lineWidth = 1 + r() * 2.4;
        const x = r() * 512, y = r() * 512, l = 20 + r() * 50;
        for (const dy of [-512, 0, 512]) { g.beginPath(); g.moveTo(x, y + dy); g.lineTo(x - l * 0.18, y + l + dy); g.stroke(); }
      }
    });
    this.rainTex.wrapS = this.rainTex.wrapT = THREE.RepeatWrapping;
    this.rain = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshBasicMaterial({ map: this.rainTex, transparent: true, depthWrite: false, fog: false }));
    this.rain.position.set(WIN.x, WIN.y, WIN.z - 0.28); this.rain.userData.keep = true; this.root.add(this.rain);
    // frost that grows in from the corners of the panes
    const frostTex = canvasTex(768, 704, (g, w, h) => {
      const r = rng(19);
      const grow = (x: number, y: number, a: number, len: number, depth: number) => {
        const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        g.strokeStyle = `rgba(235,246,255,${0.35 + depth * 0.14})`; g.lineWidth = depth * 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        if (depth > 1) { grow(x2, y2, a + (r() - 0.5) * 0.7, len * 0.78, depth - 1); grow((x + x2) / 2, (y + y2) / 2, a + (r() < 0.5 ? 1 : -1) * 0.9, len * 0.55, depth - 1); }
      };
      for (let i = 0; i < 70; i++) {
        const side = i % 4, u = r();
        const x = side === 0 ? 0 : side === 1 ? w : u * w, y = side === 2 ? 0 : side === 3 ? h : u * h;
        const a = Math.atan2(h / 2 - y, w / 2 - x) + (r() - 0.5) * 1.3;
        grow(x, y, a, 24 + r() * 46, 4);
      }
      const gr = g.createRadialGradient(w / 2, h / 2, h * 0.22, w / 2, h / 2, h * 0.72);
      gr.addColorStop(0, "rgba(235,246,255,0)"); gr.addColorStop(1, "rgba(235,246,255,0.6)");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    this.frost = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshBasicMaterial({ map: frostTex, transparent: true, depthWrite: false, fog: false }));
    this.frost.position.set(WIN.x, WIN.y, WIN.z - 0.26); this.frost.userData.keep = true; this.root.add(this.frost);
    // the front door, hinged on its left
    this.doorHinge = group(this.root, DL + 0.05, 0, WIN.z - 0.1);
    this.doorHinge.userData.keep = true;
    const d = this.doorHinge;
    for (let i = 0; i < 5; i++) block(d, (DOOR.w - 0.1) / 5 - 0.04, DOOR.h - 0.1, 0.24, toy(i % 2 ? "#7a4a2a" : "#6e4226"), (i + 0.5) * ((DOOR.w - 0.1) / 5), DOOR.h / 2, 0, 0.05, false);
    for (const y of [1.2, DOOR.h - 1.2]) block(d, DOOR.w - 0.3, 0.3, 0.12, toy("#2c2426"), DOOR.w / 2, y, 0.16, 0.04, false);
    ball(d, 0.17, toy("#d9b35a", { emissive: "#2a1c04" }), DOOR.w - 0.5, 3.1, 0.3, 12, false);
    for (const x of [DL - 0.2, DR + 0.2]) block(s, 0.4, DOOR.h + 0.4, 0.75, wood, x, (DOOR.h + 0.4) / 2, WIN.z, 0.06, false);
    block(s, DOOR.w + 0.8, 0.4, 0.75, wood, DOOR.x, DOOR.h + 0.2, WIN.z, 0.06, false);
    block(s, DOOR.w + 0.4, 0.2, 1.0, stone, DOOR.x, 0.1, WIN.z, 0.06, false);
    // the table and chairs
    this.furniture = group(this.root);
    table(this.furniture, 5.8, 2.9, 2.28).position.set(0, 0, -2.0);
    this.chairs = group(this.furniture);
    chair(this.chairs, 0, -4.35, 0);
    chair(this.chairs, -3.9, -1.9, Math.PI / 2);
    chair(this.chairs, 3.9, -2.1, -Math.PI / 2);
    this.furniture.traverse((o) => { o.userData.keep = true; });
    bake(s);
    // the fire
    const hz = WIN.z + 0.8;
    for (let i = 0; i < 14; i++) this.flames.push(halo(this.root, i % 3 ? "#ff8c2a" : "#ffd05a", 1.0, 0.8));
    for (let i = 0; i < 10; i++) this.sparks.push(halo(this.root, "#ffb060", 0.14, 0.9));
    this.fireGlow = halo(this.root, "#ff7a20", 7, 0.35);
    this.fireGlow.position.set(HEARTH.x, 1.3, hz + 0.3);
    parent.add(this.root);
  }

  /**
   * fire: 0 (embers) to 1.4 (roaring). door: 0 shut to 1 open. rain: 0 or 1. glass: tint of the window.
   * table: false hides the table and chairs; chairs: false hides only the chairs.
   */
  set(t: number, o: { fire?: number; door?: number; rain?: number; frost?: number; glass?: string; glassA?: number; table?: boolean; chairs?: boolean; trees?: boolean } = {}) {
    const fire = o.fire ?? 0.5;
    this.flames.forEach((f, i) => {
      const k = (t * (1.1 + (i % 4) * 0.23) + i * 0.171) % 1;
      f.position.set(HEARTH.x + Math.sin(i * 2.4 + t * 2.2) * (0.75 - k * 0.5), 0.55 + k * 1.7 * (0.5 + fire * 0.6), WIN.z + 0.85);
      f.scale.setScalar((1.25 - k) * (0.45 + fire * 0.75));
      (f.material as THREE.SpriteMaterial).opacity = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.85 * clamp(fire * 2);
    });
    this.sparks.forEach((f, i) => {
      const k = (t * (0.5 + (i % 3) * 0.17) + i * 0.31) % 1;
      f.position.set(HEARTH.x + Math.sin(i * 1.7 + t * 1.3 + k * 5) * 0.8, 0.8 + k * 2.6, WIN.z + 1.0);
      (f.material as THREE.SpriteMaterial).opacity = (1 - k) * clamp(fire);
    });
    (this.fireGlow.material as THREE.SpriteMaterial).opacity = (0.22 + Math.sin(t * 11) * 0.03 + Math.sin(t * 27) * 0.02) * clamp(fire * 1.4);
    this.doorHinge.rotation.y = -(o.door ?? 0) * 1.75;
    this.rain.visible = !!o.rain;
    this.frost.visible = (o.frost ?? 0) > 0.01;
    (this.frost.material as THREE.MeshBasicMaterial).opacity = clamp(o.frost ?? 0);
    this.rainTex.offset.set((-t * 0.11) % 1, (t * 1.35) % 1);
    this.glass.color.set(o.glass ?? "#cfe6ff");
    this.glass.opacity = o.glassA ?? 0.07;
    this.furniture.visible = o.table !== false;
    this.chairs.visible = o.chairs !== false;
    this.day.visible = o.trees !== false;
  }
}

/** Outside the back door: a stone step, a small lit window, the yard. */
export class BackStep {
  root = new THREE.Group();
  private windowMat: THREE.MeshBasicMaterial;
  private doorHinge: THREE.Group;

  constructor(parent: THREE.Object3D) {
    const s = group(this.root);
    ground(s, 60, 1024, (g, u) => {
      const r = rng(61);
      g.fillStyle = "#4d5a34"; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 9000; i++) { g.strokeStyle = ["#6a7a3c", "#3c4a26", "#7f8a44"][i % 3]; g.lineWidth = 2; const x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 6, y - 5 - r() * 6); g.stroke(); }
      g.fillStyle = "#7d654a"; g.beginPath(); g.ellipse(u(0), u(2.5), 80, 130, 0, 0, 7); g.fill();
    });
    const wall = plaster("#d8c2a0", 9), trim = toy(BEAM), stone = toy("#8f857a"), wood = toy(WOOD);
    const slab = (x0: number, x1: number, y0: number, y1: number) => { const b = block(s, x1 - x0, y1 - y0, 0.5, wall, (x0 + x1) / 2, (y0 + y1) / 2, -2.4, 0.02, false); b.receiveShadow = true; };
    slab(-11, -1.75, 0.6, 9.2);
    slab(1.75, 3.6, 0.6, 9.2);
    slab(3.6, 6.4, 0.6, 3.3);
    slab(3.6, 6.4, 6.3, 9.2);
    slab(6.4, 11, 0.6, 9.2);
    slab(-1.75, 1.75, 7.1, 9.2);
    block(s, 22.4, 0.8, 0.9, stone, 0, 0.4, -2.4, 0.15, false);
    for (const x of [-10.8, -5.6, -1.95, 1.95, 10.8]) block(s, 0.36, 8.6, 0.2, trim, x, 4.9, -2.12, 0.05, false);
    for (const y of [9.2, 7.3]) block(s, 22.4, 0.34, 0.2, trim, 0, y, -2.1, 0.05, false);
    // eaves and roof edge
    for (let i = 0; i < 30; i++) { const t = block(s, 0.82, 0.24, 2.2, toy(i % 2 ? "#5b3a46" : "#684352"), -12 + i * 0.83, 9.55 - (i % 2) * 0.05, -1.9, 0.08, false); t.rotation.x = 0.45; }
    // the small window, lit from inside
    this.windowMat = new THREE.MeshBasicMaterial({ color: "#ffb860" });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.0), this.windowMat);
    pane.position.set(5.0, 4.8, -2.45); pane.userData.keep = true; s.add(pane);
    for (const x of [3.55, 6.45]) block(s, 0.24, 3.3, 0.4, wood, x, 4.8, -2.2, 0.05, false);
    for (const y of [3.25, 6.35]) block(s, 3.3, 0.24, 0.5, wood, 5.0, y, -2.15, 0.05, false);
    block(s, 0.1, 3.0, 0.1, wood, 5.0, 4.8, -2.3, 0.02, false);
    block(s, 2.8, 0.1, 0.1, wood, 5.0, 5.0, -2.3, 0.02, false);
    // door frame, step
    for (const x of [-1.9, 1.9]) block(s, 0.36, 6.6, 0.7, wood, x, 3.6, -2.3, 0.06, false);
    block(s, 4.2, 0.4, 0.7, wood, 0, 7.0, -2.3, 0.06, false);
    block(s, 4.6, 0.6, 2.4, stone, 0, 0.3, -1.15, 0.14);
    block(s, 3.6, 0.3, 1.0, stone, 0, 0.15, 0.4, 0.1);
    // yard things
    cyl(s, 0.75, 0.66, 1.7, toy("#7a4f2c"), -4.6, 0.85, -1.0, 14);
    for (const y of [0.35, 1.35]) cyl(s, 0.79, 0.79, 0.12, toy("#3d3a3c"), -4.6, y, -1.0, 16);
    for (let i = 0; i < 12; i++) { const l = cyl(s, 0.24, 0.24, 1.5, toy(i % 2 ? "#6c4324" : "#7a4f2c"), 8.2 + (i % 4) * 0.5 - Math.floor(i / 4) * 0.25, 0.25 + Math.floor(i / 4) * 0.45, -1.1, 8); l.rotation.x = Math.PI / 2; }
    for (let i = 0; i < 14; i++) { block(s, 0.2, 1.9, 0.14, wood, -8 - i * 0.55, 0.95, 1.5 + i * 0.5, 0.04); }
    const r = rng(8);
    for (const [x, z] of [[-13, -8], [14, -10], [-16, 6], [15, 7]] as const) {
      cyl(s, 0.4, 0.6, 4, toy("#4a3224"), x, 2, z, 8, false);
      for (let k = 0; k < 14; k++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + r(), 1), toy(["#5a7a38", "#46622e", "#6a8a3e"][k % 3], { flat: true })); m.position.set(x + (r() - 0.5) * 4, 4.6 + r() * 3, z + (r() - 0.5) * 3); s.add(m); }
    }
    bake(s);
    this.doorHinge = group(this.root, -1.72, 0.6, -2.35);
    this.doorHinge.userData.keep = true;
    for (let i = 0; i < 5; i++) block(this.doorHinge, 0.66, 6.2, 0.2, toy(i % 2 ? "#5f3a24" : "#54321f"), (i + 0.5) * 0.69, 3.15, 0, 0.05, false);
    for (const y of [1.0, 5.2]) block(this.doorHinge, 3.2, 0.26, 0.1, toy("#2c2426"), 1.72, y, 0.13, 0.04, false);
    ball(this.doorHinge, 0.15, toy("#d9b35a", { emissive: "#2a1c04" }), 2.95, 3.0, 0.26, 12, false);
    parent.add(this.root);
    void soft;
  }

  /** window: the colour behind the panes. door: 0 shut to 1 open (opens inward). */
  set(o: { window?: string; door?: number; glow?: number } = {}) {
    this.windowMat.color.set(o.window ?? "#ffb860").multiplyScalar(o.glow ?? 1.25);
    this.doorHinge.rotation.y = (o.door ?? 0) * 1.6;
  }
}

/** A dark little bedroom at night: a desk, a candle, a round window and a door left ajar. */
export class Den {
  root = new THREE.Group();
  door: THREE.Group;
  constructor(parent: THREE.Object3D) {
    const s = group(this.root);
    ground(s, 24, 1024, (g) => planks(24)(g, 1024), 0);
    const wall = plaster("#6e5a4a", 27), wood = toy("#4a2e1e");
    const back = block(s, 24, 13, 0.5, wall, 0, 6.5, -4.6, 0.02, false); back.receiveShadow = true;
    for (const x of [-7, -2.6, 8]) block(s, 0.36, 13, 0.2, toy(BEAM), x, 6.5, -4.25, 0.05, false);
    const moon = new THREE.Mesh(new THREE.CircleGeometry(1.25, 36), new THREE.MeshBasicMaterial({ color: "#5d78c0" }));
    moon.position.set(2.6, 6.6, -4.3); s.add(moon);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.18, 8, 40), wood); rim.position.set(2.6, 6.6, -4.28); s.add(rim);
    block(s, 0.12, 2.5, 0.1, wood, 2.6, 6.6, -4.24, 0.02, false); block(s, 2.5, 0.12, 0.1, wood, 2.6, 6.6, -4.24, 0.02, false);
    table(s, 4.2, 2.2, 2.28).position.set(0, 0, -1.2);
    chair(s, -2.5, -1.2, Math.PI / 2);
    // bed in the corner
    block(s, 4.4, 0.9, 2.6, wood, 6.4, 0.6, -3.0, 0.12, false);
    block(s, 4.2, 0.5, 2.4, toy("#5a6a8a"), 6.4, 1.2, -3.0, 0.2, false);
    block(s, 1.2, 0.45, 2.0, toy("#d8ccb8"), 8.0, 1.6, -3.0, 0.2, false);
    bake(s);
    // the door frame where someone small can peep in, on the left
    for (const x of [-6.9, -4.7]) block(this.root, 0.34, 7, 0.6, wood, x, 3.5, 0.4, 0.06, false);
    block(this.root, 2.6, 0.34, 0.6, wood, -5.8, 7.0, 0.4, 0.06, false);
    this.door = group(this.root, -6.75, 0, 0.4);
    for (let i = 0; i < 3; i++) block(this.door, 0.66, 6.8, 0.2, toy(i % 2 ? "#5a3822" : "#50301d"), 0.34 + i * 0.68, 3.4, 0, 0.05, false);
    parent.add(this.root);
  }
  /** ajar: how far the door stands open (0 to 1). */
  set(ajar = 0.6) { this.door.rotation.y = -ajar * 1.4; }
}
