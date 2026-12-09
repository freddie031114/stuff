import * as THREE from 'three';
import type { LocationDef, MapData, Rect } from '@town/shared';
import { PAL } from './palette';
import { box, cyl, sphere, signMesh, textTexture, toon } from './materials';
import { mergeStatic } from './merge';

export interface BuildingView {
  id: string;
  loc: LocationDef;
  group: THREE.Group;
  fade: THREE.Group;
  fadeMats: THREE.Material[];
  interior: Rect;
  opacity: number;
  nameplate?: { mesh: THREE.Mesh; set(text: string): void };
  chimneyTop?: THREE.Vector3;
  /** winter snow on the roof (hidden the rest of the year) */
  snow?: THREE.Mesh;
}

export interface LightRegistry {
  /** window glass materials: switched between day glass and night glow */
  windows: THREE.MeshBasicMaterial[];
  /** other glowing things (lamp bulbs) */
  glow: THREE.MeshBasicMaterial[];
}

const DAY_GLASS = new THREE.Color('#aed6e8');
export const NIGHT_GLOW = new THREE.Color('#ffd27a');

function windowPane(glass: THREE.MeshBasicMaterial, w: number, h: number, facing: 'south' | 'east' | 'west' | 'north'): THREE.Group {
  const g = new THREE.Group();
  const frame = box(w + 0.14, h + 0.14, 0.06, '#f4ecd8', { cast: false });
  g.add(frame);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
  pane.position.z = 0.035;
  g.add(pane);
  const bar1 = box(0.04, h, 0.02, '#f4ecd8', { cast: false });
  bar1.position.z = 0.045;
  const bar2 = box(w, 0.04, 0.02, '#f4ecd8', { cast: false });
  bar2.position.z = 0.045;
  g.add(bar1, bar2);
  g.rotation.y = facing === 'south' ? 0 : facing === 'north' ? Math.PI : facing === 'east' ? Math.PI / 2 : -Math.PI / 2;
  return g;
}

/** Make every material in the group unique + transparent so the group can fade out as a unit. */
function fadeify(group: THREE.Object3D, mats: THREE.Material[]) {
  const seen = new Map<THREE.Material, THREE.Material>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.Material;
    // window glass materials are shared with the light registry: keep them, only make transparent
    let dst = seen.get(src);
    if (!dst) {
      dst = src instanceof THREE.MeshBasicMaterial && !('map' in src && src.map) ? src : src.clone();
      dst.transparent = true;
      seen.set(src, dst);
      mats.push(dst);
    }
    m.material = dst;
  });
}

export function buildBuildings(map: MapData, reg: LightRegistry): { group: THREE.Group; buildings: BuildingView[] } {
  const group = new THREE.Group();
  group.name = 'buildings';
  const out: BuildingView[] = [];
  let houseIndex = 0;

  for (const loc of map.locations) {
    if (!loc.building || !loc.door) continue;
    const b = loc.bounds;
    const isHouse = loc.kind === 'house';
    const H = loc.kind === 'library' ? 2.3 : isHouse ? 1.55 : 1.95;
    const T = 0.3; // wall thickness
    const wallColor = loc.kind === 'library' ? '#c9b5a2' : loc.kind === 'workshop' ? '#b9a68c' : loc.kind === 'cafe' ? '#f1d9b5' : loc.color;
    const trim = '#f4ecd8';
    const roofColor = loc.kind === 'library' ? '#5d6d7e' : loc.kind === 'cafe' ? '#c8553d' : loc.kind === 'workshop' ? '#6b8f71' : PAL.roofs[(houseIndex++ * 5 + 1) % PAL.roofs.length];

    // one glass material per group (static / fading) so a building's window panes merge into a single draw
    const glassStatic = new THREE.MeshBasicMaterial({ color: DAY_GLASS.clone() });
    const glassFade = new THREE.MeshBasicMaterial({ color: DAY_GLASS.clone() });
    reg.windows.push(glassStatic, glassFade);
    const g = new THREE.Group();
    g.name = loc.id;
    const fade = new THREE.Group();
    fade.name = `${loc.id}-fade`;
    g.add(fade);

    const X0 = b.x;
    const Z0 = b.y;
    const X1 = b.x + b.w;
    const Z1 = b.y + b.h;
    const dx = loc.door.x;

    // ---- static walls (north, east, west) with cream interior lining
    const wallMat = wallColor;
    const north = box(b.w, H, T, wallMat);
    north.position.set((X0 + X1) / 2, H / 2, Z0 + T / 2);
    const west = box(T, H, b.h, wallMat);
    west.position.set(X0 + T / 2, H / 2, (Z0 + Z1) / 2);
    const east = box(T, H, b.h, wallMat);
    east.position.set(X1 - T / 2, H / 2, (Z0 + Z1) / 2);
    g.add(north, west, east);
    const lining = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toon('#f3e6cf'));
      p.position.set(x, y, z);
      p.rotation.y = ry;
      p.receiveShadow = true;
      g.add(p);
    };
    lining(b.w - 2 * T, H - 0.05, (X0 + X1) / 2, H / 2, Z0 + T + 0.01, 0);
    lining(b.h - T, H - 0.05, X0 + T + 0.01, H / 2, (Z0 + Z1) / 2 - T / 2, Math.PI / 2);
    lining(b.h - T, H - 0.05, X1 - T - 0.01, H / 2, (Z0 + Z1) / 2 - T / 2, -Math.PI / 2);
    // base trim strip and corner posts
    for (const [x, z] of [[X0 + 0.07, Z0 + 0.07], [X1 - 0.07, Z0 + 0.07], [X0 + 0.07, Z1 - 0.07], [X1 - 0.07, Z1 - 0.07]]) {
      const post = box(0.16, H + 0.04, 0.16, trim);
      post.position.set(x, H / 2, z);
      (z > Z0 + 1 ? fade : g).add(post);
    }
    const skirtN = box(b.w, 0.18, T + 0.05, '#8d7b68');
    skirtN.position.set((X0 + X1) / 2, 0.09, Z0 + T / 2);
    g.add(skirtN);

    // ---- windows on side walls
    const nSide = Math.max(1, Math.floor((b.h - 2) / 2.2));
    for (let i = 0; i < nSide; i++) {
      const z = Z0 + 1.5 + ((b.h - 3.2) * (i + 0.5)) / nSide + 0.4;
      const w1 = windowPane(glassStatic, 0.55, 0.65, 'west');
      w1.position.set(X0 - 0.005, H * 0.58, z);
      const w2 = windowPane(glassStatic, 0.55, 0.65, 'east');
      w2.position.set(X1 + 0.005, H * 0.58, z);
      g.add(w1, w2);
    }
    const wn = windowPane(glassStatic, 0.6, 0.65, 'north');
    wn.position.set((X0 + X1) / 2, H * 0.58, Z0 - 0.005);
    g.add(wn);

    // ---- south wall (fade group): segments left/right of the door + lintel
    const leftW = dx - X0;
    const rightW = X1 - (dx + 1);
    const sl = box(leftW, H, T, wallMat);
    sl.position.set(X0 + leftW / 2, H / 2, Z1 - T / 2);
    const sr = box(rightW, H, T, wallMat);
    sr.position.set(dx + 1 + rightW / 2, H / 2, Z1 - T / 2);
    const doorH = 1.35;
    const lintel = box(1, H - doorH, T, wallMat);
    lintel.position.set(dx + 0.5, doorH + (H - doorH) / 2, Z1 - T / 2);
    fade.add(sl, sr, lintel);
    const frameL = box(0.1, doorH, T + 0.06, trim);
    frameL.position.set(dx + 0.05, doorH / 2, Z1 - T / 2);
    const frameR = frameL.clone();
    frameR.position.x = dx + 0.95;
    fade.add(frameL, frameR);
    const doorLeaf = box(0.08, doorH - 0.05, 0.62, isHouse ? ['#b5523b', '#3d6f8f', '#d19b3d', '#5e8c61', '#8a5a9e', '#c76d7e'][(houseIndex + 2) % 6] : '#8a5a35');
    doorLeaf.position.set(dx + 0.12, (doorH - 0.05) / 2, Z1 - T - 0.25);
    doorLeaf.rotation.y = -0.15;
    fade.add(doorLeaf);
    // threshold step + mat
    const step = box(1.1, 0.07, 0.5, '#9a9088');
    step.position.set(dx + 0.5, 0.035, Z1 + 0.22);
    g.add(step);
    // front windows flanking the door
    const winXs: number[] = [];
    if (leftW >= 1.6) winXs.push(X0 + leftW / 2 + (leftW > 3 ? 0 : 0));
    if (rightW >= 1.6) winXs.push(dx + 1 + rightW / 2);
    if (b.w >= 8 && leftW > 3.2) winXs.push(X0 + 1.6);
    if (b.w >= 8 && rightW > 3.2) winXs.push(X1 - 1.6);
    for (const x of winXs) {
      const w = windowPane(glassFade, 0.7, 0.62, 'south');
      w.position.set(x, H * 0.55, Z1 + 0.005);
      fade.add(w);
      const sill = box(0.9, 0.07, 0.18, trim);
      sill.position.set(x, H * 0.55 - 0.4, Z1 + 0.06);
      fade.add(sill);
      if (isHouse || loc.kind === 'cafe') {
        const fb = box(0.8, 0.14, 0.14, '#7a5636');
        fb.position.set(x, H * 0.55 - 0.5, Z1 + 0.14);
        fade.add(fb);
        for (let i = 0; i < 5; i++) {
          const f = sphere(0.075, ['#f28cb1', '#f6d365', '#ffffff', '#b794f4', '#ff9f6b'][i % 5], 6);
          f.position.set(x - 0.32 + i * 0.16, H * 0.55 - 0.38, Z1 + 0.14);
          fade.add(f);
        }
      }
    }

    // ---- sign above door
    const signText = loc.kind === 'house' ? '' : (loc.sign ?? loc.name);
    if (signText) {
      const s = signMesh(signText, Math.min(2.4, 0.5 + signText.length * 0.2), 0.52);
      s.position.set(dx + 0.5, H + 0.12, Z1 + 0.12);
      fade.add(s);
      const post1 = box(0.05, 0.3, 0.05, '#6e4f32');
      post1.position.set(dx + 0.5 - 0.5, H - 0.02, Z1 + 0.1);
      fade.add(post1);
    }

    // ---- roof (hip) with chimney
    const ov = 0.45;
    const rh = loc.kind === 'library' ? 1.05 : isHouse ? 1.15 : 1.0;
    const rg = new THREE.ConeGeometry(1, 1, 4);
    rg.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(rg, toon(roofColor));
    roof.scale.set(((b.w + ov * 2) / 2) * Math.SQRT2, rh, ((b.h + ov * 2) / 2) * Math.SQRT2);
    roof.position.set((X0 + X1) / 2, H + rh / 2, (Z0 + Z1) / 2);
    roof.castShadow = true;
    roof.receiveShadow = true;
    fade.add(roof);
    const eave = box(b.w + ov * 2, 0.08, b.h + ov * 2, '#6e4f32', { cast: false });
    eave.position.set((X0 + X1) / 2, H + 0.02, (Z0 + Z1) / 2);
    fade.add(eave);
    const chimney = box(0.42, rh * 0.95, 0.42, '#a0644a');
    chimney.position.set(X1 - 1.1, H + rh * 0.55, Z0 + 1.2);
    const cap = box(0.52, 0.1, 0.52, '#6b4a3a');
    cap.position.set(X1 - 1.1, H + rh * 1.05, Z0 + 1.2);
    fade.add(chimney, cap);

    // ---- per-kind flourishes
    if (loc.kind === 'cafe') {
      // striped awning
      for (let i = 0; i < 6; i++) {
        const stripe = box(0.34, 0.06, 1.1, i % 2 ? '#f6e7c8' : '#d1573f', { cast: true });
        stripe.position.set(dx + 0.5 - 1.0 + i * 0.4, 1.7, Z1 + 0.55);
        stripe.rotation.x = 0.35;
        fade.add(stripe);
      }
      // outdoor parasol + table
      const t = cyl(0.3, 0.3, 0.05, '#8a5a35');
      t.position.set(dx - 2, 0.55, Z1 + 1.3);
      const tl = cyl(0.04, 0.04, 0.55, '#6e4f32');
      tl.position.set(dx - 2, 0.27, Z1 + 1.3);
      const para = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.35, 8), toon('#e8886a'));
      para.position.set(dx - 2, 1.5, Z1 + 1.3);
      para.castShadow = true;
      const pole = cyl(0.025, 0.025, 1.3, '#6e4f32');
      pole.position.set(dx - 2, 0.8, Z1 + 1.3);
      g.add(t, tl, para, pole);
      for (const a of [0.7, 3.8]) {
        const stool = cyl(0.14, 0.14, 0.32, '#8a5a35');
        stool.position.set(dx - 2 + Math.cos(a) * 0.55, 0.16, Z1 + 1.3 + Math.sin(a) * 0.55);
        g.add(stool);
      }
      // coffee cup emblem on the roof
      const cup = cyl(0.2, 0.15, 0.28, '#fff7e6');
      cup.position.set((X0 + X1) / 2 - 1.5, H + rh * 0.42, Z1 + 0.05);
      cup.scale.set(1, 1, 1);
      fade.add(cup);
    }
    if (loc.kind === 'library') {
      // cupola tower with a little clock
      const tower = box(1.2, 1.1, 1.2, '#d6c3ad');
      tower.position.set((X0 + X1) / 2, H + rh + 0.35, (Z0 + Z1) / 2);
      const tcap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 4), toon('#4a5968'));
      tcap.geometry.rotateY(Math.PI / 4);
      tcap.position.set((X0 + X1) / 2, H + rh + 1.35, (Z0 + Z1) / 2);
      tcap.castShadow = true;
      const clock = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ map: textTexture('🕘', { w: 96, h: 96, bg: '#fffdf5', font: '60px sans-serif' }) }));
      clock.position.set((X0 + X1) / 2, H + rh + 0.4, (Z0 + Z1) / 2 + 0.62);
      fade.add(tower, tcap, clock);
      // book stack outside
      for (let i = 0; i < 3; i++) {
        const bk = box(0.5 - i * 0.05, 0.1, 0.34, ['#c0504d', '#4f81bd', '#9bbb59'][i]);
        bk.position.set(dx + 1.6, 0.05 + i * 0.1, Z1 + 0.5);
        bk.rotation.y = i * 0.3;
        g.add(bk);
      }
    }
    if (loc.kind === 'workshop') {
      // gear on the roof + big chimney + anvil outside
      const gear = cyl(0.42, 0.42, 0.14, '#7d8794', 10);
      gear.rotation.x = Math.PI / 2;
      gear.position.set((X0 + X1) / 2 - 1.2, H + rh * 0.55, Z1 + 0.15);
      for (let i = 0; i < 8; i++) {
        const tooth = box(0.14, 0.14, 0.14, '#7d8794');
        const a = (i / 8) * Math.PI * 2;
        tooth.position.set(gear.position.x + Math.cos(a) * 0.5, gear.position.y + Math.sin(a) * 0.5, gear.position.z);
        fade.add(tooth);
      }
      fade.add(gear);
      const bigChim = box(0.6, 1.6, 0.6, '#8c5a45');
      bigChim.position.set(X0 + 1.6, H + 0.7, Z0 + 1.4);
      fade.add(bigChim);
      const crate = box(0.55, 0.55, 0.55, '#a0764a');
      crate.position.set(dx - 1.6, 0.28, Z1 + 0.6);
      const crate2 = box(0.4, 0.4, 0.4, '#8f6840');
      crate2.position.set(dx - 1.15, 0.2, Z1 + 0.55);
      crate2.rotation.y = 0.4;
      g.add(crate, crate2);
    }
    if (isHouse) {
      // mailbox + tiny garden patch
      const mp = cyl(0.03, 0.03, 0.5, '#6e4f32');
      mp.position.set(dx + 1.3, 0.25, Z1 + 0.7);
      const mb = box(0.2, 0.16, 0.28, '#d1573f');
      mb.position.set(dx + 1.3, 0.55, Z1 + 0.7);
      g.add(mp, mb);
      // nameplate (updated at runtime with the owner's name)
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 80;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.3), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      plate.position.set(dx + 0.5, doorH + 0.22, Z1 + 0.04);
      fade.add(plate);
      const set = (text: string) => {
        const c2 = canvas.getContext('2d')!;
        c2.clearRect(0, 0, 256, 80);
        c2.fillStyle = '#fff6e3';
        c2.fillRect(0, 0, 256, 80);
        c2.strokeStyle = '#8a5a35';
        c2.lineWidth = 8;
        c2.strokeRect(4, 4, 248, 72);
        c2.fillStyle = '#4a3320';
        c2.font = 'bold 40px "Trebuchet MS", sans-serif';
        c2.textAlign = 'center';
        c2.textBaseline = 'middle';
        c2.fillText(text, 128, 42);
        tex.needsUpdate = true;
      };
      set(loc.name.replace('House ', 'No. '));
      out.push({ id: loc.id, loc, group: g, fade, fadeMats: [], interior: { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }, opacity: 1, nameplate: { mesh: plate, set } });
    }

    // ---- finish
    const view: BuildingView =
      out.find((o) => o.id === loc.id) ?? { id: loc.id, loc, group: g, fade, fadeMats: [], interior: { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }, opacity: 1 };
    view.chimneyTop = new THREE.Vector3(X1 - 1.1, H + rh * 1.1, Z0 + 1.2);
    mergeStatic(fade, () => false, { vertexColors: true });
    mergeStatic(g, (o) => o === fade, { vertexColors: true });
    // snow blanket: the top 70% of the hip roof, a hair outside it, switched on in winter by the scene
    {
      const cap = new THREE.ConeGeometry(1, 1, 4);
      cap.rotateY(Math.PI / 4);
      const snow = new THREE.Mesh(cap, toon('#f3f7f9'));
      const k = 0.7;
      snow.scale.set(((b.w + ov * 2) / 2) * Math.SQRT2 * k * 1.04, rh * k * 1.02, ((b.h + ov * 2) / 2) * Math.SQRT2 * k * 1.04);
      snow.position.set((X0 + X1) / 2, H + rh - (rh * k) / 2 + 0.01, (Z0 + Z1) / 2);
      snow.receiveShadow = true;
      snow.visible = false;
      fade.add(snow);
      view.snow = snow;
    }
    fadeify(fade, view.fadeMats);
    if (!out.includes(view)) out.push(view);
    group.add(g);
  }
  return { group, buildings: out };
}

/** Called every frame: fade a building's roof/front wall when somebody is inside. */
export function updateBuildingFade(b: BuildingView, occupied: boolean, dt: number) {
  const target = occupied ? 0.1 : 1;
  b.opacity += (target - b.opacity) * Math.min(1, dt * 5);
  if (Math.abs(b.opacity - target) < 0.005) b.opacity = target;
  const visible = b.opacity > 0.02;
  b.fade.visible = visible;
  for (const m of b.fadeMats) {
    m.opacity = b.opacity;
    (m as any).depthWrite = b.opacity > 0.6;
  }
  b.fade.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = b.opacity > 0.6;
  });
}

export function setWindowLight(reg: LightRegistry, night: number, flicker = 0) {
  const c = new THREE.Color().lerpColors(DAY_GLASS, NIGHT_GLOW, Math.min(1, night));
  if (flicker) c.multiplyScalar(1 - flicker * 0.3);
  for (const m of reg.windows) m.color.copy(c);
}
