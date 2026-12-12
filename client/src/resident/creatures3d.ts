import * as THREE from 'three';

/**
 * The small wild creatures, drawn as cheap low-poly figures (a handful of primitives each, shared geometry and materials).
 * The server sends positions every few seconds; here they glide toward them, with a little idle motion on top.
 * With "reduce motion" they simply stand where they are and nothing wiggles.
 */
export interface CView { id: number; k: string; x: number; y: number; a: number; s: string; n?: string }
interface Live { g: THREE.Group; kind: string; tx: number; tz: number; ty: number; rot: number; state: string; phase: number; parts: Record<string, THREE.Object3D>; fade: number; id: number }

const mats = new Map<string, THREE.Material>();
const mat = (c: number, o: { emissive?: boolean; opacity?: number } = {}) => { const key = `${c}:${o.emissive ? 1 : 0}:${o.opacity ?? 1}`; let m = mats.get(key); if (!m) { m = o.emissive ? new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o.opacity ?? 1 }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1 }); mats.set(key, m); } return m; };
const geos = new Map<string, THREE.BufferGeometry>();
const geo = (key: string, make: () => THREE.BufferGeometry) => { let g = geos.get(key); if (!g) { g = make(); geos.set(key, g); } return g; };
const sph = (r: number, c: number, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, o: { emissive?: boolean; opacity?: number } = {}) => { const m = new THREE.Mesh(geo(`s${r}`, () => new THREE.SphereGeometry(r, 8, 6)), mat(c, o)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); return m; };
const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, o: { emissive?: boolean; opacity?: number } = {}) => { const m = new THREE.Mesh(geo(`b${w}${h}${d}`, () => new THREE.BoxGeometry(w, h, d)), mat(c, o)); m.position.set(x, y, z); return m; };
const cone = (r: number, h: number, c: number, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo(`c${r}${h}`, () => new THREE.ConeGeometry(r, h, 6)), mat(c)); m.position.set(x, y, z); return m; };

/** +x is the creature's forward */
function build(kind: string): { g: THREE.Group; parts: Record<string, THREE.Object3D> } {
  const g = new THREE.Group(), parts: Record<string, THREE.Object3D> = {};
  const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));
  switch (kind) {
    case 'rabbit': add(sph(0.14, 0xb59a7a, 1.4, 1, 1, 0, 0.14, 0), sph(0.09, 0xb59a7a, 1, 1, 1, 0.2, 0.22, 0), box(0.03, 0.14, 0.03, 0xb59a7a, 0.2, 0.36, 0.04), box(0.03, 0.14, 0.03, 0xb59a7a, 0.2, 0.36, -0.04), sph(0.05, 0xf4efe6, 1, 1, 1, -0.2, 0.17, 0)); break;
    case 'deer': { add(sph(0.3, 0x8b5a2b, 1.7, 0.9, 0.8, 0, 0.7, 0), box(0.1, 0.35, 0.1, 0x8b5a2b, 0.45, 0.95, 0), sph(0.12, 0x8b5a2b, 1.3, 1, 1, 0.58, 1.12, 0), box(0.07, 0.5, 0.07, 0x6b4220, 0.3, 0.25, 0.12), box(0.07, 0.5, 0.07, 0x6b4220, 0.3, 0.25, -0.12), box(0.07, 0.5, 0.07, 0x6b4220, -0.3, 0.25, 0.12), box(0.07, 0.5, 0.07, 0x6b4220, -0.3, 0.25, -0.12), sph(0.06, 0xf1e8d8, 1, 1, 1, -0.52, 0.8, 0)); break; }
    case 'sparrow': { const w1 = box(0.12, 0.015, 0.1, 0x6f5238, 0, 0.14, 0.09), w2 = box(0.12, 0.015, 0.1, 0x6f5238, 0, 0.14, -0.09); parts.w1 = w1; parts.w2 = w2; add(sph(0.075, 0x8a6a48, 1.3, 1, 1, 0, 0.11, 0), sph(0.05, 0x8a6a48, 1, 1, 1, 0.1, 0.16, 0), cone(0.02, 0.05, 0xe8b84a, 0.16, 0.16, 0), w1, w2); break; }
    case 'fish': { const tail = cone(0.05, 0.1, 0xb9c6d0, -0.16, 0, 0); tail.rotation.z = Math.PI / 2; parts.tail = tail; add(sph(0.08, 0xaebdca, 1.8, 0.8, 0.6, 0, 0, 0), tail); break; }
    case 'frog': add(sph(0.08, 0x5c9a4a, 1.2, 0.8, 1, 0, 0.07, 0), sph(0.025, 0xf0e86a, 1, 1, 1, 0.08, 0.14, 0.04), sph(0.025, 0xf0e86a, 1, 1, 1, 0.08, 0.14, -0.04)); break;
    case 'butterfly': { const w1 = box(0.12, 0.01, 0.1, 0xf4a259, 0, 0, 0.07), w2 = box(0.12, 0.01, 0.1, 0xf4a259, 0, 0, -0.07); parts.w1 = w1; parts.w2 = w2; add(box(0.02, 0.02, 0.1, 0x3b2f2f), w1, w2); break; }
    case 'firefly': add(sph(0.025, 0xfff08a, 1, 1, 1, 0, 0, 0, { emissive: true }), sph(0.07, 0xfff08a, 1, 1, 1, 0, 0, 0, { emissive: true, opacity: 0.18 })); parts.glow = g.children[1]; break;
    case 'beetle': add(sph(0.035, 0x23201e, 1.3, 0.8, 1, 0, 0.03, 0)); break;
    case 'fox': add(sph(0.16, 0xc8662a, 1.9, 0.9, 0.8, 0, 0.3, 0), sph(0.1, 0xd8763a, 1.2, 1, 1, 0.3, 0.4, 0), cone(0.04, 0.1, 0xc8662a, 0.3, 0.52, 0.05), cone(0.04, 0.1, 0xc8662a, 0.3, 0.52, -0.05), box(0.035, 0.26, 0.035, 0x3a2a22, 0.17, 0.13, 0.05), box(0.035, 0.26, 0.035, 0x3a2a22, 0.17, 0.13, -0.05), box(0.035, 0.26, 0.035, 0x3a2a22, -0.17, 0.13, 0.05), box(0.035, 0.26, 0.035, 0x3a2a22, -0.17, 0.13, -0.05), sph(0.09, 0xd8763a, 2.2, 0.8, 0.8, -0.4, 0.32, 0), sph(0.05, 0xf4efe6, 1, 1, 1, -0.6, 0.32, 0)); break;
    case 'turtle': add(sph(0.13, 0x5d7a45, 1.2, 0.7, 1, 0, 0.09, 0), sph(0.04, 0x7a9a5c, 1, 1, 1, 0.16, 0.08, 0)); break;
    case 'owl': add(sph(0.12, 0x9a7b55, 1, 1.4, 1, 0, 0.18, 0), sph(0.025, 0xffe27a, 1, 1, 1, 0.1, 0.3, 0.04, { emissive: true }), sph(0.025, 0xffe27a, 1, 1, 1, 0.1, 0.3, -0.04, { emissive: true })); break;
    case 'bat': { const w1 = box(0.02, 0.18, 0.02, 0x2a2430, 0, 0, 0.1), w2 = box(0.02, 0.18, 0.02, 0x2a2430, 0, 0, -0.1); w1.rotation.x = 1.4; w2.rotation.x = -1.4; parts.w1 = w1; parts.w2 = w2; add(sph(0.04, 0x2a2430, 1.2, 1, 1), w1, w2); break; }
    case 'lightmoth': { const w1 = box(0.08, 0.01, 0.08, 0xdfe9ff, 0, 0, 0.05, { emissive: true, opacity: 0.85 }), w2 = box(0.08, 0.01, 0.08, 0xdfe9ff, 0, 0, -0.05, { emissive: true, opacity: 0.85 }); parts.w1 = w1; parts.w2 = w2; add(sph(0.02, 0xe8e0d0), w1, w2); break; }
    case 'mistwalker': add(sph(0.2, 0xdfe6ec, 1, 3.4, 1, 0, 0.8, 0, { opacity: 0.4 }), sph(0.1, 0xdfe6ec, 1, 1, 1, 0, 1.7, 0, { opacity: 0.4 })); break;
    default: add(sph(0.08, 0x999999));
  }
  return { g, parts };
}
const AIR = new Set(['sparrow', 'butterfly', 'firefly', 'bat', 'lightmoth', 'owl']);
const HEIGHT: Record<string, number> = { butterfly: 0.8, firefly: 0.9, bat: 2.4, lightmoth: 0.9, owl: 1.9, sparrow: 0.1, fish: -0.12 };

export class CreatureLayer {
  group = new THREE.Group(); private live = new Map<number, Live>(); reduce = false;
  constructor(private ground: (x: number, z: number) => number) { this.group.name = 'creatures'; }
  each(fn: (id: number, kind: string, pos: THREE.Vector3) => void) { for (const [id, l] of this.live) fn(id, l.kind, l.g.position); }
  setList(list: CView[]) {
    const seen = new Set<number>();
    for (const c of list) {
      seen.add(c.id); let l = this.live.get(c.id);
      if (!l) { const b = build(c.k); l = { g: b.g, kind: c.k, tx: c.x + 0.5, tz: c.y + 0.5, ty: 0, rot: -c.a, state: c.s, phase: c.id * 1.7, parts: b.parts, fade: 0, id: c.id }; l.g.position.set(l.tx, this.ground(l.tx, l.tz), l.tz); l.g.scale.setScalar(0.01); this.group.add(l.g); this.live.set(c.id, l); }
      l.tx = c.x + 0.5; l.tz = c.y + 0.5; l.rot = -c.a; l.state = c.s;
    }
    for (const [id, l] of this.live) if (!seen.has(id)) { this.group.remove(l.g); this.live.delete(id); }
  }
  tick(dt: number, t: number, o: { daylight: number; weather: string }) {
    const k = Math.min(1, dt * (this.reduce ? 8 : 1.4));
    for (const l of this.live.values()) {
      const g = l.g, air = AIR.has(l.kind), fleeing = l.state === 'flee', perched = l.state === 'perch' || l.state === 'sleep' || l.state === 'graze';
      const dx = l.tx - g.position.x, dz = l.tz - g.position.z, moving = Math.hypot(dx, dz) > 0.05;
      g.position.x += dx * k * (fleeing ? 2.2 : 1); g.position.z += dz * k * (fleeing ? 2.2 : 1);
      if (moving) { const want = -Math.atan2(dz, dx); let d = want - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * Math.min(1, dt * 5); }
      let y = (HEIGHT[l.kind] ?? 0) + (air && l.kind === 'sparrow' && !perched ? 0.9 : 0);
      if (l.kind === 'fish') y = -0.1; else y += this.ground(g.position.x, g.position.z);
      const targetScale = l.kind === 'mistwalker' ? (o.weather === 'fog' ? 1 : 0.01) : 1; const s = g.scale.x + (targetScale - g.scale.x) * Math.min(1, dt * 1.5); g.scale.setScalar(Math.max(0.01, s));
      if (this.reduce) { g.position.y = y; continue; }
      const ph = t * 6 + l.phase;
      if (l.kind === 'rabbit' || l.kind === 'frog') y += moving ? Math.max(0, Math.sin(ph * 1.6)) * 0.14 : 0;
      else if (l.kind === 'fox' || l.kind === 'deer') y += moving ? Math.abs(Math.sin(ph)) * 0.04 : 0;
      else if (l.kind === 'butterfly' || l.kind === 'lightmoth') y += Math.sin(t * 1.7 + l.phase) * 0.18;
      else if (l.kind === 'firefly') { y += Math.sin(t * 0.9 + l.phase) * 0.25; const gl = l.parts.glow as THREE.Mesh | undefined; if (gl) (gl.material as THREE.Material).opacity = 0.1 + 0.2 * Math.max(0, Math.sin(t * 2.2 + l.phase)); }
      else if (l.kind === 'bat') y += Math.sin(t * 2 + l.phase) * 0.35;
      else if (l.kind === 'fish') y += Math.sin(t * 1.2 + l.phase) * 0.02;
      const flap = l.parts.w1 && l.parts.w2 && !perched; if (flap) { const f = Math.sin(t * (l.kind === 'butterfly' || l.kind === 'lightmoth' ? 18 : 22) + l.phase) * (l.kind === 'bat' ? 0.5 : 0.7); (l.parts.w1 as THREE.Object3D).rotation.x = (l.kind === 'bat' ? 1.4 : 0) + f; (l.parts.w2 as THREE.Object3D).rotation.x = -((l.kind === 'bat' ? 1.4 : 0) + f); }
      if (l.parts.tail) l.parts.tail.rotation.y = Math.sin(t * 6 + l.phase) * 0.5;
      g.position.y = y;
    }
  }
  dispose() { for (const l of this.live.values()) this.group.remove(l.g); this.live.clear(); }
}
