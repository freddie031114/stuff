import * as THREE from 'three';
import { TILE, type MapData } from '@town/shared';
import { PAL } from './palette';
import { hash2, toon } from './materials';
import { groundColor } from './seasons';
import type { Season } from '@town/shared';

export interface Terrain {
  group: THREE.Group;
  water: THREE.ShaderMaterial | null;
  waterMesh: THREE.Mesh | null;
  updateWater(time: number, light: number, tint: THREE.Color): void;
  setSeason(season: Season): void;
}

const tileColor = (type: number, x: number, y: number): THREE.Color => {
  const h = hash2(x, y);
  const pick = <T,>(arr: T[]) => arr[Math.floor(h * arr.length) % arr.length];
  let base: string;
  switch (type) {
    case TILE.ROAD:
      base = pick(PAL.road);
      break;
    case TILE.PLAZA:
      base = (x + y) % 2 === 0 ? PAL.plaza[0] : PAL.plaza[1];
      break;
    case TILE.FLOOR:
    case TILE.WALL:
    case TILE.DOOR:
      base = pick(PAL.floor);
      break;
    case TILE.GARDEN:
      base = PAL.garden;
      break;
    case TILE.SHORE:
      base = PAL.shore;
      break;
    case TILE.WATER:
      base = '#9c8f6b';
      break;
    default:
      base = pick(PAL.grass);
  }
  const c = new THREE.Color(base);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(0.95, Math.max(0.05, hsl.l + (hash2(y, x) - 0.5) * 0.045)));
  return c;
};

const WATER_VERT = /* glsl */ `
varying vec3 vWorld; varying vec2 vUv;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;

const WATER_FRAG = /* glsl */ `
uniform float uTime; uniform float uLight; uniform vec3 uColorA; uniform vec3 uColorB; uniform vec3 uTint;
varying vec3 vWorld; varying vec2 vUv;
void main(){
  vec2 p = vWorld.xz;
  float n = sin(p.x*2.6+uTime*0.7)*0.5 + sin(p.y*3.3+uTime*0.9)*0.5 + sin((p.x+p.y)*1.9-uTime*0.5)*0.5;
  float d = length(vUv - 0.5) * 2.0;
  vec3 col = mix(uColorB, uColorA, smoothstep(-1.2, 1.4, n) * 0.55 + (1.0 - d) * 0.25);
  float sp = smoothstep(0.93, 1.0, sin(p.x*9.0+uTime*1.8) * sin(p.y*11.0-uTime*1.5));
  col += sp * 0.32 * uLight;
  float foam = smoothstep(0.82, 0.98, d);
  col = mix(col, vec3(0.93,0.97,0.98), foam * 0.55);
  col *= mix(0.35, 1.0, uLight);
  col = mix(col, uTint, 0.12);
  gl_FragColor = vec4(col, 0.94);
}`;

export function buildTerrain(map: MapData): Terrain {
  const group = new THREE.Group();
  group.name = 'terrain';
  const { width: W, height: H } = map;

  // ---- tile instances by height class --------------------------------------
  const groups: Record<string, Array<{ x: number; y: number; type: number }>> = { low: [], mid: [], floor: [], basin: [] };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = map.tiles[y * W + x];
      const cls = t === TILE.WATER ? 'basin' : t === TILE.FLOOR || t === TILE.WALL || t === TILE.DOOR ? 'floor' : t === TILE.ROAD || t === TILE.PLAZA ? 'mid' : 'low';
      groups[cls].push({ x, y, type: t });
    }
  const heights: Record<string, number> = { low: 0, mid: 0.025, floor: 0.045, basin: -0.3 };
  const geo = new THREE.BoxGeometry(1, 0.5, 1);
  const mat = toon('#ffffff');
  const tmp = new THREE.Object3D();
  const seasonal: Array<{ mesh: THREE.InstancedMesh; kind: 'grass' | 'path'; base: THREE.Color[] }> = [];
  for (const [cls, list] of Object.entries(groups)) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    const base: THREE.Color[] = [];
    list.forEach((t, i) => {
      tmp.position.set(t.x + 0.5, heights[cls] - 0.25, t.y + 0.5);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      const c = tileColor(t.type, t.x, t.y);
      base.push(c);
      mesh.setColorAt(i, c);
    });
    // grass and paths change with the seasons; floors and the pond basin do not
    if (cls === 'low') seasonal.push({ mesh, kind: 'grass', base });
    else if (cls === 'mid') seasonal.push({ mesh, kind: 'path', base });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  }

  // ---- earth slab (diorama sides) ---------------------------------------------
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 3.2, H), toon(PAL.soil));
  slab.position.set(W / 2, -0.5 - 1.6, H / 2);
  slab.receiveShadow = true;
  group.add(slab);
  const strata = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.5, H + 0.02), toon(PAL.soilDark));
  strata.position.set(W / 2, -3.5, H / 2);
  group.add(strata);
  // a darker rim beneath tiles for contrast
  const rim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.22, H + 0.02), toon('#6d5238'));
  rim.position.set(W / 2, -0.6, H / 2);
  group.add(rim);

  // ---- grass tufts ------------------------------------------------------------------
  const tufts: Array<[number, number, number]> = [];
  for (const t of groups.low) {
    if (t.type !== TILE.GRASS) continue;
    const r = hash2(t.x * 7 + 3, t.y * 13 + 1);
    if (r < 0.55) tufts.push([t.x + 0.15 + hash2(t.x, t.y * 3) * 0.7, t.y + 0.15 + hash2(t.x * 5, t.y) * 0.7, r]);
  }
  if (tufts.length) {
    const tg = new THREE.ConeGeometry(0.07, 0.22, 4);
    const tm = new THREE.InstancedMesh(tg, toon('#ffffff'), tufts.length * 2);
    const tuftBase: THREE.Color[] = [];
    let k = 0;
    const col = new THREE.Color();
    for (const [x, z, r] of tufts)
      for (let j = 0; j < 2; j++) {
        tmp.position.set(x + j * 0.09, 0.1, z + j * 0.05);
        tmp.rotation.set(0, r * 6, (r - 0.3) * 0.5);
        tmp.scale.setScalar(0.8 + r * 0.8);
        tmp.updateMatrix();
        tm.setMatrixAt(k, tmp.matrix);
        col.set(PAL.grass[(k + (r > 0.3 ? 1 : 0)) % PAL.grass.length]).offsetHSL(0, 0, 0.05);
        tm.setColorAt(k, col);
        tuftBase.push(col.clone());
        k++;
      }
    tm.instanceMatrix.needsUpdate = true;
    tm.receiveShadow = true;
    group.add(tm);
    seasonal.push({ mesh: tm, kind: 'grass', base: tuftBase });
  }

  // ---- pond water -------------------------------------------------------------------------
  let water: THREE.ShaderMaterial | null = null;
  let waterMesh: THREE.Mesh | null = null;
  const wt = groups.basin;
  if (wt.length) {
    const minX = Math.min(...wt.map((t) => t.x));
    const maxX = Math.max(...wt.map((t) => t.x)) + 1;
    const minY = Math.min(...wt.map((t) => t.y));
    const maxY = Math.max(...wt.map((t) => t.y)) + 1;
    water = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLight: { value: 1 },
        uColorA: { value: new THREE.Color(PAL.water) },
        uColorB: { value: new THREE.Color(PAL.waterDeep) },
        uTint: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
    });
    const geom = new THREE.CircleGeometry(0.5, 40);
    geom.rotateX(-Math.PI / 2);
    waterMesh = new THREE.Mesh(geom, water);
    waterMesh.scale.set((maxX - minX) * 1.06, 1, (maxY - minY) * 1.06);
    waterMesh.position.set((minX + maxX) / 2, -0.1, (minY + maxY) / 2);
    waterMesh.receiveShadow = false;
    group.add(waterMesh);
  }

  return {
    group,
    water,
    waterMesh,
    setSeason(season) {
      const c = new THREE.Color();
      for (const e of seasonal) {
        e.base.forEach((b, i) => e.mesh.setColorAt(i, groundColor(c, b, e.kind, season)));
        if (e.mesh.instanceColor) e.mesh.instanceColor.needsUpdate = true;
      }
      if (water) {
        // a frozen, paler pond in winter
        water.uniforms.uColorA.value.set(season === 'winter' ? '#d3e8ef' : PAL.water);
        water.uniforms.uColorB.value.set(season === 'winter' ? '#a8cbd9' : PAL.waterDeep);
      }
    },
    updateWater(time, light, tint) {
      if (!water) return;
      water.uniforms.uTime.value = time;
      water.uniforms.uLight.value = light;
      water.uniforms.uTint.value.copy(tint);
    },
  };
}
