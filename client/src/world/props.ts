import * as THREE from 'three';
import type { Decoration, MapData, ObjectDef } from '@town/shared';
import { PAL } from './palette';
import { box, cyl, hash2, signMesh, sphere, toon } from './materials';
import type { LightRegistry } from './buildings';
import { mergeStatic } from './merge';
import { foliageColor, type FoliageKind } from './seasons';
import type { Season } from '@town/shared';

export interface PropsResult {
  group: THREE.Group;
  lampPositions: THREE.Vector3[];
  /** things that animate each frame */
  update(time: number, night: number): void;
  sway: THREE.InstancedMesh[];
  fountainWater: THREE.Mesh | null;
  lampGlow: THREE.Sprite[];
  /** re-colour trees, bushes and flowers for the season */
  setSeason(season: Season): void;
}

const FLOWER_COLORS = ['#f28cb1', '#f6d365', '#ffffff', '#b794f4', '#ff9f6b', '#fd8c8c'];

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, cast = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

export function buildDecorations(map: MapData, reg: LightRegistry): PropsResult {
  const group = new THREE.Group();
  group.name = 'props';
  const deco = map.decorations;
  const by = (k: Decoration['kind']) => deco.filter((d) => d.kind === k);
  const tmp = new THREE.Object3D();
  const col = new THREE.Color();
  const sway: THREE.InstancedMesh[] = [];
  /** foliage instances that change colour with the seasons */
  const seasonal: Array<{ mesh: THREE.InstancedMesh; kind: FoliageKind; bases: string[]; ns: number[] }> = [];
  const seasonalHidden: THREE.Object3D[] = [];

  // ---- trees (trunk + two foliage blobs)
  const trees = by('tree');
  if (trees.length) {
    const trunk = instanced(new THREE.CylinderGeometry(0.07, 0.11, 0.7, 6), toon(PAL.trunk), trees.length);
    const f1 = instanced(new THREE.IcosahedronGeometry(0.52, 0), toon('#ffffff'), trees.length);
    const f2 = instanced(new THREE.IcosahedronGeometry(0.36, 0), toon('#ffffff'), trees.length);
    trees.forEach((t, i) => {
      const s = 0.85 + hash2(t.x, t.y) * 0.55;
      const px = t.x + 0.5 + (hash2(t.y, t.x) - 0.5) * 0.3;
      const pz = t.y + 0.5 + (hash2(t.x + 9, t.y) - 0.5) * 0.3;
      tmp.rotation.set(0, t.rot, 0);
      tmp.scale.setScalar(s);
      tmp.position.set(px, 0.35 * s, pz);
      tmp.updateMatrix();
      trunk.setMatrixAt(i, tmp.matrix);
      tmp.position.set(px, 0.98 * s, pz);
      tmp.scale.set(s, s * 0.9, s);
      tmp.updateMatrix();
      f1.setMatrixAt(i, tmp.matrix);
      f1.setColorAt(i, col.set(PAL.foliage[t.variant % PAL.foliage.length]));
      tmp.position.set(px + 0.12 * s, 1.42 * s, pz - 0.06 * s);
      tmp.updateMatrix();
      f2.setMatrixAt(i, tmp.matrix);
      f2.setColorAt(i, col.set(PAL.foliage[(t.variant + 1) % PAL.foliage.length]));
    });
    group.add(trunk, f1, f2);
    sway.push(f1, f2);
    seasonal.push(
      { mesh: f1, kind: 'tree', bases: trees.map((t) => PAL.foliage[t.variant % PAL.foliage.length]), ns: trees.map((t) => t.variant) },
      { mesh: f2, kind: 'tree', bases: trees.map((t) => PAL.foliage[(t.variant + 1) % PAL.foliage.length]), ns: trees.map((t) => t.variant + 1) },
    );
  }
  // ---- pines (three stacked cones)
  const pines = by('pine');
  if (pines.length) {
    const trunk = instanced(new THREE.CylinderGeometry(0.06, 0.09, 0.5, 6), toon(PAL.trunk), pines.length);
    const c1 = instanced(new THREE.ConeGeometry(0.5, 0.7, 7), toon('#ffffff'), pines.length);
    const c2 = instanced(new THREE.ConeGeometry(0.38, 0.6, 7), toon('#ffffff'), pines.length);
    const c3 = instanced(new THREE.ConeGeometry(0.26, 0.5, 7), toon('#ffffff'), pines.length);
    pines.forEach((t, i) => {
      const s = 0.9 + hash2(t.x * 3, t.y) * 0.6;
      const px = t.x + 0.5;
      const pz = t.y + 0.5;
      const place = (m: THREE.InstancedMesh, y: number, sc: number) => {
        tmp.rotation.set(0, t.rot, 0);
        tmp.scale.setScalar(s * sc);
        tmp.position.set(px, y * s, pz);
        tmp.updateMatrix();
        m.setMatrixAt(i, tmp.matrix);
      };
      place(trunk, 0.25, 1);
      place(c1, 0.75, 1);
      place(c2, 1.2, 1);
      place(c3, 1.6, 1);
      const c = PAL.pine[t.variant % PAL.pine.length];
      for (const m of [c1, c2, c3]) m.setColorAt(i, col.set(c));
    });
    group.add(trunk, c1, c2, c3);
    for (const m of [c1, c2, c3]) seasonal.push({ mesh: m, kind: 'conifer', bases: pines.map((t) => PAL.pine[t.variant % PAL.pine.length]), ns: pines.map((t) => t.variant) });
  }
  // ---- bushes, rocks
  const bushes = by('bush');
  if (bushes.length) {
    const m = instanced(new THREE.IcosahedronGeometry(0.34, 0), toon('#ffffff'), bushes.length);
    bushes.forEach((b, i) => {
      tmp.rotation.set(0, b.rot, 0);
      tmp.scale.set(1.1, 0.8, 1.1);
      tmp.position.set(b.x + 0.5, 0.22, b.y + 0.5);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, col.set(PAL.foliage[(b.variant + 2) % PAL.foliage.length]).offsetHSL(0, 0, -0.04));
    });
    group.add(m);
    sway.push(m);
    seasonal.push({ mesh: m, kind: 'bush', bases: bushes.map((b) => '#' + col.set(PAL.foliage[(b.variant + 2) % PAL.foliage.length]).offsetHSL(0, 0, -0.04).getHexString()), ns: bushes.map((b) => b.variant + 2) });
  }
  const rocks = by('rock');
  if (rocks.length) {
    const m = instanced(new THREE.DodecahedronGeometry(0.26, 0), toon('#ffffff'), rocks.length);
    rocks.forEach((r, i) => {
      tmp.rotation.set(r.rot, r.rot * 2, 0);
      tmp.scale.set(1 + r.variant * 0.15, 0.7, 1);
      tmp.position.set(r.x + 0.5, 0.14, r.y + 0.5);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, col.set(r.variant % 2 ? PAL.stone : PAL.stoneDark));
    });
    group.add(m);
  }
  // ---- flowers
  const flowers = by('flower');
  if (flowers.length) {
    const stems = instanced(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4), toon('#5d9e5b'), flowers.length * 2, false);
    const heads = instanced(new THREE.SphereGeometry(0.06, 6, 5), toon('#ffffff'), flowers.length * 2, false);
    let k = 0;
    flowers.forEach((f) => {
      for (let j = 0; j < 2; j++) {
        const ox = (j ? 0.18 : -0.1) + (hash2(f.x, j) - 0.5) * 0.2;
        const oz = (j ? -0.1 : 0.14) + (hash2(f.y, j) - 0.5) * 0.2;
        tmp.rotation.set(0, 0, 0);
        tmp.scale.setScalar(1);
        tmp.position.set(f.x + 0.5 + ox, 0.1, f.y + 0.5 + oz);
        tmp.updateMatrix();
        stems.setMatrixAt(k, tmp.matrix);
        tmp.position.y = 0.22;
        tmp.updateMatrix();
        heads.setMatrixAt(k, tmp.matrix);
        heads.setColorAt(k, col.set(FLOWER_COLORS[(f.variant + j + Math.floor(hash2(f.x, f.y) * 4)) % FLOWER_COLORS.length]));
        k++;
      }
    });
    group.add(stems, heads);
    seasonalHidden.push(stems, heads);
  }
  // ---- mushrooms
  const mush = by('mushroom');
  if (mush.length) {
    const stem = instanced(new THREE.CylinderGeometry(0.03, 0.04, 0.1, 6), toon('#f3ead8'), mush.length, false);
    const cap = instanced(new THREE.SphereGeometry(0.07, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon('#d1573f'), mush.length, false);
    mush.forEach((m, i) => {
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(1);
      tmp.position.set(m.x + 0.5, 0.05, m.y + 0.5);
      tmp.updateMatrix();
      stem.setMatrixAt(i, tmp.matrix);
      tmp.position.y = 0.1;
      tmp.updateMatrix();
      cap.setMatrixAt(i, tmp.matrix);
    });
    group.add(stem, cap);
  }
  // ---- fences, crates, barrels, reeds
  const fences = by('fence');
  if (fences.length) {
    const m = instanced(new THREE.BoxGeometry(1, 0.32, 0.07), toon('#c8a173'), fences.length);
    const posts = instanced(new THREE.BoxGeometry(0.08, 0.42, 0.08), toon('#a0764a'), fences.length * 2);
    fences.forEach((f, i) => {
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(1);
      tmp.position.set(f.x + 0.5, 0.26, f.y + 0.5);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      for (let j = 0; j < 2; j++) {
        tmp.position.set(f.x + (j ? 0.95 : 0.05), 0.21, f.y + 0.5);
        tmp.updateMatrix();
        posts.setMatrixAt(i * 2 + j, tmp.matrix);
      }
    });
    group.add(m, posts);
  }
  for (const c of by('crate')) {
    const m = box(0.6, 0.6, 0.6, '#b58a57');
    m.position.set(c.x + 0.5, 0.3, c.y + 0.5);
    m.rotation.y = c.rot;
    group.add(m);
    const lid = box(0.64, 0.06, 0.64, '#9a7242');
    lid.position.set(c.x + 0.5, 0.62, c.y + 0.5);
    lid.rotation.y = c.rot;
    group.add(lid);
  }
  for (const c of by('barrel')) {
    const m = cyl(0.26, 0.3, 0.62, '#8a5a35');
    m.position.set(c.x + 0.5, 0.31, c.y + 0.5);
    group.add(m);
    const band = cyl(0.31, 0.31, 0.06, '#5d6d7e');
    band.position.set(c.x + 0.5, 0.2, c.y + 0.5);
    group.add(band);
  }
  const reeds = by('reeds');
  if (reeds.length) {
    const m = instanced(new THREE.ConeGeometry(0.05, 0.7, 4), toon('#6f9b4e'), reeds.length * 3, false);
    reeds.forEach((r, i) => {
      for (let j = 0; j < 3; j++) {
        tmp.rotation.set((j - 1) * 0.18, 0, (hash2(r.x, j) - 0.5) * 0.3);
        tmp.scale.setScalar(0.9 + hash2(r.y, j) * 0.6);
        tmp.position.set(r.x + 0.3 + j * 0.2, 0.3, r.y + 0.5 + (j % 2) * 0.15);
        tmp.updateMatrix();
        m.setMatrixAt(i * 3 + j, tmp.matrix);
      }
    });
    group.add(m);
  }
  for (const m of [...group.children]) if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).instanceMatrix.needsUpdate = true;

  // ---- lamps (poles + glowing bulbs)
  const lamps = by('lamp');
  const lampPositions: THREE.Vector3[] = [];
  const lampGlow: THREE.Sprite[] = [];
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
  reg.glow.push(bulbMat);
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,225,150,0.95)');
    grad.addColorStop(0.35, 'rgba(255,200,110,0.35)');
    grad.addColorStop(1, 'rgba(255,190,100,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  for (const l of lamps) {
    const pole = cyl(0.04, 0.05, 1.5, '#3b3a4a');
    pole.position.set(l.x + 0.5, 0.75, l.y + 0.5);
    const base = cyl(0.1, 0.12, 0.12, '#3b3a4a');
    base.position.set(l.x + 0.5, 0.06, l.y + 0.5);
    const arm = box(0.28, 0.04, 0.04, '#3b3a4a');
    arm.position.set(l.x + 0.5 + 0.1, 1.5, l.y + 0.5);
    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), bulbMat);
    housing.position.set(l.x + 0.5 + 0.22, 1.5, l.y + 0.5);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 8), toon('#3b3a4a'));
    hat.position.set(l.x + 0.5 + 0.22, 1.67, l.y + 0.5);
    group.add(pole, base, arm, housing, hat);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    sprite.scale.setScalar(1.6);
    sprite.position.copy(housing.position);
    group.add(sprite);
    lampGlow.push(sprite);
    lampPositions.push(housing.position.clone());
  }

  mergeStatic(group, () => false, { vertexColors: true });
  const res: PropsResult = {
    group,
    lampPositions,
    sway,
    fountainWater: null,
    lampGlow,
    setSeason(season) {
      const c = new THREE.Color();
      for (const e of seasonal) {
        e.ns.forEach((n, i) => e.mesh.setColorAt(i, foliageColor(c, e.bases[i], e.kind, season, n + i)));
        if (e.mesh.instanceColor) e.mesh.instanceColor.needsUpdate = true;
      }
      for (const o of seasonalHidden) o.visible = season !== 'winter';
    },
    update(time, night) {
      for (const s of lampGlow) (s.material as THREE.SpriteMaterial).opacity = Math.min(1, night * 1.2) * (0.92 + Math.sin(time * 3 + s.position.x) * 0.05);
      // foliage sway: tiny rotation of the whole instanced mesh isn't possible per-instance; shimmer the group instead
      for (const m of sway) m.rotation.z = Math.sin(time * 0.8 + m.id) * 0.004;
    },
  };
  return res;
}

// ===========================================================================
// Interactive objects (benches, counters, anvils…)

const WOOD = '#b98a57';
const WOOD_D = '#8f6840';

function seat(w: number, d: number, color = WOOD): THREE.Group {
  const g = new THREE.Group();
  const top = box(w, 0.08, d, color);
  top.position.y = 0.38;
  g.add(top);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = box(0.06, 0.36, 0.06, WOOD_D);
    leg.position.set((sx * (w - 0.12)) / 2, 0.18, (sz * (d - 0.12)) / 2);
    g.add(leg);
  }
  return g;
}

export function buildObject(o: ObjectDef): THREE.Group {
  const g = new THREE.Group();
  g.name = o.id;
  const cx = o.x + o.w / 2;
  const cz = o.y + o.h / 2;
  g.position.set(cx, 0.04, cz);
  const add = (m: THREE.Object3D, x = 0, y = 0, z = 0) => {
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  switch (o.kind) {
    case 'bench': {
      const b = seat(1.0, 0.4);
      g.add(b);
      add(box(1.0, 0.36, 0.06, WOOD), 0, 0.62, -0.18);
      break;
    }
    case 'counter': {
      add(box(o.w - 0.05, 0.85, 0.55, '#8a5a35'), 0, 0.43, 0);
      add(box(o.w + 0.05, 0.08, 0.7, '#e7d3b0'), 0, 0.89, 0);
      // cash register + pastries
      add(box(0.32, 0.22, 0.26, '#6a6a78'), -o.w / 2 + 0.5, 1.05, 0);
      add(sphere(0.13, '#e6b37a', 8), 0.1, 1.0, 0.05);
      add(sphere(0.13, '#d98b5f', 8), 0.4, 1.0, 0.05);
      add(cyl(0.12, 0.12, 0.2, '#f6e7c8', 8), o.w / 2 - 0.4, 1.0, 0);
      break;
    }
    case 'shelf':
    case 'bookshelf': {
      const depth = 0.42;
      add(box(o.w - 0.04, 1.6, depth, '#7d5a3d'), 0, 0.8, 0);
      const colors = ['#c0504d', '#4f81bd', '#9bbb59', '#f2c14e', '#8064a2', '#e6a07a'];
      for (let r = 0; r < 4; r++)
        for (let i = 0; i < o.w * 4; i++) {
          if (o.kind === 'shelf' && (i + r) % 3 === 0) continue;
          const b = box(0.1, 0.28 + ((i * 7 + r) % 3) * 0.04, 0.3, colors[(i * 3 + r * 5) % colors.length]);
          b.position.set(-o.w / 2 + 0.22 + i * 0.24, 0.28 + r * 0.36, depth / 2 - 0.12);
          g.add(b);
        }
      break;
    }
    case 'anvil': {
      add(cyl(0.2, 0.26, 0.45, '#5a5560'), 0, 0.23, 0);
      add(box(0.62, 0.18, 0.28, '#3f3b45'), 0, 0.55, 0);
      add(cyl(0.02, 0.16, 0.22, '#3f3b45', 6), 0.38, 0.55, 0).rotation.z = Math.PI / 2;
      break;
    }
    case 'forge': {
      add(box(o.w - 0.1, 0.9, o.h - 0.1, '#7a6f66'), 0, 0.45, 0);
      add(box(o.w - 0.4, 0.05, o.h - 0.4, '#ff8a3d'), 0, 0.92, 0);
      add(box(0.4, 1.7, 0.4, '#6b6059'), 0, 1.0, -o.h / 2 + 0.3);
      break;
    }
    case 'workbench': {
      add(box(o.w - 0.1, 0.08, 0.75, '#a77b4b'), 0, 0.82, 0);
      for (const sx of [-1, 1]) add(box(0.08, 0.8, 0.65, WOOD_D), (sx * (o.w - 0.3)) / 2, 0.4, 0);
      add(box(0.2, 0.1, 0.1, '#8d99a6'), -0.3, 0.92, 0.1);
      add(cyl(0.07, 0.07, 0.25, '#d98b5f', 8), 0.3, 0.98, 0);
      add(box(0.3, 0.02, 0.22, '#e8dcc0'), 0.1, 0.87, -0.1);
      break;
    }
    case 'rack': {
      add(box(o.w - 0.1, 0.9, 0.08, '#7d5a3d'), 0, 1.0, 0);
      for (let i = 0; i < 4; i++) add(box(0.06, 0.4, 0.04, '#8d99a6'), -o.w / 2 + 0.3 + i * 0.4, 1.0, 0.07);
      break;
    }
    case 'table': {
      const t = o.w >= 2 ? 1.8 : 0.9;
      add(box(t, 0.07, 0.8, '#c9a06b'), 0, 0.78, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(0.07, 0.76, 0.07, WOOD_D), sx * (t / 2 - 0.1), 0.38, sz * 0.32);
      add(cyl(0.1, 0.08, 0.14, '#f6e7c8', 8), 0, 0.89, 0);
      add(sphere(0.06, '#f28cb1', 6), 0, 1.0, 0);
      break;
    }
    case 'desk': {
      add(box(o.w - 0.05, 0.08, 0.7, '#8f6840'), 0, 0.85, 0);
      add(box(o.w - 0.15, 0.8, 0.6, '#7d5a3d'), 0, 0.4, 0);
      add(box(0.35, 0.05, 0.28, '#f6e7c8'), -0.3, 0.92, 0);
      add(cyl(0.03, 0.03, 0.3, '#c0504d', 6), 0.5, 1.02, 0);
      break;
    }
    case 'catalog': {
      add(box(0.7, 0.9, 0.5, '#7d5a3d'), 0, 0.45, 0);
      for (let i = 0; i < 4; i++) add(box(0.28, 0.12, 0.04, '#c9a06b'), -0.17 + (i % 2) * 0.34, 0.2 + Math.floor(i / 2) * 0.35, 0.27);
      break;
    }
    case 'armchair': {
      add(box(0.8, 0.28, 0.8, '#b5523b'), 0, 0.2, 0);
      add(box(0.8, 0.55, 0.2, '#a24732'), 0, 0.5, -0.32);
      for (const sx of [-1, 1]) add(box(0.14, 0.4, 0.8, '#a24732'), sx * 0.4, 0.34, 0);
      break;
    }
    case 'chair': {
      add(box(0.4, 0.06, 0.4, WOOD), 0, 0.36, 0);
      add(box(0.4, 0.4, 0.05, WOOD), 0, 0.6, -0.18);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(0.04, 0.34, 0.04, WOOD_D), sx * 0.16, 0.17, sz * 0.16);
      break;
    }
    case 'stove': {
      add(box(0.8, 0.85, 0.7, '#9a948e'), 0, 0.43, 0);
      add(box(0.7, 0.04, 0.6, '#3b3a4a'), 0, 0.87, 0);
      add(cyl(0.12, 0.1, 0.16, '#d98b5f', 8), 0.1, 0.97, 0.05);
      add(cyl(0.06, 0.06, 0.6, '#6b6059', 6), 0.25, 1.1, -0.25);
      break;
    }
    case 'bed': {
      add(box(o.w - 0.1, 0.28, o.h - 0.1, '#8f6840'), 0, 0.14, 0);
      add(box(o.w - 0.2, 0.2, o.h - 0.4, '#fff6e3'), 0, 0.34, 0.05);
      add(box(o.w - 0.2, 0.16, 0.6, '#e87a90'), 0, 0.42, 0.45);
      add(box(o.w - 0.3, 0.1, 0.4, '#ffffff'), 0, 0.44, -o.h / 2 + 0.4);
      break;
    }
    case 'chest': {
      add(box(0.6, 0.4, 0.4, '#8f6840'), 0, 0.2, 0);
      add(box(0.62, 0.1, 0.42, '#c9a06b'), 0, 0.45, 0);
      break;
    }
    case 'appletree': {
      add(cyl(0.12, 0.17, 0.9, '#7b5738', 7), 0, 0.45, 0);
      add(sphere(0.62, '#5f9f4f', 8), 0, 1.25, 0);
      add(sphere(0.46, '#6fb25a', 8), 0.3, 1.0, 0.2);
      add(sphere(0.42, '#56934a', 8), -0.32, 1.05, -0.15);
      for (const [ax, ay, az] of [[0.5, 1.2, 0.3], [-0.4, 1.4, 0.35], [0.1, 1.65, -0.3], [-0.5, 1.05, -0.2], [0.35, 0.95, -0.45]]) add(sphere(0.08, '#d9433a', 6), ax, ay, az);
      break;
    }
    case 'well': {
      add(cyl(0.5, 0.55, 0.62, '#aaa39a', 12), 0, 0.31, 0);
      add(cyl(0.38, 0.38, 0.05, '#2b4a63', 12), 0, 0.6, 0);
      for (const s of [-1, 1]) add(box(0.07, 1.25, 0.07, '#7b5738'), s * 0.45, 1.0, 0);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.5, 4), toon('#b9783f'));
      roof.geometry.rotateY(Math.PI / 4);
      roof.castShadow = true;
      add(roof, 0, 1.85, 0);
      add(box(0.9, 0.06, 0.06, '#7b5738'), 0, 1.5, 0);
      add(cyl(0.1, 0.08, 0.14, '#8a5a35', 8), 0.3, 1.25, 0);
      break;
    }
    case 'fountain': {
      add(cyl(1.0, 1.05, 0.4, '#bdb2a1', 16), 0, 0.2, 0);
      add(cyl(0.88, 0.88, 0.05, '#6cb5d1', 16), 0, 0.4, 0);
      add(cyl(0.16, 0.22, 0.9, '#cfc4b2', 10), 0, 0.7, 0);
      add(cyl(0.48, 0.2, 0.14, '#bdb2a1', 12), 0, 1.15, 0);
      add(cyl(0.34, 0.34, 0.03, '#6cb5d1', 12), 0, 1.23, 0);
      add(sphere(0.12, '#9fd8ec', 8), 0, 1.38, 0);
      break;
    }
    case 'stall': {
      const palette: Record<string, [string, string]> = { stall_produce: ['#6aa95a', '#f6e7c8'], stall_fenn: ['#d1573f', '#f6e7c8'], stall_flowers: ['#d17fa3', '#f6e7c8'] };
      const [c1, c2] = palette[o.id.split('.')[1]] ?? ['#d1573f', '#f6e7c8'];
      add(box(o.w - 0.1, 0.8, 0.7, '#a0764a'), 0, 0.4, 0);
      add(box(o.w, 0.06, 0.8, '#c9a06b'), 0, 0.83, 0);
      for (const s of [-1, 1]) add(box(0.07, 1.9, 0.07, '#7b5738'), (s * (o.w - 0.2)) / 2, 0.95, -0.28);
      const n = o.w * 3;
      for (let i = 0; i < n; i++) {
        const s = box(0.34, 0.05, 0.95, i % 2 ? c2 : c1);
        s.position.set(-o.w / 2 + 0.2 + i * (o.w / n) * 1.02, 1.95 - 0.05, 0.1);
        s.rotation.x = 0.3;
        g.add(s);
      }
      // wares
      const wares = o.id.endsWith('stall_flowers') ? ['#f28cb1', '#f6d365', '#b794f4', '#fd8c8c'] : o.id.endsWith('stall_fenn') ? ['#e0b04a', '#c0504d', '#6aa95a', '#f6e7c8'] : ['#c0504d', '#f2c14e', '#6aa95a', '#e6a07a'];
      for (let i = 0; i < o.w * 4; i++) {
        const s = sphere(0.1, wares[i % wares.length], 7);
        s.position.set(-o.w / 2 + 0.2 + i * 0.22, 0.97 + (i % 2) * 0.04, 0.12 + (i % 3) * 0.06);
        g.add(s);
      }
      add(box(0.5, 0.3, 0.04, '#f6e7c8'), -o.w / 2 + 0.6, 1.2, 0.34);
      break;
    }
    case 'stage': {
      add(box(o.w - 0.05, 0.22, o.h - 0.05, '#a77b4b'), 0, 0.11, 0);
      add(box(o.w - 0.2, 0.03, o.h - 0.2, '#c9a06b'), 0, 0.24, 0);
      if (o.w >= 3) {
        // bunting
        for (let i = 0; i < 7; i++) {
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 3), toon(['#d1573f', '#f6d365', '#5aa0bf', '#6aa95a'][i % 4]));
          f.position.set(-o.w / 2 + 0.2 + i * ((o.w - 0.4) / 6), 1.5 - Math.sin((i / 6) * Math.PI) * 0.12 - 0.1, -o.h / 2 + 0.1);
          f.rotation.z = Math.PI;
          g.add(f);
        }
        add(cyl(0.03, 0.03, 1.7, '#7b5738', 6), -o.w / 2 + 0.1, 0.85, -o.h / 2 + 0.1);
        add(cyl(0.03, 0.03, 1.7, '#7b5738', 6), o.w / 2 - 0.1, 0.85, -o.h / 2 + 0.1);
      } else {
        add(cyl(0.015, 0.015, 1.1, '#6b6059', 6), 0.3, 0.8, 0);
        add(sphere(0.06, '#3b3a4a', 6), 0.3, 1.36, 0);
      }
      break;
    }
    case 'noticeboard': {
      add(box(0.08, 1.2, 0.08, '#7b5738'), -0.4, 0.6, 0);
      add(box(0.08, 1.2, 0.08, '#7b5738'), 0.4, 0.6, 0);
      add(box(1.0, 0.7, 0.07, '#c9a06b'), 0, 1.15, 0);
      const colors = ['#f6e7c8', '#fdf0a6', '#cfe8f0', '#f6c8d0'];
      for (let i = 0; i < 5; i++) add(box(0.22, 0.26, 0.02, colors[i % 4]), -0.35 + i * 0.17, 1.15 + (i % 2) * 0.12 - 0.05, 0.05).rotation.z = (i - 2) * 0.1;
      break;
    }
    case 'flowerbed': {
      add(box(o.w - 0.05, 0.14, o.h - 0.05, '#7a5c43'), 0, 0.07, 0);
      for (let i = 0; i < o.w * o.h * 4; i++) {
        const s = sphere(0.09, FLOWER_COLORS[i % FLOWER_COLORS.length], 6);
        s.position.set(-o.w / 2 + 0.2 + ((i * 0.37) % (o.w - 0.4)), 0.25 + (i % 3) * 0.05, -o.h / 2 + 0.2 + ((i * 0.53) % (o.h - 0.4)));
        g.add(s);
      }
      break;
    }
    case 'pond':
      break; // water is part of the terrain
    case 'dock': {
      add(box(0.9, 0.08, 1.0, '#a77b4b'), 0, 0.05, 0);
      for (const sx of [-1, 1]) add(cyl(0.05, 0.05, 0.5, '#7b5738', 6), sx * 0.42, 0.25, -0.42);
      break;
    }
    case 'swing': {
      for (const s of [-1, 1]) {
        const leg1 = box(0.06, 1.5, 0.06, '#7b5738');
        leg1.position.set(s * 0.55, 0.75, 0.2);
        leg1.rotation.x = 0.2;
        g.add(leg1);
        const leg2 = box(0.06, 1.5, 0.06, '#7b5738');
        leg2.position.set(s * 0.55, 0.75, -0.2);
        leg2.rotation.x = -0.2;
        g.add(leg2);
      }
      add(box(1.2, 0.06, 0.06, '#7b5738'), 0, 1.45, 0);
      const swing = new THREE.Group();
      swing.name = 'swingSeat';
      swing.position.set(0, 1.45, 0);
      const seatM = box(0.4, 0.05, 0.22, '#d1573f');
      seatM.position.y = -1.0;
      swing.add(seatM);
      for (const s of [-1, 1]) {
        const rope = box(0.02, 1.0, 0.02, '#e7d3b0');
        rope.position.set(s * 0.18, -0.5, 0);
        swing.add(rope);
      }
      g.add(swing);
      break;
    }
    case 'picnic': {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.2, o.h - 0.2), toon('#e7655d'));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.01;
      m.receiveShadow = true;
      g.add(m);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
        if ((i + j) % 2 === 0) {
          const sq = new THREE.Mesh(new THREE.PlaneGeometry((o.w - 0.2) / 4, (o.h - 0.2) / 4), toon('#ffffff'));
          sq.rotation.x = -Math.PI / 2;
          sq.position.set(-(o.w - 0.2) / 2 + (i + 0.5) * ((o.w - 0.2) / 4), 0.015, -(o.h - 0.2) / 2 + (j + 0.5) * ((o.h - 0.2) / 4));
          g.add(sq);
        }
      add(cyl(0.18, 0.15, 0.2, '#c9a06b', 8), 0.2, 0.12, 0.1);
      add(sphere(0.1, '#e0b04a', 6), 0.2, 0.25, 0.1);
      break;
    }
  }
  g.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return g;
}

export function buildObjects(map: MapData): { group: THREE.Group; byId: Map<string, THREE.Group> } {
  const group = new THREE.Group();
  group.name = 'objects';
  const byId = new Map<string, THREE.Group>();
  for (const o of map.objects) {
    const g = buildObject(o);
    group.add(g);
    byId.set(o.id, g);
  }
  // town square sign
  const sq = map.locations.find((l) => l.id === 'square');
  if (sq) {
    const s = signMesh('Town Square', 2.0, 0.5);
    s.position.set(sq.bounds.x + sq.bounds.w / 2, 0.9, sq.bounds.y + sq.bounds.h - 0.2);
    const post = box(0.06, 0.9, 0.06, '#6e4f32');
    post.position.set(s.position.x, 0.45, s.position.z);
    group.add(s, post);
  }
  for (const [id, label, dx, dz] of [['market', 'Market', 0, 5.6], ['park', 'Park', 0, 11.4], ['pond', 'Pond', 0, -0.2], ['well', 'Old Well', 0, -0.6], ['orchard', 'Orchard', 0, -0.5]] as Array<[string, string, number, number]>) {
    const l = map.locations.find((x) => x.id === id);
    if (!l) continue;
    const sgn = signMesh(label, 1.4, 0.46);
    sgn.position.set(l.bounds.x + l.bounds.w / 2 + dx, 0.85, l.bounds.y + dz);
    const post = box(0.06, 0.85, 0.06, '#6e4f32');
    post.position.set(sgn.position.x, 0.42, sgn.position.z);
    group.add(sgn, post);
  }
  mergeStatic(group, () => false, { vertexColors: true });
  return { group, byId };
}

const RING_GEO = new THREE.RingGeometry(0.22, 0.3, 20);
const RING_MAT_OFFERING = new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.7, side: THREE.DoubleSide });
const RING_MAT_CREATION = new THREE.MeshBasicMaterial({ color: '#b9f0d0', transparent: true, opacity: 0.7, side: THREE.DoubleSide });

export function itemMesh(kind: 'offering' | 'creation', name: string, sub?: string): THREE.Group {
  const g = new THREE.Group();
  const n = (kind === 'creation' && sub ? `~${sub} ` : '') + name.toLowerCase();
  const glow = new THREE.Mesh(RING_GEO, kind === 'offering' ? RING_MAT_OFFERING : RING_MAT_CREATION);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.03;
  g.add(glow);
  const body = new THREE.Group();
  body.name = 'itemBody';
  if (kind === 'creation') {
    creationBody(body, sub ?? 'invention', name);
    if (['invention', 'book', 'recipe', 'trophy', 'pumpkin', 'flowers'].includes(sub ?? 'invention')) body.scale.setScalar(1.45);
  } else if (/flower|rose|tulip|daisy/.test(n)) {
    const stem = cyl(0.015, 0.015, 0.25, '#5d9e5b', 5);
    stem.position.y = 0.15;
    const head = sphere(0.09, '#f28cb1', 8);
    head.position.y = 0.3;
    body.add(stem, head);
  } else if (/book|novel|poem|diary/.test(n)) {
    const b = box(0.3, 0.07, 0.22, '#4f81bd');
    b.position.y = 0.1;
    const p = box(0.27, 0.05, 0.2, '#f6e7c8');
    p.position.y = 0.1;
    p.position.x = 0.015;
    body.add(p, b);
  } else if (/cake|pie|bread|cookie|muffin|scone/.test(n)) {
    const c = cyl(0.14, 0.15, 0.1, '#e6b37a', 10);
    c.position.y = 0.1;
    const t = cyl(0.12, 0.12, 0.04, '#f6e7c8', 10);
    t.position.y = 0.17;
    const cherry = sphere(0.035, '#d1573f', 6);
    cherry.position.y = 0.22;
    body.add(c, t, cherry);
  } else if (/key/.test(n)) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12), toon('#f2c14e'));
    ring.position.y = 0.22;
    const shaft = cyl(0.015, 0.015, 0.2, '#f2c14e', 5);
    shaft.position.y = 0.1;
    body.add(ring, shaft);
  } else {
    const gift = box(0.2, 0.18, 0.2, '#b794f4');
    gift.position.y = 0.12;
    const ribbon = box(0.22, 0.04, 0.05, '#f6d365');
    ribbon.position.y = 0.12;
    const ribbon2 = box(0.05, 0.04, 0.22, '#f6d365');
    ribbon2.position.y = 0.12;
    body.add(gift, ribbon, ribbon2);
  }
  g.add(body);
  mergeStatic(g, (o) => o.name === 'spin', { vertexColors: true });
  return g;
}

/** 3D bodies for things the villagers make (kept low-poly and toon-friendly). */
function creationBody(body: THREE.Group, sub: string, name: string) {
  const seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const pick = <T,>(xs: T[], k = 0) => xs[(seed >>> k) % xs.length];
  switch (sub) {
    case 'invention': {
      const col = pick(['#d98b5f', '#7fb6e8', '#8fd19e', '#f2cf6e', '#c38d9e'], 3);
      const base = box(0.26, 0.1, 0.22, '#8d99a6');
      base.position.y = 0.08;
      const tank = cyl(0.09, 0.09, 0.2, col, 10);
      tank.position.set(-0.04, 0.23, 0);
      const gear = cyl(0.1, 0.1, 0.04, '#e0b04a', 8);
      gear.rotation.x = Math.PI / 2;
      gear.position.set(0.08, 0.24, 0.1);
      gear.name = 'spin';
      const pipe = cyl(0.025, 0.025, 0.2, '#6b6f78', 6);
      pipe.position.set(0.1, 0.2, -0.03);
      const top = sphere(0.05, '#f2c14e', 8);
      top.position.set(-0.04, 0.38, 0);
      body.add(base, tank, gear, pipe, top);
      break;
    }
    case 'book': {
      const cols = ['#4f81bd', '#c0504d', '#8064a2', '#4bacc6', '#d9a441'];
      const n = 2 + (seed % 2);
      for (let i = 0; i < n; i++) {
        const b = box(0.3 - i * 0.02, 0.07, 0.22, cols[(seed + i * 2) % cols.length]);
        b.position.set(0, 0.06 + i * 0.075, 0);
        b.rotation.y = (i - 1) * 0.12;
        const pages = box(0.27 - i * 0.02, 0.05, 0.2, '#f6e7c8');
        pages.position.set(0.012, 0.06 + i * 0.075, 0);
        pages.rotation.y = b.rotation.y;
        body.add(pages, b);
      }
      break;
    }
    case 'pumpkin': {
      for (let i = -1; i <= 1; i++) {
        const lobe = sphere(0.2 - Math.abs(i) * 0.03, '#e8873a', 10);
        lobe.scale.set(0.8, 0.85, 0.8);
        lobe.position.set(i * 0.1, 0.17, 0);
        body.add(lobe);
      }
      const stem = cyl(0.025, 0.035, 0.1, '#5d7a3a', 6);
      stem.position.y = 0.4;
      body.add(stem);
      break;
    }
    case 'recipe': {
      const post = cyl(0.015, 0.015, 0.26, '#8b6b4a', 5);
      post.position.y = 0.13;
      const card = box(0.26, 0.2, 0.025, '#fff4d6');
      card.position.y = 0.33;
      const line = box(0.18, 0.02, 0.03, '#c9a36a');
      line.position.set(0, 0.36, 0);
      const line2 = box(0.14, 0.02, 0.03, '#c9a36a');
      line2.position.set(-0.02, 0.31, 0);
      body.add(post, card, line, line2);
      break;
    }
    case 'trophy': {
      const plank = box(0.34, 0.04, 0.12, '#8b6b4a');
      plank.position.y = 0.05;
      const fish = sphere(0.08, '#7fb6e8', 8);
      fish.scale.set(1.5, 0.8, 0.6);
      fish.position.y = 0.13;
      const tail = box(0.06, 0.08, 0.02, '#5a9ac8');
      tail.position.set(0.14, 0.13, 0);
      tail.rotation.z = 0.5;
      body.add(plank, fish, tail);
      break;
    }
    case 'sign': {
      const p1 = cyl(0.025, 0.025, 0.5, '#8b6b4a', 6);
      p1.position.set(-0.2, 0.25, 0);
      const p2 = p1.clone();
      p2.position.x = 0.2;
      const board = box(0.5, 0.2, 0.04, '#e0b04a');
      board.position.y = 0.5;
      board.rotation.z = 0.03;
      const stripe = box(0.4, 0.04, 0.05, '#d1573f');
      stripe.position.y = 0.5;
      body.add(p1, p2, board, stripe);
      break;
    }
    case 'mural': {
      const wall = box(0.8, 0.45, 0.05, '#efe5d0');
      wall.position.y = 0.3;
      const cols = ['#d1573f', '#7fb6e8', '#8fd19e', '#f2cf6e', '#c38d9e'];
      for (let i = 0; i < 5; i++) {
        const blob = sphere(0.07 + (i % 2) * 0.03, cols[i], 6);
        blob.position.set(-0.28 + i * 0.14, 0.3 + (i % 2) * 0.08, 0.04);
        blob.scale.z = 0.3;
        body.add(blob);
      }
      body.add(wall);
      break;
    }
    case 'bunting': {
      const cols = ['#d1573f', '#f2cf6e', '#7fb6e8', '#8fd19e', '#c38d9e'];
      const l = cyl(0.02, 0.02, 0.7, '#8b6b4a', 5);
      l.position.set(-0.55, 0.35, 0);
      const r = l.clone();
      r.position.x = 0.55;
      body.add(l, r);
      for (let i = 0; i < 7; i++) {
        const flag = box(0.1, 0.12, 0.01, cols[i % cols.length]);
        flag.position.set(-0.45 + i * 0.15, 0.62 - Math.sin((i / 6) * Math.PI) * 0.1, 0);
        flag.rotation.z = Math.PI / 4;
        body.add(flag);
      }
      break;
    }
    case 'bench': {
      const seat = box(0.5, 0.05, 0.18, '#a97c50');
      seat.position.y = 0.2;
      const back = box(0.5, 0.18, 0.03, '#a97c50');
      back.position.set(0, 0.32, -0.08);
      for (const x of [-0.2, 0.2]) {
        const leg = box(0.04, 0.2, 0.15, '#7a5a38');
        leg.position.set(x, 0.1, 0);
        body.add(leg);
      }
      body.add(seat, back);
      break;
    }
    case 'flowers': {
      for (let i = 0; i < 5; i++) {
        const st = cyl(0.012, 0.012, 0.22, '#5d9e5b', 5);
        st.position.set(-0.2 + i * 0.1, 0.12, (i % 2) * 0.06);
        const hd = sphere(0.06, ['#f28cb1', '#f2cf6e', '#e8873a'][i % 3], 7);
        hd.position.set(st.position.x, 0.26, st.position.z);
        body.add(st, hd);
      }
      const pk = sphere(0.14, '#e8873a', 9);
      pk.scale.set(1, 0.8, 1);
      pk.position.set(0.25, 0.12, 0.1);
      body.add(pk);
      break;
    }
    default: {
      const base = box(0.22, 0.1, 0.22, '#8d99a6');
      base.position.y = 0.08;
      const gear = cyl(0.1, 0.1, 0.05, '#d98b5f', 8);
      gear.position.y = 0.2;
      gear.rotation.x = Math.PI / 2;
      body.add(base, gear);
    }
  }
}
