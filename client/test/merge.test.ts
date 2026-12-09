import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { mergeStatic } from '../src/world/merge';
import { box, cyl } from '../src/world/materials';

describe('mergeStatic', () => {
  it('bakes differently coloured toon parts into one vertex-coloured mesh and keeps world positions', () => {
    const g = new THREE.Group();
    g.position.set(5, 0, 5);
    const a = box(1, 1, 1, '#ff0000');
    a.position.set(1, 0.5, 2);
    const b = cyl(0.3, 0.3, 2, '#00ff00');
    b.position.set(-1, 1, 0);
    const c = box(1, 1, 1, '#0000ff');
    c.position.set(3, 0.5, 0);
    g.add(a, b, c);
    g.updateWorldMatrix(true, true);
    const before = new THREE.Box3().setFromObject(g);
    const stats = mergeStatic(g, () => false, { vertexColors: true });
    expect(stats.before).toBe(3);
    expect(stats.after).toBe(1);
    expect(g.children.filter((o) => (o as THREE.Mesh).isMesh)).toHaveLength(1);
    const mesh = g.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh;
    expect(mesh.geometry.attributes.color).toBeTruthy();
    g.updateWorldMatrix(true, true);
    const after = new THREE.Box3().setFromObject(g);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-4);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-4);
  });

  it('keeps excluded nodes, instanced meshes and singletons untouched; merges outline children', () => {
    const g = new THREE.Group();
    const keep = box(1, 1, 1, '#ff0000');
    keep.name = 'spin';
    const x = box(1, 1, 1, '#ff0000');
    const y = box(1, 1, 1, '#ff0000');
    x.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ color: 'black' })));
    y.add(new THREE.Mesh(new THREE.SphereGeometry(1), x.children[0].material as THREE.Material));
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    g.add(keep, x, y, inst);
    mergeStatic(g, (o) => o.name === 'spin', { vertexColors: true });
    expect(g.children.includes(keep)).toBe(true);
    expect(g.children.includes(inst)).toBe(true);
    const merged = g.children.filter((o) => o.name === 'merged');
    expect(merged).toHaveLength(2); // toon boxes (vertex colours) + the two shared-material hulls
  });
});
