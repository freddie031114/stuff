import { CreatureLayer, type CView } from './creatures3d';
import { NeighborLayer, type NView } from './neighbors3d';
import * as THREE from 'three';
import { IsleLayer, type IsleView } from './islands3d';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RState } from './net';
import { Rig } from './rig';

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
  private body: THREE.Group; private rig: Rig; private bodyKey = ''; private target = new THREE.Vector3(28.5, 0, 28.5); private lastState: RState | null = null;
  private weatherPts: THREE.Points; private rainKind = 'clear'; private clock = new THREE.Clock(); private season = ''; private follow = true; private raf = 0;
  private nameText = 'Unnamed'; private chatting = false;
  setChatting(on: boolean) { this.chatting = on; this.paintLabel(); }
  private paintLabel() { this.label.textContent = this.nameText; this.label.classList.toggle('chatting', this.chatting); if (this.chatting) { const b = document.createElement('span'); b.className = 'chatdots'; b.textContent = ' · talking with someone'; this.label.appendChild(b); } }
  private label: HTMLElement; private fireLights: Array<{ light: THREE.PointLight; base: number }> = [];
  private stars: THREE.Points;
  // --- the director, moods, sky events, finds and replays
  private framed = false;
  mode: 'auto' | 'follow' | 'free' = 'auto'; onMode: (m: 'auto' | 'follow' | 'free') => void = () => {};
  private camAngle = 0.9; private camDist = 15; private closeUntil = 0; private focus: { v: THREE.Vector3; until: number; dist: number } | null = null;
  private tone: 'low' | 'tense' | 'calm' | 'bright' = 'calm'; private toneK = { warm: 0, cool: 0, red: 0 }; private halo: THREE.Mesh; private haloLight: THREE.PointLight;
  private sky: string | null = null; private skyA = 0; private skyKind = ''; private skyGroup = new THREE.Group(); private skyBits: Record<string, any> = {};
  private creatures = new CreatureLayer((x, z) => this.h(Math.max(0, Math.min(this.W - 1, Math.floor(x))), Math.max(0, Math.min(this.H - 1, Math.floor(z))))); private realCreatures = 0; private neighbors = new NeighborLayer((x, z) => this.h(Math.max(0, Math.min(this.W - 1, Math.floor(x))), Math.max(0, Math.min(this.H - 1, Math.floor(z)))));
  private critter = new THREE.Group(); private critterBody!: THREE.Mesh; private critterHead!: THREE.Mesh;
  private extras = new THREE.Group(); private spinners: Array<{ o: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }> = []; private beaconLights: THREE.Mesh[] = []; private extrasKey = '';
  private foundGroup = new THREE.Group(); private foundKey = ''; private replayS: { pts: THREE.Vector3[]; t0: number; ghost: THREE.Mesh; ring: THREE.Mesh; line: THREE.Line; end: number } | null = null;
  reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    this.controls.addEventListener('start', () => { clearTimeout(this.backT); this.focus = null; this.setMode('free'); });
    this.controls.addEventListener('end', () => { clearTimeout(this.backT); this.backT = setTimeout(() => { if (this.mode === 'free') this.setMode('auto'); }, 7000); });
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
    this.body = new THREE.Group(); this.scene.add(this.body); this.rig = new Rig(this.body, this.scene);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffa850, 0, 9, 1.6); this.lights.push(l); this.scene.add(l); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(900 * 3), 3));
    this.weatherPts = new THREE.Points(wg, new THREE.PointsMaterial({ color: 0xbfd8ff, size: 0.09, transparent: true, opacity: 0.0 })); this.weatherPts.frustumCulled = false; this.scene.add(this.weatherPts);
    const sg = new THREE.BufferGeometry(); const sp = new Float32Array(400 * 3); for (let i = 0; i < 400; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 + 0.1; sp[i * 3] = Math.cos(a) * Math.cos(e) * 150 + 28; sp[i * 3 + 1] = Math.sin(e) * 150; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 150 + 28; }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })); this.scene.add(this.stars);
    this.resize(); window.addEventListener('resize', this.resize);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); this.halo.rotation.x = -Math.PI / 2; this.scene.add(this.halo);
    this.haloLight = new THREE.PointLight(0xffffff, 0, 6, 1.5); this.scene.add(this.haloLight);
    this.scene.add(this.isles.group, this.skyGroup, this.foundGroup, this.extras, this.critter, this.creatures.group, this.neighbors.group); this.critter.visible = false; this.buildCritter(); this.buildSky();
    this.bodyKey = ''; this.rebuildBody(null);
    this.loop();
  }
  resize = () => { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); };
  private backT: any = 0;
  recenter() { this.setMode('follow'); }
  /** one tap: bring Kami back into the middle of the screen right now, and keep following */
  findKami() { clearTimeout(this.backT); this.setMode('auto'); const b = this.body.position, d = new THREE.Vector3(b.x, this.target.y, b.z).sub(this.controls.target); this.controls.target.add(d); this.camera.position.add(d); if (this.camera.position.distanceTo(this.controls.target) > 22) { const off = this.camera.position.clone().sub(this.controls.target).setLength(16); this.camera.position.copy(this.controls.target).add(off); } }
  /** where is Kami on screen? (for the 'find Kami' hint) */
  kamiOnScreen(): boolean { const v = this.body.position.clone().add(new THREE.Vector3(0, 0.8, 0)).project(this.camera); return v.z < 1 && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.92; }
  /** a tap on the scene: which character is nearest the finger (within 46 px)? */
  pick(cx: number, cy: number): { kind: 'kami' } | { kind: 'neighbor'; id: string } | { kind: 'creature'; id: number; k: string } | null {
    const r = this.renderer.domElement.getBoundingClientRect(), px = (v: THREE.Vector3) => { const p = v.clone().add(new THREE.Vector3(0, 0.5, 0)).project(this.camera); return p.z < 1 ? Math.hypot(((p.x + 1) / 2) * r.width + r.left - cx, ((1 - p.y) / 2) * r.height + r.top - cy) : 1e9; };
    let best: any = null, bd = 46; const take = (d: number, v: any) => { if (d < bd) { bd = d; best = v; } };
    take(px(this.body.position), { kind: 'kami' });
    this.neighbors.each((id, pos) => take(px(pos), { kind: 'neighbor', id }));
    this.creatures.each((id, k, pos) => take(px(pos) + 6, { kind: 'creature', id, k }));
    return best;
  }
  setMode(m: 'auto' | 'follow' | 'free') { this.mode = m; this.follow = m !== 'free'; if (m !== 'free') this.focus = null; this.onMode(m); }
  /** Cut in close for a few seconds (something notable just happened). */
  closeUp(seconds = 7) { if (this.mode === 'auto') this.closeUntil = this.clock.elapsedTime + seconds; }
  /** Fly to a spot and look at it for a while (jump-to-moment). */
  flyTo(x: number, y: number, seconds = 9, dist = 11) { this.focus = { v: new THREE.Vector3(x + 0.5, this.h(Math.round(x), Math.round(y)), y + 0.5), until: this.clock.elapsedTime + seconds, dist }; this.mode = 'free'; this.follow = false; this.onMode('free'); }
  setTone(t: 'low' | 'tense' | 'calm' | 'bright') { this.tone = t; }
  setSky(kind: string | null) { if (kind !== this.sky) { this.sky = kind; if (kind) this.skyKind = kind; } }
  setFound(list: Array<{ id: number; kind: string; x: number; y: number }>) {
    const key = list.map((f) => f.id).join(','); if (key === this.foundKey) return; this.foundKey = key;
    this.foundGroup.clear();
    for (const f of list) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc860, emissiveIntensity: 1.2, roughness: 0.3 })); m.position.set(f.x + 0.5, this.h(Math.round(f.x), Math.round(f.y)) + 0.55, f.y + 0.5); m.userData.f = f.id; this.foundGroup.add(m); }
  }
  /** Replay a highlight: a ghost walks the trail, then a ring pulses where it happened. */
  replay(m: { x: number; y: number; trail: Array<[number, number]> }) {
    if (this.replayS) this.stopReplay();
    const pts0 = [...m.trail.map(([x, y]) => new THREE.Vector3(x + 0.5, this.h(Math.round(x), Math.round(y)) + 0.35, y + 0.5)), new THREE.Vector3(m.x + 0.5, this.h(Math.round(m.x), Math.round(m.y)) + 0.35, m.y + 0.5)]; const pts = pts0.length < 2 ? [pts0[0], pts0[0].clone()] : pts0;
    const ghost = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 9), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 32), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.copy(pts[pts.length - 1]);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.6 }));
    this.scene.add(ghost, ring, line); ghost.position.copy(pts[0]);
    this.replayS = { pts, t0: this.clock.elapsedTime, ghost, ring, line, end: this.clock.elapsedTime + 3 + Math.min(4, pts.length * 0.35) + 4 };
    this.flyTo(m.x, m.y, 11, 12);
  }
  stopReplay() { const r = this.replayS; if (!r) return; for (const o of [r.ghost, r.ring, r.line]) { this.scene.remove(o); (o as any).geometry?.dispose(); ((o as any).material as THREE.Material)?.dispose(); } this.replayS = null; }
  private buildSky() {
    const g = this.skyGroup, B = this.skyBits;
    // aurora: a wavy glowing curtain behind the island
    const auroraMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { t: { value: 0 }, a: { value: 0 } },
      vertexShader: 'varying vec2 vUv; uniform float t; void main(){ vUv=uv; vec3 p=position; p.z+=sin(p.x*0.09+t*0.6)*5.0+sin(p.x*0.23-t*0.9)*1.6; p.y+=sin(p.x*0.15+t*0.4)*1.6; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);} ',
      fragmentShader: 'varying vec2 vUv; uniform float t; uniform float a; void main(){ float band=smoothstep(0.0,0.25,vUv.y)*smoothstep(1.0,0.55,vUv.y); float rays=0.55+0.45*sin(vUv.x*60.0+t*1.5+sin(vUv.x*9.0+t)*2.0); vec3 c=mix(vec3(0.15,1.0,0.55),vec3(0.6,0.25,1.0),vUv.y); gl_FragColor=vec4(c*band*rays,band*rays*a*0.75);} ' });
    const aurora = new THREE.Mesh(new THREE.PlaneGeometry(150, 28, 60, 1), auroraMat); aurora.position.set(28, 24, -34); aurora.frustumCulled = false; g.add(aurora); B.aurora = aurora;
    // fireflies
    const ffG = new THREE.BufferGeometry(); ffG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(70 * 3), 3));
    const ff = new THREE.Points(ffG, new THREE.PointsMaterial({ color: 0xffec8a, size: 0.32, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); ff.frustumCulled = false; g.add(ff); B.fireflies = ff; B.ffSeed = Array.from({ length: 70 }, () => [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 2.2 + 0.3]);
    // meteors
    B.meteors = []; for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 7), new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.userData = { t: Math.random() * 3, sx: 0, sy: 0, sz: 0 }; g.add(m); B.meteors.push(m); }
    // rainbow
    B.rainbow = new THREE.Group(); ['#ff4b4b', '#ff9a3c', '#ffe24a', '#58d46a', '#4aa8ff', '#5560e8', '#a45be0'].forEach((c, i) => { const arc = new THREE.Mesh(new THREE.TorusGeometry(34 - i * 0.9, 0.45, 6, 60, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false })); B.rainbow.add(arc); }); B.rainbow.position.set(28, -3, -30); g.add(B.rainbow);
    // bloom: coloured specks on the ground near the resident
    const bl = new THREE.BufferGeometry(); const bp = new Float32Array(260 * 3), bc = new Float32Array(260 * 3); const pal = ['#ff7aa8', '#ffd45a', '#ffffff', '#b58cff', '#ff9a5a'].map((c) => new THREE.Color(c)); for (let i = 0; i < 260; i++) { const c = pal[i % pal.length]; bc.set([c.r, c.g, c.b], i * 3); }
    bl.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bl.setAttribute('color', new THREE.BufferAttribute(bc, 3)); const bloom = new THREE.Points(bl, new THREE.PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, opacity: 0, depthWrite: false })); bloom.frustumCulled = false; g.add(bloom); B.bloom = bloom;
    // comet
    const comet = new THREE.Group(); comet.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })), (() => { const t = new THREE.Mesh(new THREE.ConeGeometry(0.8, 22, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide })); t.position.set(9, 6, 0); t.rotation.z = -Math.PI / 2 + 0.5; return t; })()); comet.position.set(2, 34, -40); B.comet = comet; g.add(comet);
    for (const k of ['aurora', 'fireflies', 'rainbow', 'bloom', 'comet']) B[k].visible = false; for (const m of B.meteors) m.visible = false;
  }
  private tickSky(dt: number, t: number) {
    const B = this.skyBits, want = this.sky ? 1 : 0; this.skyA += (want - this.skyA) * Math.min(1, dt * 0.8);
    const k = this.sky ?? this.skyKind, a = this.skyA, c = this.controls.target;
    for (const n of ['aurora', 'fireflies', 'rainbow', 'bloom', 'comet']) B[n].visible = a > 0.02 && ((n === 'aurora' && k === 'aurora') || (n === 'fireflies' && k === 'fireflies') || (n === 'rainbow' && k === 'rainbow') || (n === 'bloom' && k === 'bloom') || (n === 'comet' && k === 'comet'));
    B.aurora.material.uniforms.t.value = t; B.aurora.material.uniforms.a.value = a; B.aurora.position.x = c.x;
    const ff = B.fireflies as THREE.Points; if (ff.visible) { const arr = ff.geometry.attributes.position as THREE.BufferAttribute; B.ffSeed.forEach((s: number[], i: number) => arr.setXYZ(i, c.x + s[2] + Math.sin(t * 0.5 + s[0]) * 2.2, 0.8 + Math.abs(Math.sin(t * 0.7 + s[1])) * 2.6, c.z + s[3] + Math.cos(t * 0.4 + s[0]) * 2.2)); arr.needsUpdate = true; (ff.material as THREE.PointsMaterial).opacity = a * (0.55 + 0.45 * Math.sin(t * 3)); }
    for (const mt of B.meteors as THREE.Mesh[]) { const vis = k === 'meteors' && a > 0.02; mt.visible = vis; if (!vis) continue; const u = mt.userData; u.t -= dt; if (u.t <= 0 && (mt.material as THREE.MeshBasicMaterial).opacity <= 0.01) { u.t = 0.6 + Math.random() * 2.2; u.life = 0; u.sx = c.x + (Math.random() - 0.2) * 70; u.sy = 36 + Math.random() * 14; u.sz = c.z - 40 - Math.random() * 20; } u.life = (u.life ?? 9) + dt; const p = Math.min(1, u.life / 0.9); mt.position.set(u.sx - p * 28, u.sy - p * 22, u.sz); mt.rotation.z = -0.65; (mt.material as THREE.MeshBasicMaterial).opacity = p < 1 ? Math.sin(p * Math.PI) * a * 0.9 : 0; }
    B.rainbow.children.forEach((m: THREE.Mesh) => ((m.material as THREE.MeshBasicMaterial).opacity = a * 0.42)); B.rainbow.position.x = c.x; B.rainbow.position.z = c.z - 28;
    const bl = B.bloom as THREE.Points; if (bl.visible) { const arr = bl.geometry.attributes.position as THREE.BufferAttribute; if (!bl.userData.c || Math.hypot(bl.userData.c[0] - c.x, bl.userData.c[1] - c.z) > 4) { bl.userData.c = [c.x, c.z]; for (let i = 0; i < arr.count; i++) { const ang = Math.random() * 6.28, r = 2 + Math.random() * 11, x = c.x + Math.cos(ang) * r, z = c.z + Math.sin(ang) * r; arr.setXYZ(i, x, this.h(Math.max(0, Math.min(this.W - 1, Math.round(x))), Math.max(0, Math.min(this.H - 1, Math.round(z)))) + 0.08, z); } arr.needsUpdate = true; } (bl.material as THREE.PointsMaterial).opacity = a * 0.95; }
    if (B.comet.visible) { B.comet.position.set(c.x - 14 + t * 0.15 % 6, 34 - t * 0.05 % 3, c.z - 42); }
  }

  dispose() { cancelAnimationFrame(this.raf); window.removeEventListener('resize', this.resize); this.renderer.dispose(); this.renderer.domElement.remove(); }
  /**
   * What it has made out in the world: carvings and paintings (standing slabs), beacons (a tall post with a lamp that pulses), machines
   * (a windmill and a water wheel turn, a kite hangs on a pole, a music box sits on a stone), shrines (a cairn), traps (a ring of sticks),
   * time capsules (a mound), and the specimen cabinet near the home. All small, instanced-free meshes (a few dozen at most).
   */
  private rod: THREE.Group | null = null; private isles = new IsleLayer(); private trip: { to: number | null; label: string } | null = null;
  setIslands(d: { islands: IsleView[]; trip: { to: number | null; label: string } | null } | null) { if (!d) return; this.isles.set(d.islands); this.trip = d.trip; }
  private lastExtras: any = null; private raft: { g: THREE.Group; shore: THREE.Vector3; ride: THREE.Vector3 } | null = null; private boating = false; private raftGoal: THREE.Vector3 | null = null;
  /** a failed build is retried on the next poll: the key used to be remembered even when drawing threw, so everything after the failure (the raft) never appeared */
  setExtras(x: { marks: any[]; beacons: any[]; machines: any[]; shrines: any[]; traps: any[]; capsules: any[]; specimens: number; raft?: boolean; bridges?: any[]; glow?: { x: number; y: number; r: number } | null; kite?: { x: number; y: number } | null; bowl?: number } | null) { if (!x) return; this.lastExtras = x; if (!this.terrain || !this.world) return; const key = JSON.stringify(x); if (key === this.extrasKey) return; try { this.buildExtras(x); } catch (e) { this.extrasKey = ''; console.error('extras', e); } }
  private buildExtras(x: { marks: any[]; beacons: any[]; machines: any[]; shrines: any[]; traps: any[]; capsules: any[]; specimens: number; raft?: boolean; bridges?: any[]; glow?: { x: number; y: number; r: number } | null; kite?: { x: number; y: number } | null; bowl?: number }) {
    this.extrasKey = JSON.stringify(x);
    this.extras.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
    this.extras.clear(); this.raft = null; this.spinners = []; this.beaconLights = [];
    const inside = (a: number, b: number) => a >= 0 && b >= 0 && a < this.W && b < this.H;
    const std = (c: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number, parent: THREE.Object3D = this.extras) => { const me = new THREE.Mesh(g, m); me.position.set(px, py, pz); me.castShadow = true; parent.add(me); return me; };
    const at = (o: { x: number; y: number }) => ({ x: o.x + 0.5, z: o.y + 0.5, y: inside(o.x, o.y) ? this.h(o.x, o.y) : 0 });
    for (const m of x.marks) { if (!inside(m.x, m.y)) continue; const p = at(m); const rot = hash(m.id, 4) * Math.PI;
      if (m.kind === 'carving') { const slab = add(new THREE.BoxGeometry(0.5, 0.7, 0.14), std('#8d8a82'), p.x, p.y + 0.35, p.z); slab.rotation.y = rot; const notch = add(new THREE.BoxGeometry(0.28, 0.04, 0.02), std('#4f4c46'), 0, 0.1, 0.075, slab); add(new THREE.BoxGeometry(0.04, 0.26, 0.02), std('#4f4c46'), -0.08, 0.0, 0.075, slab); void notch; }
      else { const c = new THREE.Color().setHSL(m.hue / 360, 0.6, 0.55); const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = rot; this.extras.add(g); add(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5), std('#6b4a2b'), -0.3, 0.4, 0, g); add(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5), std('#6b4a2b'), 0.3, 0.4, 0, g); add(new THREE.BoxGeometry(0.7, 0.5, 0.03), std('#efe6d2'), 0, 0.55, 0, g); add(new THREE.SphereGeometry(0.12, 8, 6), std(c), -0.1, 0.58, 0.03, g); add(new THREE.SphereGeometry(0.09, 8, 6), std(c.clone().offsetHSL(0.3, 0, 0)), 0.14, 0.5, 0.03, g); } }
    for (const b of x.beacons) { if (!inside(b.x, b.y)) continue; const p = at(b); add(new THREE.CylinderGeometry(0.05, 0.08, 1.8, 6), std('#5b4630'), p.x, p.y + 0.9, p.z); const lamp = add(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd36a }), p.x, p.y + 1.9, p.z); lamp.castShadow = false; this.beaconLights.push(lamp); }
    for (const m of x.machines) { if (!inside(m.x, m.y)) continue; const p = at(m); const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); this.extras.add(g);
      if (m.kind === 'windmill') { add(new THREE.CylinderGeometry(0.2, 0.34, 1.4, 8), std('#cdbb94'), 0, 0.7, 0, g); add(new THREE.ConeGeometry(0.3, 0.4, 8), std('#8a4b34'), 0, 1.6, 0, g); const hub = new THREE.Group(); hub.position.set(0, 1.35, 0.3); g.add(hub); for (let i = 0; i < 4; i++) { const bl = add(new THREE.BoxGeometry(0.08, 0.7, 0.02), std('#efe6d2'), 0, 0, 0, hub); const a = (i * Math.PI) / 2; bl.position.set(Math.sin(a) * 0.36, Math.cos(a) * 0.36, 0); bl.rotation.z = -a; } this.spinners.push({ o: hub, axis: 'z', speed: 1.2 }); }
      else if (m.kind === 'water wheel') { add(new THREE.BoxGeometry(0.5, 0.5, 0.3), std('#8a6a45'), 0, 0.25, -0.4, g); const hub = new THREE.Group(); hub.position.set(0, 0.5, 0); g.add(hub); const ring = add(new THREE.TorusGeometry(0.42, 0.04, 6, 16), std('#6b4a2b'), 0, 0, 0, hub); void ring; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; const pd = add(new THREE.BoxGeometry(0.1, 0.18, 0.12), std('#7a5636'), Math.sin(a) * 0.42, Math.cos(a) * 0.42, 0, hub); pd.rotation.z = -a; } this.spinners.push({ o: hub, axis: 'z', speed: 0.8 }); }
      else if (m.kind === 'kite') { add(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 5), std('#6b4a2b'), 0, 0.9, 0, g); const k = add(new THREE.OctahedronGeometry(0.3), std('#e0553c', { side: THREE.DoubleSide }), 0.2, 1.9, 0, g); k.scale.set(1, 1.4, 0.15); this.spinners.push({ o: k, axis: 'z', speed: 0.15 }); }
      else { add(new THREE.DodecahedronGeometry(0.35), std('#8b8b86'), 0, 0.25, 0, g); add(new THREE.BoxGeometry(0.34, 0.2, 0.26), std('#a0703c'), 0, 0.6, 0, g); add(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 5), std('#d9c9a0'), 0.22, 0.62, 0, g); } }
    for (const h of x.shrines) { if (!inside(h.x, h.y)) continue; const p = at(h); for (let i = 0; i < Math.min(5, 2 + Math.floor(h.gifts / 2)); i++) add(new THREE.DodecahedronGeometry(0.28 - i * 0.04), std('#9a978f'), p.x + (hash(h.x, i) - 0.5) * 0.1, p.y + 0.12 + i * 0.2, p.z); add(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }), p.x, p.y + 0.15 + Math.min(5, 2 + Math.floor(h.gifts / 2)) * 0.2, p.z); }
    for (const t of x.traps) { if (!inside(t.x, t.y)) continue; const p = at(t); const r = add(new THREE.TorusGeometry(0.3, 0.025, 5, 12), std('#6b4a2b'), p.x, p.y + 0.04, p.z); r.rotation.x = Math.PI / 2; }
    for (const c of x.capsules) { if (!inside(c.x, c.y)) continue; const p = at(c); const m = add(new THREE.SphereGeometry(0.3, 8, 6), std('#6b5236'), p.x, p.y, p.z); m.scale.set(1, 0.3, 1); add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4), std('#8a6a45'), p.x + 0.2, p.y + 0.15, p.z); }
    // the raft it built: four logs lashed together, afloat at the water's edge nearest to home
    if (x.raft) {
      const hm = this.world?.places?.home ?? { x: this.W / 2, y: this.H / 2 }; let best: { x: number; y: number; d: number } | null = null;
      for (let yy = 0; yy < this.H; yy++) for (let xx = 0; xx < this.W; xx++) if (this.terrain[yy * this.W + xx] === T.Water) { const d = Math.hypot(xx - hm.x, yy - hm.y); if (!best || d < best.d) best = { x: xx, y: yy, d }; }
      if (best) { const g = new THREE.Group(); g.position.set(best.x + 0.5, -0.18, best.y + 0.5); g.rotation.y = 0.5; g.scale.setScalar(1.5); this.extras.add(g);
        // where it rides: the open-water tile nearest the landing, so "drifting on the raft" is seen as the raft and Kami out on the water
        const wat = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < this.W && yy < this.H && this.terrain[yy * this.W + xx] === T.Water;
        let ride = { x: best.x, y: best.y, d: 1e9 };
        for (let yy = best.y - 7; yy <= best.y + 7; yy++) for (let xx = best.x - 7; xx <= best.x + 7; xx++) { let ok = true; for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) if (!wat(xx + dx, yy + dy)) { ok = false; break; } const d = Math.hypot(xx - best.x, yy - best.y); if (ok && d < ride.d) ride = { x: xx, y: yy, d }; }
        this.raft = { g, shore: new THREE.Vector3(best.x + 0.5, -0.18, best.y + 0.5), ride: new THREE.Vector3(ride.x + 0.5, -0.18, ride.y + 0.5) };
        for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), std('#7a5a3a'), -0.27 + i * 0.18, 0.03, 0, g).rotation.x = Math.PI / 2;
        add(new THREE.BoxGeometry(0.7, 0.03, 0.12), std('#a07a4a'), 0, 0.12, 0.18, g); add(new THREE.BoxGeometry(0.7, 0.03, 0.12), std('#a07a4a'), 0, 0.12, -0.18, g); }
    }
    // a rope bridge over narrow water: planks along the line between the two banks, two rope rails
    for (const b of x.bridges ?? []) { if (!inside(b.ax, b.ay) || !inside(b.bx, b.by)) continue; const n = Math.max(2, Math.round(Math.hypot(b.bx - b.ax, b.by - b.ay) * 3)); const a0 = at({ x: b.ax, y: b.ay }), b0 = at({ x: b.bx, y: b.by }); const ang = Math.atan2(b0.x - a0.x, b0.z - a0.z);
      for (let i = 0; i <= n; i++) { const f = i / n, px = a0.x + (b0.x - a0.x) * f, pz = a0.z + (b0.z - a0.z) * f, py = Math.max(a0.y, b0.y) + 0.12 - Math.sin(f * Math.PI) * 0.06; const pl = add(new THREE.BoxGeometry(0.46, 0.04, 0.2), std('#8a6a45'), px, py, pz); pl.rotation.y = ang; }
      for (const side of [-0.24, 0.24]) { const sx = Math.cos(ang) * side, sz = -Math.sin(ang) * side, A = new THREE.Vector3(a0.x + sx, Math.max(a0.y, b0.y) + 0.32, a0.z + sz), B = new THREE.Vector3(b0.x + sx, Math.max(a0.y, b0.y) + 0.32, b0.z + sz); const g = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, A.distanceTo(B), 4), std('#d9c9a0')); g.position.copy(A).add(B).multiplyScalar(0.5); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); this.extras.add(g); } }
    // a lit lamp at home at night: a warm glow that widens what it can see
    const hm2 = this.world?.places?.home;
    if (x.glow && hm2) { const l = new THREE.PointLight(0xffc870, 2.2, 7, 1.6); const hy = inside(Math.floor(hm2.x), Math.floor(hm2.y)) ? this.h(Math.floor(hm2.x), Math.floor(hm2.y)) : 0; l.position.set(hm2.x + 1.2, hy + 1.1, hm2.y + 0.4); this.extras.add(l); add(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe08a }), hm2.x + 1.2, hy + 0.9, hm2.y + 0.4); }
    // the kite it built, flying over home on a long string (the string is a thin line down to a hand-height point)
    if (x.kite && hm2) { const hy = inside(Math.floor(hm2.x), Math.floor(hm2.y)) ? this.h(Math.floor(hm2.x), Math.floor(hm2.y)) : 0; const g = new THREE.Group(); g.position.set(hm2.x + 4, hy + 5.5, hm2.y - 2); this.extras.add(g);
      const k = add(new THREE.OctahedronGeometry(0.5), std('#e0553c', { side: THREE.DoubleSide, emissive: '#7a2a1c' }), 0, 0, 0, g); k.scale.set(1, 1.4, 0.12); this.spinners.push({ o: k, axis: 'z', speed: 0.15 });
      for (let i = 1; i <= 3; i++) add(new THREE.BoxGeometry(0.18, 0.1, 0.02), std(i % 2 ? '#ffd36a' : '#5ec2a8'), 0.02 * i, -0.9 - i * 0.28, 0, g);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 6.4, 3), std('#e8e0cc')); str.position.set(hm2.x + 3.1, hy + 2.9, hm2.y - 1.4); str.rotation.set(0.55, 0, -0.5); this.extras.add(str); }
    const home = this.world?.places?.home;
    if (home && x.specimens > 0) { const hx = home.x + 3.5, hz = home.y - 1.5; const hh = inside(Math.floor(hx), Math.floor(hz)) ? this.h(Math.floor(hx), Math.floor(hz)) : 0; add(new THREE.BoxGeometry(0.7, 1.1, 0.35), std('#7a5a3a'), hx, hh + 0.55, hz); for (let i = 0; i < Math.min(12, x.specimens); i++) add(new THREE.SphereGeometry(0.06, 6, 5), std(new THREE.Color().setHSL((i * 0.13) % 1, 0.5, 0.6)), hx - 0.22 + (i % 4) * 0.15, hh + 0.3 + Math.floor(i / 4) * 0.3, hz + 0.19); }
  }
  /** a small celebration: a burst of warm sparks that rise and fade around it (skipped with reduce-motion) */
  private burst: { pts: THREE.Points; vel: Float32Array; t0: number } | null = null;
  celebrate() {
    if (this.reduceMotion) return;
    if (this.burst) { this.scene.remove(this.burst.pts); this.burst.pts.geometry.dispose(); }
    const n = 70, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), b = this.body.position;
    for (let i = 0; i < n; i++) { pos[i * 3] = b.x; pos[i * 3 + 1] = b.y + 0.8; pos[i * 3 + 2] = b.z; const a = Math.random() * 6.28, s = 0.8 + Math.random() * 1.6; vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = 1.6 + Math.random() * 2.2; vel[i * 3 + 2] = Math.sin(a) * s; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd36a, size: 0.14, transparent: true, opacity: 1, depthWrite: false })); this.scene.add(pts);
    this.burst = { pts, vel, t0: this.clock.elapsedTime };
  }
  private tickBurst(dt: number, t: number) {
    const B = this.burst; if (!B) return; const age = t - B.t0;
    if (age > 3.2) { this.scene.remove(B.pts); B.pts.geometry.dispose(); this.burst = null; return; }
    const a = B.pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) { B.vel[i * 3 + 1] -= 2.6 * dt; a.setXYZ(i, a.getX(i) + B.vel[i * 3] * dt, a.getY(i) + B.vel[i * 3 + 1] * dt, a.getZ(i) + B.vel[i * 3 + 2] * dt); }
    a.needsUpdate = true; (B.pts.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - age / 3.2);
  }
  nLast: NView[] = []; cLast: CView[] = [];
  setNeighbors(list: NView[] | null) { this.nLast = list ?? []; this.neighbors.setList(list ?? []); }
  setCreatures(list: CView[] | null) { this.cLast = list ?? []; this.realCreatures = list?.length ?? 0; this.creatures.setList(list ?? []); }
  private tickExtras(t: number) {
    if (this.reduceMotion) return;
    for (const s of this.spinners) s.o.rotation[s.axis] = s.speed === 0.15 ? Math.sin(t * 1.3) * 0.25 : t * s.speed;
    this.beaconLights.forEach((m, i) => { const k = 0.75 + 0.25 * Math.sin(t * 2 + i); m.scale.setScalar(k); });
  }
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
  /**
   * The home garden: small flowers and tufts around the home that spread as the days pass (about 5 plants on its first day, up to ~50 after
   * two months), in the colours of the season; in winter only low snow mounds are left. Drawn from the day count and season alone, so it
   * grows the same way for everyone and costs nothing on the server.
   */
  /** a small recurring visitor to the home: a wren hopping about in the day (spring to autumn), a fox at dusk in winter. Purely visual. */
  private buildCritter() {
    const mk = (c: number, r: number) => new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    this.critterBody = mk(0x8a6a48, 0.11); this.critterHead = mk(0x8a6a48, 0.07); this.critterHead.position.set(0.1, 0.07, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0xe8b84a })); beak.rotation.z = -Math.PI / 2; beak.position.set(0.19, 0.07, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0x6f5238 })); tail.rotation.z = Math.PI / 2 + 0.5; tail.position.set(-0.15, 0.06, 0);
    this.critterBody.add(this.critterHead, beak, tail); this.critter.add(this.critterBody); this.critter.userData.fox = false;
  }
  private tickCritter(t: number) {
    const s = this.lastState, home = this.world?.places?.home; const c = this.critter;
    if (!s || !home) { c.visible = false; return; }
    const winter = s.time.season === 'winter', day = s.time.daylight, bad = s.weather === 'rain' || s.weather === 'storm' || s.weather === 'fog';
    const present = winter ? day > 0.05 && day < 0.45 && !bad : day > 0.5 && !bad;
    c.visible = present && !this.reduceMotion && this.realCreatures === 0; if (!c.visible) return;
    const fox = winter; const mat = (this.critterBody.material as THREE.MeshStandardMaterial); mat.color.setHex(fox ? 0xc8662a : 0x8a6a48); (this.critterHead.material as THREE.MeshStandardMaterial).color.setHex(fox ? 0xd8763a : 0x8a6a48);
    c.scale.setScalar(fox ? 2.4 : 1);
    const k = t * 0.18, r = 3.2 + Math.sin(t * 0.07) * 1.2; const x = home.x + 0.5 + Math.cos(k) * r, z = home.y + 0.5 + Math.sin(k) * r;
    const hop = Math.max(0, Math.sin(t * (fox ? 3 : 9))) * (fox ? 0.06 : 0.12);
    c.position.set(x, this.h(Math.max(0, Math.min(this.W - 1, Math.floor(x))), Math.max(0, Math.min(this.H - 1, Math.floor(z)))) + 0.1 + hop, z);
    c.rotation.y = -k - Math.PI / 2 * 0 + Math.PI;
  }
  private gardenDressing(): Part[] {
    const home = this.world?.places?.home; if (!home || !this.lastState) return [];
    const season = this.lastState.time.season, age = Math.max(0, this.lastState.time.day - (((home as any).day as number) ?? 0));
    const n = Math.min(50, 5 + Math.floor(age * 0.9)); const out: Part[] = [];
    const PAL: Record<string, string[]> = { spring: ['#f4b6c8', '#ffffff', '#f7e27a'], summer: ['#f2c230', '#e0553c', '#7aa8f0', '#ffffff'], autumn: ['#d9792b', '#b5522a', '#e3c24f'], winter: ['#f2f6f8'] };
    for (let i = 1; i <= n; i++) {
      const a = i * 2.39996, r = 2.2 + (i % 7) * 0.55 + (i * 0.037);
      const x = Math.floor(home.x + Math.cos(a) * r), y = Math.floor(home.y + Math.sin(a) * r);
      if (x < 0 || y < 0 || x >= this.W || y >= this.H) continue;
      if (this.terrain[y * this.W + x] !== T.Grass) continue;
      if (this.world!.structures.some((p) => p.x === x && p.y === y) || this.world!.crops.some((c) => c.x === x && c.y === y)) continue;
      const hh = this.h(x, y), ox = 0.2 + hash(x, y) * 0.6, oy = 0.2 + hash(y, x) * 0.6, cols = PAL[season] ?? PAL.spring;
      if (season === 'winter') { out.push({ g: 'sphere', c: cols[0], p: [x + ox, hh + 0.03, y + oy], s: [0.28, 0.1, 0.28] }); continue; }
      const grow = Math.min(1, (age - i * 0.4 + 6) / 10);       // each plant grows in over a few days
      if (grow <= 0) continue;
      out.push({ g: 'cone', c: season === 'autumn' ? '#8a8a3a' : '#5ea646', p: [x + ox, hh + 0.09 * grow, y + oy], s: [0.05, 0.18 * grow, 0.05] });
      out.push({ g: 'sphere', c: cols[i % cols.length], p: [x + ox, hh + 0.2 * grow, y + oy], s: [0.1 * grow, 0.09 * grow, 0.1 * grow] });
    }
    return out;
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
    parts.push(...this.gardenDressing());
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
    this.rig.attach(rx, ry, rz, acc);
    if (!form) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 6, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; this.body.add(ring); }
  }

  // ------------------------------------------------------------ per-frame
  update(s: RState) {
    this.lastState = s; this.setTone(((s as any).tone ?? 'calm')); this.setSky((s as any).sky?.kind ?? null);
    this.rebuildBody(s.form);
    this.target.set(s.x + 0.5, this.h(Math.round(s.x), Math.round(s.y)), s.y + 0.5);
    // what it is doing is what you see: on a boat turn it is out on the raft, on the water
    // out on the raft: the body (and the raft) are at the island it sails to, or out on open water, for exactly as long as the server says it is doing that
    this.boating = !!this.raft && !!this.trip && s.status === 'working' && /raft|sailing/.test(s.plan?.label ?? '');
    if (this.boating && this.raft) { const sh = this.trip?.to ? this.isles.shore.get(this.trip.to) : null; this.raftGoal = sh ?? this.raft.ride; this.target.set(this.raftGoal.x, -0.12, this.raftGoal.z); }
    // the very first state: frame the body at once (the camera would otherwise glide in from the middle of the map and the first frame shows only ground)
    if (!this.framed) { this.framed = true; const d = this.target.clone().sub(this.controls.target); this.controls.target.add(d); this.camera.position.add(d); this.body.position.set(this.target.x, this.target.y, this.target.z); }
    if (s.time.season !== this.season && this.terrainMesh) { this.buildTerrain(); this.buildObjects(); }
    this.nameText = s.name ?? 'Unnamed'; this.paintLabel();
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, this.clock.getDelta()), t = this.clock.elapsedTime;
    const s = this.lastState;
    if (this.raft) { const to = this.boating && this.raftGoal ? this.raftGoal : this.raft.shore; this.raft.g.position.x += (to.x - this.raft.g.position.x) * Math.min(1, dt * 0.8); this.raft.g.position.z += (to.z - this.raft.g.position.z) * Math.min(1, dt * 0.8); this.raft.g.position.y = -0.18 + (this.reduceMotion ? 0 : Math.sin(t * 1.3) * 0.03); this.raft.g.rotation.z = this.reduceMotion ? 0 : Math.sin(t * 1.1) * 0.04; }
    // fishing: a rod held out and a line to the water, with a bobber that bobs (only while the server says it is fishing)
    { const fishing = s?.status === 'working' && s.plan?.label === 'fishing' && !!this.terrain;
      if (fishing && !this.rod) { const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 3), new THREE.MeshBasicMaterial({ color: 0xf2efe6 })); const bob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4b3a })); const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.3, 4), new THREE.MeshStandardMaterial({ color: 0x6b4a2b })); this.rod = new THREE.Group(); this.rod.add(line, bob, stick); (this.rod as any).parts = { line, bob, stick }; this.scene.add(this.rod); }
      if (this.rod) { this.rod.visible = fishing; if (fishing) {
        const b = this.body.position; let best: THREE.Vector3 | null = null, bd = 1e9;
        for (let yy = Math.max(0, Math.floor(b.z) - 4); yy <= Math.min(this.H - 1, Math.floor(b.z) + 4); yy++) for (let xx = Math.max(0, Math.floor(b.x) - 4); xx <= Math.min(this.W - 1, Math.floor(b.x) + 4); xx++) if (this.terrain[yy * this.W + xx] === T.Water) { const d = Math.hypot(xx + 0.5 - b.x, yy + 0.5 - b.z); if (d < bd) { bd = d; best = new THREE.Vector3(xx + 0.5, -0.3, yy + 0.5); } }
        const P = (this.rod as any).parts, hand = new THREE.Vector3(b.x, b.y + 1.25, b.z);
        if (best) { best.y = -0.3 + Math.sin(t * 2.2) * 0.03; const tip = hand.clone().add(best.clone().sub(hand).setLength(0.8)); tip.y += 0.5; const dir = best.clone().sub(tip), len = dir.length();
          P.line.position.copy(tip).add(best).multiplyScalar(0.5); P.line.scale.set(1, len, 1); P.line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
          P.bob.position.copy(best); const sd = tip.clone().sub(hand); P.stick.position.copy(hand).add(tip).multiplyScalar(0.5); P.stick.scale.set(1, Math.max(0.1, sd.length() / 1.3), 1); P.stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sd.normalize()); } else this.rod.visible = false; } }
    }
    // body
    const near = (v: THREE.Vector3) => ({ x: v.x, z: v.z });
    this.rig.tick(dt, t, {
      tx: this.target.x, tz: this.target.z, groundY: (x, z) => this.boating ? 0 : this.h(Math.max(0, Math.min(this.W - 1, Math.round(x - 0.5))), Math.max(0, Math.min(this.H - 1, Math.round(z - 0.5)))),
      status: s?.status ?? 'idle', tone: this.tone, weather: s?.weather ?? 'clear', season: s?.time.season ?? 'spring', hour: s?.time.hour ?? 12, daylight: s?.time.daylight ?? 1,
      energy: s?.needs.energy ?? 70, warmth: s?.needs.warmth ?? 70, minNeed: s ? Math.min(...['hunger', 'thirst', 'energy', 'warmth', 'health'].map((k) => s.needs[k] ?? 100)) : 100,
      carrying: !!s && Object.values(s.inventory).some((n) => n > 0),
      fires: this.fireLights.filter((f) => f.light.intensity > 0.05).map((f) => near(f.light.position)), finds: this.foundGroup.children.map((m) => near(m.position)),
      chatting: this.chatting, reduce: this.reduceMotion,
    });
    for (const k of ['warm', 'cool', 'red'] as const) this.toneK[k] += (((k === 'warm' && this.tone === 'bright') || (k === 'cool' && this.tone === 'low') || (k === 'red' && this.tone === 'tense') ? 1 : 0) - this.toneK[k]) * Math.min(1, dt * 0.5);
    this.hemi.color.setHex(0xbcd8ff).lerp(new THREE.Color(0xffe0b0), this.toneK.warm * 0.6).lerp(new THREE.Color(0x7f93c4), this.toneK.cool * 0.7).lerp(new THREE.Color(0xffa090), this.toneK.red * 0.5);
    const hc = { low: 0x7a8fc8, calm: 0x6ed1b9, bright: 0xffd36a, tense: 0xff6a5a }[this.tone]; const hm = this.halo.material as THREE.MeshBasicMaterial; hm.color.setHex(hc);
    hm.opacity = ({ low: 0.28, calm: 0.12, bright: 0.45, tense: 0.4 }[this.tone]) * (0.75 + 0.25 * Math.sin(t * (this.tone === 'tense' ? 7 : 1.6)));
    this.halo.position.set(this.body.position.x, this.target.y + 0.06, this.body.position.z); this.halo.scale.setScalar(1 + (this.tone === 'bright' ? 0.15 * Math.sin(t * 2) : 0));
    this.haloLight.color.setHex(hc); this.haloLight.intensity = (this.tone === 'bright' ? 0.9 : this.tone === 'tense' ? 0.6 : this.tone === 'low' ? 0.35 : 0.15) * (0.6 + (1 - (s?.time.daylight ?? 1)) * 0.8); this.haloLight.position.set(this.body.position.x, this.target.y + 1.6, this.body.position.z);
    this.foundGroup.children.forEach((m, i) => { m.rotation.y = t * 0.9 + i; m.position.y += (((m.userData.by ??= m.position.y) + Math.sin(t * 2 + i) * 0.09) - m.position.y) * 0.2; });
    const R = this.replayS; if (R) { const e2 = t - R.t0, dur = Math.max(1, R.end - R.t0 - 4), p = Math.min(1, e2 / dur), f = p * (R.pts.length - 1), i = Math.min(R.pts.length - 2, Math.floor(f)); R.ghost.position.lerpVectors(R.pts[i], R.pts[i + 1], f - i); const q = Math.max(0, e2 - dur); const rm = R.ring.material as THREE.MeshBasicMaterial; rm.opacity = p >= 1 ? Math.max(0, 0.9 - q * 0.22) * (0.6 + 0.4 * Math.sin(q * 6)) : 0; R.ring.scale.setScalar(1 + q * 1.3); if (t > R.end) this.stopReplay(); }
    // label
    const v = this.body.position.clone().add(new THREE.Vector3(0, 1.5, 0)).project(this.camera);
    this.label.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2) * this.host.clientWidth}px, ${((1 - v.y) / 2) * this.host.clientHeight}px)`; this.label.style.display = v.z < 1 ? 'block' : 'none';
    // camera follow
    if (this.focus && t > this.focus.until) this.focus = null;
    if (this.follow || this.focus) {
      // follow the character you can SEE (its smoothed body), not the logical spot it is walking toward; catch up hard if it drifts toward the edge of the screen
      const goal = this.focus ? this.focus.v : new THREE.Vector3(this.body.position.x, this.target.y, this.body.position.z);
      const pv = goal.clone().project(this.camera), edge = Math.max(Math.abs(pv.x), Math.abs(pv.y)) > 0.55;
      const d = goal.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * (edge ? 7 : 3.5))); this.controls.target.add(d); this.camera.position.add(d);
    }
    if (this.focus) { const off = this.camera.position.clone().sub(this.controls.target), L = off.length(); if (Math.abs(L - this.focus.dist) > 0.3) { off.setLength(L + (this.focus.dist - L) * Math.min(1, dt * 1.5)); this.camera.position.copy(this.controls.target).add(off); } }
    else if (this.mode === 'auto') {
      const stt = s?.status ?? 'idle', close = t < this.closeUntil, night = (s?.time.daylight ?? 1) < 0.25;
      const dist = close ? 6.5 : stt === 'sleeping' ? 21 : stt === 'working' ? 10.5 : stt === 'walking' ? 15.5 : night ? 11 : 13, elev = close ? 0.38 : stt === 'sleeping' ? 0.95 : 0.62;
      this.camAngle += dt * (this.reduceMotion ? 0 : close ? 0.14 : 0.035); this.camDist += (dist - this.camDist) * Math.min(1, dt * 0.9);
      const c = this.controls.target, want = new THREE.Vector3(c.x + Math.sin(this.camAngle) * this.camDist * Math.cos(elev), c.y + this.camDist * Math.sin(elev), c.z + Math.cos(this.camAngle) * this.camDist * Math.cos(elev));
      this.camera.position.lerp(want, Math.min(1, dt * 1.4));
    }
    this.tickSky(dt, t); this.tickCritter(t); this.tickExtras(t); this.neighbors.reduce = this.reduceMotion; this.neighbors.tick(dt, t); this.tickBurst(dt, t); this.creatures.reduce = this.reduceMotion; this.creatures.tick(dt, t, { daylight: s?.time.daylight ?? 1, weather: s?.weather ?? 'clear' });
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
    if (this.skyKind === 'goldmist' && this.skyA > 0.02) { const ga = this.skyA; (this.scene.background as THREE.Color).lerp(new THREE.Color(0xe8c070), ga * 0.35); (this.scene.fog as THREE.Fog).color.copy(this.scene.background as THREE.Color); (this.scene.fog as THREE.Fog).near = 6; (this.scene.fog as THREE.Fog).far = 48; }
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
