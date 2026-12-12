import * as THREE from 'three';

/** The islands it has found beyond the map: a sighted one is a low dark shape on the horizon, a landed one has its trees, stones and ruins. */
export interface IsleView { id: number; name: string; x: number; y: number; r: number; look: 'green' | 'marsh' | 'black' | 'orchard' | 'ruin'; state: 'seen' | 'landed'; features: string[]; visits: number }

const std = (c: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true, ...o });
function rnd(seed: number) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

export class IsleLayer {
  group = new THREE.Group(); private key = '';
  /** where the raft lands on each island (the shore facing home), by id */
  shore = new Map<number, THREE.Vector3>();
  set(list: IsleView[]) {
    const key = JSON.stringify(list.map((i) => [i.id, i.state, i.x, i.y])); if (key === this.key) return; this.key = key;
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); this.group.clear(); this.shore.clear();
    for (const i of list) this.build(i);
  }
  private build(i: IsleView) {
    const g = new THREE.Group(); g.position.set(i.x + 0.5, -0.32, i.y + 0.5); this.group.add(g);
    const R = i.r, rand = rnd(i.id * 97);
    const sand = i.state === 'seen' ? '#51606c' : i.look === 'black' ? '#3a3a40' : i.look === 'marsh' ? '#b9b49a' : '#d9c68f';
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R * 1.1, 0.7, 14), std(sand)); base.position.y = 0.05; g.add(base);
    const top = i.state === 'seen' ? '#44525c' : i.look === 'black' ? '#2b2b30' : i.look === 'marsh' ? '#7f9d6a' : i.look === 'orchard' ? '#6fae4f' : i.look === 'ruin' ? '#6d7a70' : '#5d9b4a';
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.86, 0.5 + (i.look === 'black' ? 0.9 : 0.25), 12), std(top)); mound.position.y = 0.55; g.add(mound);
    const toHome = new THREE.Vector3(28 - i.x, 0, 28 - i.y).normalize();
    this.shore.set(i.id, new THREE.Vector3(i.x + 0.5 + toHome.x * (R * 1.15 + 0.9), -0.1, i.y + 0.5 + toHome.z * (R * 1.15 + 0.9)));
    if (i.state === 'seen') { const hill = new THREE.Mesh(new THREE.ConeGeometry(R * 0.5, 1.6, 7), std('#3c4a54')); hill.position.y = 1.4; g.add(hill); return; }
    const tree = (x: number, z: number, s: number, c = '#2f7a3a') => { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.7 * s, 5), std('#6b4a2b')); t.position.set(x, 1.15 + 0.35 * s, z); g.add(t); const l = new THREE.Mesh(new THREE.ConeGeometry(0.5 * s, 1.2 * s, 6), std(c)); l.position.set(x, 1.15 + 1.0 * s, z); g.add(l); };
    const rock = (x: number, z: number, s: number, c = '#8a8a90') => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 * s, 0), std(c)); m.position.set(x, 0.95 + 0.1 * s, z); m.scale.y = 0.7; g.add(m); };
    const ring = (n: number, f: (x: number, z: number, k: number) => void, rr = 0.5) => { for (let k = 0; k < n; k++) { const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * R * rr; f(Math.cos(a) * d, Math.sin(a) * d, k); } };
    if (i.look === 'green') { tree(0, 0, 1.5); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; rock(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, 0.7); } }
    else if (i.look === 'marsh') { ring(18, (x, z) => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 3), std('#9bb36a')); r.position.set(x, 1.1, z); g.add(r); }); ring(3, (x, z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 10), std('#e8eef0')); p.position.set(x, 0.86, z); g.add(p); }, 0.45); ring(2, (x, z) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 3), std('#d8d8e0')); l.position.set(x, 1.2, z); g.add(l); }, 0.5); }
    else if (i.look === 'black') { ring(9, (x, z, k) => rock(x, z, 0.9 + (k % 3) * 0.5, '#25252a'), 0.7); const steam = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })); steam.position.set(0.2, 1.8, 0); g.add(steam); const spr = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 10), std('#6fb7d9')); spr.position.set(-0.4, 1.0, 0.3); g.add(spr); }
    else if (i.look === 'orchard') { ring(9, (x, z) => { tree(x, z, 1, '#4c9a3b'); for (let q = 0; q < 3; q++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), std(q % 2 ? '#ff6a4a' : '#ffd24a')); f.position.set(x + (rand() - 0.5) * 0.5, 1.7 + rand() * 0.5, z + (rand() - 0.5) * 0.5); g.add(f); } }, 0.7); }
    else if (i.look === 'ruin') { const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 2.6, 8), std('#d8d4c8')); tw.position.y = 2.2; g.add(tw); const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.4, 0.3, 8), std('#9a3b2e')); cap.position.y = 3.65; g.add(cap); ring(5, (x, z) => rock(x, z, 0.8, '#6b6b70'), 0.8); }
    for (let k = 0; k < 6; k++) { const a = rand() * Math.PI * 2; const p = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), std('#e8d9b0')); p.position.set(Math.cos(a) * R * 0.98, 0.4, Math.sin(a) * R * 0.98); g.add(p); }
  }
}
