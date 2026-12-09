import * as THREE from 'three';
import { toonGradient } from './materials';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergeStats {
  before: number;
  after: number;
}

/**
 * Bake static meshes under `root` into one mesh per (material, shadow flags): the same look with far fewer draw calls.
 * Materials are shared, not cloned, so anything that animates a material (window glow, lamp bulbs, fades) keeps working.
 * Skips instanced meshes, sprites, meshes whose node (or an ancestor below `root`) matches `exclude`, and singletons.
 */
const vcCache = new Map<number, THREE.MeshToonMaterial>();
/** One shared toon material whose colour comes from the vertices: lets differently coloured parts share a draw call. */
export function vertexColorToon(side: THREE.Side = THREE.FrontSide): THREE.MeshToonMaterial {
  let m = vcCache.get(side);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient(), vertexColors: true, side });
    vcCache.set(side, m);
  }
  return m;
}

const eligible = (m: THREE.Material): m is THREE.MeshToonMaterial => m instanceof THREE.MeshToonMaterial && !m.map && !m.transparent && m.opacity === 1 && m.emissive.getHex() === 0 && !m.vertexColors && m.gradientMap === toonGradient();

export function mergeStatic(root: THREE.Object3D, exclude: (o: THREE.Object3D) => boolean = () => false, opts: { vertexColors?: boolean } = {}): MergeStats {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, THREE.Mesh[]>();
  let before = 0;
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (exclude(c)) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && m.visible) {
        before++;
        const vc = opts.vertexColors && eligible(m.material);
        const key = vc ? `vc${(m.material as THREE.MeshToonMaterial).side}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${m.renderOrder}` : `${m.material.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${m.renderOrder}`;
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = []));
        b.push(m);
      }
      // children of meshes (e.g. toon outlines) are baked on their own
      visit(c);
    }
  };
  visit(root);
  let after = before;
  const tmp = new THREE.Matrix4();
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geoms: THREE.BufferGeometry[] = [];
    for (const m of list) {
      m.updateWorldMatrix(true, false);
      let g = m.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
      g.groups = [];
      const mat = m.material as THREE.Material;
      if (opts.vertexColors && eligible(mat)) {
        const col = mat.color;
        const n = g.attributes.position.count;
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          arr[i * 3] = col.r;
          arr[i * 3 + 1] = col.g;
          arr[i * 3 + 2] = col.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      tmp.multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(tmp);
      geoms.push(g);
    }
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    if (!merged) continue;
    const first = list[0];
    const useVc = !!opts.vertexColors && merged.attributes.color && eligible(first.material as THREE.Material);
    const mesh = new THREE.Mesh(merged, useVc ? vertexColorToon((first.material as THREE.MeshToonMaterial).side) : first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.name = 'merged';
    for (const m of list) {
      m.parent?.remove(m);
      m.geometry.dispose();
    }
    root.add(mesh);
    after -= list.length - 1;
  }
  return { before, after };
}
