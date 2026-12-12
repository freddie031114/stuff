import * as THREE from 'three';

/** The neighbors: small low-poly people with a name tag and a speech bubble while they talk. Positions come from the server every few seconds. */
export interface NView { id: string; name: string; color: string; accent: string; shape: 'round' | 'tall' | 'long' | 'squat'; x: number; y: number; mode: string; say: string | null }
interface Live { g: THREE.Group; arms: THREE.Mesh[]; tx: number; tz: number; name: THREE.Sprite; bubble: THREE.Sprite | null; said: string | null; phase: number }

function textSprite(lines: string[], opts: { bg: string; fg: string; font: number; pad: number; maxW: number }) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  ctx.font = `600 ${opts.font}px system-ui, sans-serif`;
  const w = Math.min(opts.maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + opts.pad * 2), h = lines.length * opts.font * 1.25 + opts.pad * 2;
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  const x = c.getContext('2d')!; x.font = `600 ${opts.font}px system-ui, sans-serif`;
  x.fillStyle = opts.bg; x.beginPath(); x.roundRect(0, 0, c.width, c.height, 12); x.fill();
  x.fillStyle = opts.fg; x.textBaseline = 'top'; lines.forEach((l, i) => x.fillText(l, opts.pad, opts.pad + i * opts.font * 1.25));
  const tex = new THREE.CanvasTexture(c); tex.minFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.renderOrder = 20; sp.userData.aspect = c.width / c.height;
  return sp;
}
function wrap(t: string, max = 24): string[] {
  const out: string[] = []; let cur = '';
  for (const w of t.split(/\s+/)) { if ((cur + ' ' + w).trim().length > max) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  return out.slice(0, 4);
}

export class NeighborLayer {
  group = new THREE.Group(); reduce = false; private live = new Map<string, Live>();
  constructor(private ground: (x: number, z: number) => number) { this.group.name = 'neighbors'; }
  private build(n: NView): Live {
    const g = new THREE.Group(), col = new THREE.Color(n.color), acc = new THREE.Color(n.accent);
    const sx = n.shape === 'round' ? 1.25 : n.shape === 'squat' ? 1.2 : 0.9, sy = n.shape === 'tall' ? 1.35 : n.shape === 'squat' ? 0.8 : 1;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * sx, 0.27 * sx, 0.7 * sy, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })); body.position.y = 0.35 * sy + 0.1; body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf0d2b0, roughness: 0.9 })); head.position.y = 0.82 * sy + 0.12;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.2, 8), new THREE.MeshStandardMaterial({ color: acc, roughness: 0.8 })); hat.position.y = head.position.y + 0.17;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.18 * sx, 0.04, 6, 12), new THREE.MeshStandardMaterial({ color: acc })); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.7 * sy + 0.1;
    const arms = [-1, 1].map((s) => { const a = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), new THREE.MeshStandardMaterial({ color: col })); a.position.set(0, 0.5 * sy + 0.1, 0.24 * s * sx); a.geometry.translate(0, -0.14, 0); return a; });
    g.add(body, head, hat, scarf, ...arms);
    const name = textSprite([n.name], { bg: 'rgba(20,24,32,0.7)', fg: '#fff', font: 26, pad: 8, maxW: 200 }); name.scale.set(0.4 * name.userData.aspect, 0.4, 1); name.position.y = 1.55 * sy; g.add(name);
    return { g, arms, tx: n.x + 0.5, tz: n.y + 0.5, name, bubble: null, said: null, phase: Math.random() * 6 };
  }
  /** for tapping: every neighbour's world position and id */
  each(fn: (id: string, pos: THREE.Vector3) => void) { for (const [id, l] of this.live) fn(id, l.g.position); }
  setList(list: NView[]) {
    const seen = new Set<string>();
    for (const n of list) {
      seen.add(n.id); let l = this.live.get(n.id);
      if (!l) { l = this.build(n); l.g.position.set(l.tx, this.ground(l.tx, l.tz), l.tz); this.group.add(l.g); this.live.set(n.id, l); }
      l.tx = n.x + 0.5; l.tz = n.y + 0.5;
      if (n.say !== l.said) {
        if (l.bubble) { l.g.remove(l.bubble); (l.bubble.material as THREE.SpriteMaterial).map?.dispose(); l.bubble.material.dispose(); l.bubble = null; }
        l.said = n.say;
        if (n.say) { const b = textSprite(wrap(n.say), { bg: 'rgba(255,252,240,0.96)', fg: '#2a2418', font: 24, pad: 12, maxW: 360 }); const hh = (b.material.map!.image as HTMLCanvasElement).height * 0.0062; b.scale.set(hh * b.userData.aspect, hh, 1); b.position.y = 2.15; l.g.add(b); l.bubble = b; }
      }
    }
    for (const [id, l] of this.live) if (!seen.has(id)) { this.group.remove(l.g); this.live.delete(id); }
  }
  tick(dt: number, t: number) {
    const k = Math.min(1, dt * (this.reduce ? 8 : 1.2));
    for (const l of this.live.values()) {
      const g = l.g, dx = l.tx - g.position.x, dz = l.tz - g.position.z, moving = Math.hypot(dx, dz) > 0.08;
      g.position.x += dx * k; g.position.z += dz * k;
      if (moving) { const want = Math.atan2(dx, dz); let d = want - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * Math.min(1, dt * 4); }
      let y = this.ground(g.position.x, g.position.z);
      if (!this.reduce) { const ph = t * 7 + l.phase; if (moving) { y += Math.abs(Math.sin(ph)) * 0.05; l.arms[0].rotation.x = Math.sin(ph) * 0.7; l.arms[1].rotation.x = -Math.sin(ph) * 0.7; } else { l.arms[0].rotation.x *= 0.9; l.arms[1].rotation.x *= 0.9; if (l.bubble) { l.arms[1].rotation.x = -0.5 + Math.sin(t * 5 + l.phase) * 0.3; } } }
      g.position.y = y;
    }
  }
}
