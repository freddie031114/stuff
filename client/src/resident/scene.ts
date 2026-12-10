import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RState } from './net';

const T = { Grass: 0, Forest: 1, Water: 2, Shore: 3, Rock: 4, Clay: 5 };
const H_OF = (t: number) => (t === T.Water ? -0.38 : t === T.Rock ? 0.32 : t === T.Forest ? 0.04 : 0);
const BASE: Record<number, string> = { 0: '#82b25c', 1: '#5b8f48', 2: '#3f7fb0', 3: '#dbd0a0', 4: '#8f8f8a', 5: '#b98660' };
const hash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

interface WNode { id: number; k: string; x: number; y: number; a: number; m: number; l?: number }
interface WPiece { id: number; k: string; fn: string; x: number; y: number; hp: number; max: number; fuel?: number; color: string }
export interface WorldData { w: number; h: number; terrain: string; nodes: WNode[]; structures: WPiece[]; crops: Array<{ x: number; y: number; stage: number }>; ground: Array<{ x: number; y: number; item: string; n: number }>; places: Record<string, { x: number; y: number }> }
type Part = { g: 'box' | 'boxT' | 'cyl' | 'cone' | 'sphere' | 'dodeca' | 'torus' | 'glow'; c: string; p: [number, number, number]; s: [number, number, number]; r?: number };

const KEYS = ['box', 'boxT', 'cyl', 'cone', 'sphere', 'dodeca', 'torus', 'glow'] as const;

function nodeParts(n: WNode, hgt: number): Part[] {
  const cx = n.x + 0.5, cz = n.y + 0.5, y = hgt;
  const j = hash(n.id, 7), j2 = hash(n.id, 11);
  const P = (g: Part['g'], c: string, dx: number, dy: number, dz: number, sx: number, sy = sx, sz = sx): Part => ({ g, c, p: [cx + dx, y + dy, cz + dz], s: [sx, sy, sz] });
  const frac = n.m ? Math.max(0.25, Math.min(1, n.a / n.m)) : 1;
  switch (n.k) {
    case 'tree': { const h = 0.9 + j * 0.5; return [P('cyl', '#7a5636', 0, h / 2, 0, 0.14, h, 0.14), P('cone', '#2f6b3a', 0, h + 0.45, 0, 0.62, 1.0, 0.62), P('cone', '#3b7d45', 0, h + 0.95, 0, 0.45, 0.8, 0.45)]; }
    case 'fruit_tree': case 'nut_tree': {
      const fruit = n.k === 'fruit_tree' ? '#e0553c' : '#8a5a2b';
      const out: Part[] = [P('cyl', '#7a5636', 0, 0.45, 0, 0.14, 0.9, 0.14), P('sphere', n.k === 'fruit_tree' ? '#4a8f3f' : '#3e7a3a', 0, 1.15, 0, 0.8, 0.7, 0.8)];
      for (let i = 0; i < Math.min(6, Math.ceil(n.a)); i++) out.push(P('sphere', fruit, (hash(n.id, i) - 0.5) * 0.9, 1.1 + hash(n.id, i + 9) * 0.5, (hash(n.id, i + 3) - 0.5) * 0.9, 0.13));
      return out;
    }
    case 'berry_bush': { const out: Part[] = [P('sphere', '#3f7d3a', 0, 0.3, 0, 0.62, 0.45, 0.62)]; for (let i = 0; i < Math.min(6, Math.ceil(n.a)); i++) out.push(P('sphere', '#c4283c', (hash(n.id, i) - 0.5) * 0.6, 0.4 + hash(n.id, i + 5) * 0.2, (hash(n.id, i + 2) - 0.5) * 0.6, 0.09)); return out; }
    case 'mushroom': return [P('cyl', '#efe6d2', 0, 0.12, 0, 0.07, 0.24, 0.07), P('sphere', n.a > 0 ? '#d9c9a0' : '#a89f88', 0, 0.26, 0, 0.26, 0.14, 0.26)];
    case 'herb': return [P('cone', '#4fa35a', -0.1, 0.18, 0, 0.14, 0.36, 0.14), P('cone', '#5cb866', 0.1, 0.15, 0.05, 0.12, 0.3, 0.12), P('cone', '#438f4c', 0, 0.2, -0.1, 0.12, 0.4, 0.12)];
    case 'grain': return [P('cone', n.a > 0 ? '#d8b94a' : '#a6a06a', -0.15, 0.3, -0.1, 0.07, 0.6 * frac + 0.2, 0.07), P('cone', n.a > 0 ? '#e0c255' : '#a6a06a', 0.1, 0.3, 0.1, 0.07, 0.6 * frac + 0.2, 0.07), P('cone', n.a > 0 ? '#d3b444' : '#a6a06a', 0.15, 0.3, -0.15, 0.07, 0.6 * frac + 0.2, 0.07), P('cone', n.a > 0 ? '#dcbd4c' : '#a6a06a', -0.1, 0.3, 0.15, 0.07, 0.6 * frac + 0.2, 0.07)];
    case 'reeds': return [P('cyl', '#7fa14d', -0.15, 0.45, 0, 0.04, 0.9 * frac + 0.2, 0.04), P('cyl', '#8bb055', 0.05, 0.5, 0.1, 0.04, 1.0 * frac + 0.2, 0.04), P('cyl', '#779a47', 0.2, 0.4, -0.1, 0.04, 0.8 * frac + 0.2, 0.04), P('sphere', '#6a4a2a', 0.05, 1.0 * frac + 0.3, 0.1, 0.06, 0.14, 0.06)];
    case 'fish_spot': return n.a > 0 ? [{ g: 'torus', c: '#d8eef7', p: [cx, y + 0.02, cz], s: [0.35, 0.35, 0.35], r: Math.PI / 2 }, { g: 'sphere', c: '#e8a05a', p: [cx + 0.05, y + 0.0, cz], s: [0.14, 0.07, 0.07] }] : [];
    case 'rock': return [P('dodeca', '#8b8b86', 0, 0.2, 0, 0.42, 0.34, 0.38)];
    case 'flint': return [P('dodeca', '#4a4e57', 0, 0.1, 0, 0.2, 0.16, 0.2), P('dodeca', '#5d626c', 0.18, 0.08, 0.1, 0.12, 0.1, 0.12)];
    case 'clay_pit': return [P('cyl', '#a8683f', 0, 0.03, 0, 0.7, 0.06, 0.7)];
    case 'sand': return [P('cyl', '#e6d79d', 0, 0.025, 0, 0.7, 0.05, 0.7)];
  }
  return [];
}

function pieceParts(p: WPiece, hgt: number, ctx: { nearHome: boolean }): Part[] {
  const cx = p.x + 0.5, cz = p.y + 0.5, y = hgt;
  const P = (g: Part['g'], c: string, dx: number, dy: number, dz: number, sx: number, sy = sx, sz = sx): Part => ({ g, c, p: [cx + dx, y + dy, cz + dz], s: [sx, sy, sz] });
  const worn = p.hp / p.max < 0.35;
  const col = worn ? '#6f6556' : p.color;
  switch (p.fn) {
    case 'floor': return [P('box', col, 0, 0.04, 0, 1, 0.08, 1)];
    case 'path': return [P('box', col, 0, 0.03, 0, 0.94, 0.06, 0.94)];
    case 'bridge': return [P('box', col, 0, 0.0, 0, 1, 0.12, 1), P('box', '#6d5337', -0.46, 0.2, 0, 0.06, 0.3, 1), P('box', '#6d5337', 0.46, 0.2, 0, 0.06, 0.3, 1)];
    case 'wall': return [P('box', col, 0, 0.55, 0, 0.98, 1.1, 0.98)];
    case 'door': return [P('box', col, 0, 0.45, 0, 0.9, 0.9, 0.18), P('box', '#2f2418', 0.0, 0.95, 0, 0.98, 0.2, 0.98)];
    case 'window': return [P('box', '#8f7a56', 0, 0.2, 0, 0.98, 0.4, 0.98), P('boxT', '#cfe8f0', 0, 0.75, 0, 0.98, 0.7, 0.98), P('box', '#8f7a56', 0, 1.08, 0, 0.98, 0.1, 0.98)];
    case 'roof': return [P('boxT', col, 0, 1.2, 0, 1.08, 0.12, 1.08)];
    case 'fence': return [P('box', col, 0, 0.3, 0, 0.98, 0.1, 0.1), P('box', col, 0, 0.5, 0, 0.98, 0.1, 0.1), P('box', col, -0.4, 0.3, 0, 0.1, 0.62, 0.1), P('box', col, 0.4, 0.3, 0, 0.1, 0.62, 0.1)];
    case 'bed': return [P('box', '#8a6a45', 0, 0.2, 0, 0.9, 0.3, 0.9), P('box', '#c9d9e8', 0, 0.4, 0.1, 0.8, 0.14, 0.6), P('sphere', '#f4f1ea', 0, 0.5, -0.3, 0.3, 0.14, 0.2)];
    case 'table': return [P('box', col, 0, 0.55, 0, 0.9, 0.08, 0.9), P('box', col, -0.38, 0.27, -0.38, 0.08, 0.54, 0.08), P('box', col, 0.38, 0.27, -0.38, 0.08, 0.54, 0.08), P('box', col, -0.38, 0.27, 0.38, 0.08, 0.54, 0.08), P('box', col, 0.38, 0.27, 0.38, 0.08, 0.54, 0.08)];
    case 'chair': return [P('box', col, 0, 0.3, 0, 0.5, 0.06, 0.5), P('box', col, 0, 0.55, -0.22, 0.5, 0.5, 0.06), P('box', col, 0, 0.14, 0, 0.1, 0.28, 0.1)];
    case 'display': return [P('box', col, 0, 0.55, 0, 0.9, 1.1, 0.3), P('box', '#e9dcc2', 0, 0.35, 0.16, 0.8, 0.05, 0.1), P('box', '#e9dcc2', 0, 0.75, 0.16, 0.8, 0.05, 0.1)];
    case 'storage': return [P('box', col, 0, 0.27, 0, 0.8, 0.5, 0.6), P('box', '#4a3622', 0, 0.38, 0, 0.84, 0.08, 0.64)];
    case 'fire': { const lit = (p.fuel ?? 0) > 0; const out: Part[] = []; for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; out.push(P('dodeca', '#85857f', Math.cos(a) * 0.32, 0.1, Math.sin(a) * 0.32, 0.17, 0.14, 0.17)); } out.push(P('box', '#4b3a2a', 0, 0.1, 0, 0.5, 0.1, 0.12)); if (lit) { out.push(P('glow', '#ff9a2e', 0, 0.35, 0, 0.3, 0.55, 0.3), P('glow', '#ffd25a', 0, 0.3, 0, 0.15, 0.35, 0.15)); } return out; }
    case 'lamp': return [P('cyl', '#5b4630', 0, 0.35, 0, 0.06, 0.7, 0.06), P('glow', '#ffd98a', 0, 0.78, 0, 0.18, 0.2, 0.18)];
    case 'sign': return [P('cyl', '#5b4630', 0, 0.35, 0, 0.06, 0.7, 0.06), P('box', col, 0, 0.7, 0, 0.6, 0.3, 0.06)];
    case 'garden': return [P('box', '#5a4030', 0, 0.1, 0, 0.96, 0.2, 0.96), P('box', '#7a5a3c', 0, 0.21, 0, 0.9, 0.02, 0.9)];
    case 'well': return [P('cyl', '#8e8e88', 0, 0.3, 0, 0.8, 0.6, 0.8), P('cyl', '#1d3a52', 0, 0.62, 0, 0.55, 0.02, 0.55), P('box', '#6d5337', -0.35, 0.8, 0, 0.06, 0.8, 0.06), P('box', '#6d5337', 0.35, 0.8, 0, 0.06, 0.8, 0.06), P('box', '#8a6a45', 0, 1.2, 0, 0.8, 0.08, 0.2)];
    case 'workbench': return [P('box', col, 0, 0.45, 0, 1, 0.12, 0.6), P('box', col, -0.4, 0.2, 0, 0.1, 0.4, 0.5), P('box', col, 0.4, 0.2, 0, 0.1, 0.4, 0.5), P('box', '#8e8e88', 0.2, 0.55, 0, 0.2, 0.08, 0.1)];
    case 'easel': return [P('box', col, -0.2, 0.45, 0, 0.06, 0.9, 0.06), P('box', col, 0.2, 0.45, 0, 0.06, 0.9, 0.06), P('box', '#f4efe2', 0, 0.6, 0.05, 0.5, 0.45, 0.04)];
  }
  void ctx;
  return [P('box', col, 0, 0.4, 0, 0.8, 0.8, 0.8)];
}

export class ResidentScene {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera; controls: OrbitControls;
  private geos: Record<string, THREE.BufferGeometry>; private mats: Record<string, THREE.Material>;
  private terrainMesh: THREE.Mesh | null = null; private water: THREE.Mesh; private dyn = new THREE.Group(); private lights: THREE.PointLight[] = [];
  private sun = new THREE.DirectionalLight(0xffffff, 1.2); private hemi = new THREE.HemisphereLight(0xbcd8ff, 0x405030, 0.55);
  private world: WorldData | null = null; private terrain: Uint8Array = new Uint8Array(0); private W = 56; private H = 56;
  private body: THREE.Group; private bodyKey = ''; private target = new THREE.Vector3(28.5, 0, 28.5); private lastState: RState | null = null;
  private weatherPts: THREE.Points; private rainKind = 'clear'; private clock = new THREE.Clock(); private season = ''; private follow = true; private raf = 0;
  private label: HTMLElement; private fireLights: Array<{ light: THREE.PointLight; base: number }> = [];
  private stars: THREE.Points;

  constructor(private host: HTMLElement, label: HTMLElement) {
    this.label = label;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);
    this.camera.position.set(34, 15, 38);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI * 0.47; this.controls.minDistance = 4; this.controls.maxDistance = 60; this.controls.target.copy(this.target);
    this.controls.addEventListener('start', () => { this.follow = false; });
    this.scene.fog = new THREE.Fog(0xcfe3f2, 40, 120);
    this.scene.background = new THREE.Color(0xcfe3f2);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90; this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.dyn);
    this.geos = { box: new THREE.BoxGeometry(1, 1, 1), boxT: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10), cone: new THREE.ConeGeometry(0.5, 1, 9), sphere: new THREE.SphereGeometry(0.5, 12, 9), dodeca: new THREE.DodecahedronGeometry(0.5), torus: new THREE.TorusGeometry(0.5, 0.06, 6, 20), glow: new THREE.SphereGeometry(0.5, 10, 8) };
    const std = () => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true });
    this.mats = { box: std(), cyl: std(), cone: std(), sphere: std(), dodeca: std(), torus: new THREE.MeshStandardMaterial({ roughness: 0.4, transparent: true, opacity: 0.7 }), boxT: new THREE.MeshStandardMaterial({ roughness: 0.8, transparent: true, opacity: 0.82 }), glow: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 }) };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x3f86b8, transparent: true, opacity: 0.78, roughness: 0.25 }));
    water.rotation.x = -Math.PI / 2; water.position.set(28, -0.16, 28); water.receiveShadow = true; this.water = water; this.scene.add(water);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2a3a2c }));
    skirt.rotation.x = -Math.PI / 2; skirt.position.set(28, -0.42, 28); this.scene.add(skirt);
    this.body = new THREE.Group(); this.scene.add(this.body);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffa850, 0, 9, 1.6); this.lights.push(l); this.scene.add(l); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(900 * 3), 3));
    this.weatherPts = new THREE.Points(wg, new THREE.PointsMaterial({ color: 0xbfd8ff, size: 0.09, transparent: true, opacity: 0.0 })); this.weatherPts.frustumCulled = false; this.scene.add(this.weatherPts);
    const sg = new THREE.BufferGeometry(); const sp = new Float32Array(400 * 3); for (let i = 0; i < 400; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 + 0.1; sp[i * 3] = Math.cos(a) * Math.cos(e) * 150 + 28; sp[i * 3 + 1] = Math.sin(e) * 150; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 150 + 28; }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })); this.scene.add(this.stars);
    this.resize(); window.addEventListener('resize', this.resize);
    this.bodyKey = ''; this.rebuildBody(null);
    this.loop();
  }
  resize = () => { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); };
  recenter() { this.follow = true; }
  dispose() { cancelAnimationFrame(this.raf); window.removeEventListener('resize', this.resize); this.renderer.dispose(); this.renderer.domElement.remove(); }
  private h(x: number, y: number) { return H_OF(this.terrain[y * this.W + x]); }

  // ------------------------------------------------------------ world
  setWorld(w: WorldData) {
    this.world = w; this.W = w.w; this.H = w.h;
    const bin = atob(w.terrain); this.terrain = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) this.terrain[i] = bin.charCodeAt(i);
    this.buildTerrain(); this.buildObjects();
  }
  private tint(hex: string, season: string, t: number): THREE.Color {
    const c = new THREE.Color(hex);
    if (t === T.Grass || t === T.Forest) {
      if (season === 'winter') c.lerp(new THREE.Color('#e9f0f4'), 0.7);
      else if (season === 'autumn') c.lerp(new THREE.Color('#c88a3a'), 0.4);
      else if (season === 'summer') c.lerp(new THREE.Color('#b5b84a'), 0.18);
      else c.lerp(new THREE.Color('#9fd16a'), 0.15);
    } else if (season === 'winter' && t !== T.Water) c.lerp(new THREE.Color('#f2f6f8'), 0.35);
    return c;
  }
  private buildTerrain() {
    const W = this.W, Hh = this.H, season = this.lastState?.time.season ?? 'spring'; this.season = season;
    const pos: number[] = [], col: number[] = [], nor: number[] = [];
    const quad = (x: number, z: number, h: number, c: THREE.Color) => {
      const v = [[x, h, z], [x, h, z + 1], [x + 1, h, z + 1], [x + 1, h, z]];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...v[i]); col.push(c.r, c.g, c.b); nor.push(0, 1, 0); }
    };
    const side = (x0: number, z0: number, x1: number, z1: number, hTop: number, hBot: number, c: THREE.Color, nx: number, nz: number) => {
      if (hTop <= hBot) return; const v = [[x0, hTop, z0], [x1, hTop, z1], [x1, hBot, z1], [x0, hBot, z0]]; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...v[i]); col.push(c.r * 0.8, c.g * 0.8, c.b * 0.8); nor.push(nx, 0, nz); }
    };
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const t = this.terrain[y * W + x], h = H_OF(t);
      const c = this.tint(BASE[t] ?? '#888', season, t); const v = (hash(x, y) - 0.5) * 0.07; c.offsetHSL(0, 0, v);
      quad(x, y, h, c);
      const nb = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= W || yy >= Hh ? -0.42 : H_OF(this.terrain[yy * W + xx]));
      side(x, y, x + 1, y, h, nb(x, y - 1), c, 0, -1); side(x + 1, y + 1, x, y + 1, h, nb(x, y + 1), c, 0, 1); side(x, y + 1, x, y, h, nb(x - 1, y), c, -1, 0); side(x + 1, y, x + 1, y + 1, h, nb(x + 1, y), c, 1, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (this.terrainMesh) { this.scene.remove(this.terrainMesh); this.terrainMesh.geometry.dispose(); }
    this.terrainMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false }));
    this.terrainMesh.receiveShadow = true; this.scene.add(this.terrainMesh);
  }
  private buildObjects() {
    if (!this.world) return;
    this.dyn.clear(); this.fireLights = [];
    const parts: Part[] = [];
    for (const n of this.world.nodes) parts.push(...nodeParts(n, this.h(n.x, n.y)));
    const near = true;
    const fires: WPiece[] = [], lamps: WPiece[] = [];
    for (const p of this.world.structures) {
      const t = this.terrain[p.y * this.W + p.x];
      parts.push(...pieceParts(p, p.fn === 'bridge' ? -0.1 : H_OF(t), { nearHome: near }));
      if (p.fn === 'fire' && (p.fuel ?? 0) > 0) fires.push(p); if (p.fn === 'lamp') lamps.push(p);
    }
    for (const c of this.world.crops) { const hh = 0.2; const s = c.stage; parts.push({ g: 'cone', c: s >= 3 ? '#e3c24f' : '#5ea646', p: [c.x + 0.5, hh + 0.1 + s * 0.1, c.y + 0.5], s: [0.12 + s * 0.04, 0.2 + s * 0.2, 0.12 + s * 0.04] }); if (s >= 1) parts.push({ g: 'cone', c: s >= 3 ? '#d6b43e' : '#6bb552', p: [c.x + 0.3, hh + 0.08 + s * 0.08, c.y + 0.65], s: [0.1, 0.16 + s * 0.16, 0.1] }); }
    const GC: Record<string, string> = { berries: '#c4283c', fruit: '#e0553c', nuts: '#8a5a2b', mushrooms: '#d9c9a0', herbs: '#4fa35a', grain: '#d8b94a', fish: '#9bb7c8', branch: '#7a5636', log: '#6b4a2b', stone: '#8b8b86', flint: '#4a4e57', clay: '#a8683f', sand: '#e6d79d', reeds: '#7fa14d' };
    for (const g of this.world.ground) parts.push({ g: 'sphere', c: GC[g.item] ?? '#ccc', p: [g.x + 0.5, this.h(g.x, g.y) + 0.12, g.y + 0.5], s: [0.22, 0.18, 0.22] });
    for (const k of KEYS) {
      const items = parts.filter((p) => p.g === k); if (!items.length) continue;
      const im = new THREE.InstancedMesh(this.geos[k], this.mats[k], items.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      items.forEach((it, i) => { e.set(it.r ?? 0, 0, 0); q.setFromEuler(e); m.compose(new THREE.Vector3(...it.p), q, new THREE.Vector3(...it.s)); im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color(it.c)); });
      im.castShadow = k !== 'glow' && k !== 'torus'; im.receiveShadow = k !== 'glow'; im.frustumCulled = false; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.dyn.add(im);
    }
    this.fireLights = [...fires.map((f) => ({ x: f.x + 0.5, z: f.y + 0.5, i: 2.2, c: 0xff9a40 })), ...lamps.map((f) => ({ x: f.x + 0.5, z: f.y + 0.5, i: 1.0, c: 0xffd98a }))].slice(0, this.lights.length).map((f, i) => { const l = this.lights[i]; l.position.set(f.x, 1.0, f.z); l.color.setHex(f.c); return { light: l, base: f.i }; });
    for (let i = this.fireLights.length; i < this.lights.length; i++) this.lights[i].intensity = 0;
    for (const p of Object.values(this.world.places ?? {})) void p;
  }

  // ------------------------------------------------------------ the Resident
  private rebuildBody(form: RState['form']) {
    const key = JSON.stringify(form);
    if (key === this.bodyKey) return; this.bodyKey = key;
    this.body.clear();
    const main = new THREE.Color(form?.color ?? '#cfd3d8'), acc = new THREE.Color(form?.accent ?? '#f1f1ee');
    const shape = form?.shape ?? 'round';
    const dims: Record<string, [number, number, number]> = { round: [0.4, 0.4, 0.4], tall: [0.3, 0.55, 0.3], long: [0.5, 0.32, 0.34], squat: [0.46, 0.3, 0.46] };
    const [rx, ry, rz] = dims[shape];
    const mat = (c: THREE.Color) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    const bodyM = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat(main)); bodyM.scale.set(rx, ry, rz); bodyM.position.y = ry; bodyM.castShadow = true; this.body.add(bodyM);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), mat(acc)); belly.scale.set(rx * 0.7, ry * 0.65, rz * 0.5); belly.position.set(0, ry * 0.85, rz * 0.62); this.body.add(belly);
    for (const s of [-1, 1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b22 })); eye.position.set(s * rx * 0.38, ry * 1.25, rz * 0.82); this.body.add(eye); }
    const feat = (form?.feature ?? '').toLowerCase();
    if (/tuft/.test(feat)) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 6), mat(acc)); t.position.set(0, ry * 2 + 0.1, 0); this.body.add(t); }
    if (/ear/.test(feat)) for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), mat(acc)); e.position.set(s * rx * 0.75, ry * 1.9, 0); this.body.add(e); }
    if (/tail/.test(feat)) { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.4, 4, 8), mat(acc)); t.rotation.x = Math.PI / 3; t.position.set(0, ry * 0.8, -rz * 1.1); this.body.add(t); }
    if (/freckle/.test(feat)) for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), mat(acc)); f.position.set((hash(i, 3) - 0.5) * rx * 1.1, ry * 1.1 + hash(i, 5) * 0.1, rz * 0.9); this.body.add(f); }
    if (/antenna/.test(feat)) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 5), mat(acc)); a.position.set(0, ry * 2 + 0.15, 0); const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff1a0 })); b.position.set(0, ry * 2 + 0.38, 0); this.body.add(a, b); }
    if (/scarf/.test(feat)) { const s = new THREE.Mesh(new THREE.TorusGeometry(Math.max(rx, rz) * 0.82, 0.06, 6, 20), mat(acc)); s.rotation.x = Math.PI / 2; s.position.y = ry * 1.45; this.body.add(s); }
    if (!form) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 6, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; this.body.add(ring); }
  }

  // ------------------------------------------------------------ per-frame
  update(s: RState) {
    this.lastState = s;
    this.rebuildBody(s.form);
    this.target.set(s.x + 0.5, this.h(Math.round(s.x), Math.round(s.y)), s.y + 0.5);
    if (s.time.season !== this.season && this.terrainMesh) this.buildTerrain();
    this.label.textContent = s.name ?? 'Unnamed';
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, this.clock.getDelta()), t = this.clock.elapsedTime;
    const s = this.lastState;
    // body
    const bp = this.body.position; const hh = this.target.y;
    const moving = bp.distanceTo(new THREE.Vector3(this.target.x, hh, this.target.z)) > 0.05;
    bp.x += (this.target.x - bp.x) * Math.min(1, dt * 3); bp.z += (this.target.z - bp.z) * Math.min(1, dt * 3); bp.y += (hh - bp.y) * Math.min(1, dt * 6);
    if (moving) { const ang = Math.atan2(this.target.x - bp.x, this.target.z - bp.z); let d = ang - this.body.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.body.rotation.y += d * Math.min(1, dt * 8); }
    const st = s?.status ?? 'idle';
    let bob = 0, sq = 1, roll = 0, lift = 0;
    if (st === 'walking' || moving) { bob = Math.abs(Math.sin(t * 9)) * 0.12; sq = 1 + Math.sin(t * 18) * 0.04; }
    else if (st === 'working') { bob = Math.abs(Math.sin(t * 5)) * 0.07; roll = Math.sin(t * 5) * 0.12; }
    else if (st === 'sleeping') { roll = Math.PI / 2.4; lift = -0.05; sq = 1 + Math.sin(t * 1.4) * 0.03; }
    else if (st === 'resting') { sq = 1 + Math.sin(t * 1.6) * 0.04; }
    else { sq = 1 + Math.sin(t * 2.2) * 0.02; }
    this.body.children.forEach((c, i) => { if (i === 0) c.scale.y = (c.userData.sy ??= c.scale.y) * sq; });
    this.body.position.y += bob + lift; this.body.rotation.z += (roll - this.body.rotation.z) * Math.min(1, dt * 5);
    // label
    const v = this.body.position.clone().add(new THREE.Vector3(0, 1.5, 0)).project(this.camera);
    this.label.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2) * this.host.clientWidth}px, ${((1 - v.y) / 2) * this.host.clientHeight}px)`; this.label.style.display = v.z < 1 ? 'block' : 'none';
    // camera follow
    if (this.follow) { const d = this.target.clone().sub(this.controls.target); this.controls.target.add(d.multiplyScalar(Math.min(1, dt * 2.5))); this.camera.position.add(d.multiplyScalar(0)); }
    // time of day
    const daylight = s?.time.daylight ?? 1, hour = s ? s.time.hour + s.time.minute / 60 : 12;
    const sunA = ((hour - 6) / 12) * Math.PI;
    this.sun.position.set(this.controls.target.x + Math.cos(sunA) * 30, Math.max(3, Math.sin(sunA) * 35 + 6), this.controls.target.z + 12); this.sun.target.position.copy(this.controls.target);
    const day = new THREE.Color(0xcfe3f2), dusk = new THREE.Color(0xf0a070), night = new THREE.Color(0x0e1530);
    const horizon = Math.max(0, 1 - Math.abs(daylight - 0.35) * 5);
    const sky = night.clone().lerp(day, Math.min(1, daylight * 1.3)).lerp(dusk, horizon * 0.45);
    const wx = s?.weather ?? 'clear'; if (wx === 'rain' || wx === 'storm' || wx === 'cloudy' || wx === 'fog' || wx === 'snow') sky.lerp(new THREE.Color(wx === 'snow' ? 0xdfe6ec : 0x8c97a4), wx === 'cloudy' ? 0.35 : 0.55 * (wx === 'fog' ? 0.8 : 1));
    (this.scene.background as THREE.Color).copy(sky); (this.scene.fog as THREE.Fog).color.copy(sky);
    (this.scene.fog as THREE.Fog).near = wx === 'fog' ? 6 : 40; (this.scene.fog as THREE.Fog).far = wx === 'fog' ? 38 : wx === 'rain' || wx === 'storm' ? 70 : 120;
    this.sun.intensity = 0.12 + daylight * 1.35 * (wx === 'clear' ? 1 : 0.6); this.sun.color.setHex(horizon > 0.3 ? 0xffc890 : 0xfff4e0);
    this.hemi.intensity = 0.22 + daylight * 0.5; (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, 0.9 - daylight * 2.2) * (wx === 'clear' ? 1 : 0.2);
    for (const f of this.fireLights) f.light.intensity = (f.base * (0.55 + (1 - daylight) * 0.9)) * (0.85 + Math.sin(t * 13 + f.base * 3) * 0.1 + Math.sin(t * 7.3) * 0.05);
    this.water.position.y = -0.16 + Math.sin(t * 0.8) * 0.015;
    // weather particles
    const kind = wx === 'rain' || wx === 'storm' ? 'rain' : wx === 'snow' ? 'snow' : 'none';
    const pm = this.weatherPts.material as THREE.PointsMaterial; const arr = (this.weatherPts.geometry.attributes.position as THREE.BufferAttribute);
    if (kind !== this.rainKind) { this.rainKind = kind; pm.color.setHex(kind === 'snow' ? 0xffffff : 0xbfd8ff); pm.size = kind === 'snow' ? 0.14 : 0.07; for (let i = 0; i < arr.count; i++) arr.setXYZ(i, this.controls.target.x + (Math.random() - 0.5) * 36, Math.random() * 16, this.controls.target.z + (Math.random() - 0.5) * 36); }
    pm.opacity = kind === 'none' ? 0 : 0.75;
    if (kind !== 'none') { const fall = (kind === 'snow' ? 1.6 : 16) * dt; for (let i = 0; i < arr.count; i++) { let y = arr.getY(i) - fall, x = arr.getX(i) + (kind === 'snow' ? Math.sin(t + i) * 0.01 : 0.02); if (y < 0) { y = 16; x = this.controls.target.x + (Math.random() - 0.5) * 36; arr.setZ(i, this.controls.target.z + (Math.random() - 0.5) * 36); } arr.setXYZ(i, x, y, arr.getZ(i)); } arr.needsUpdate = true; }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
