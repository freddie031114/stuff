import * as THREE from 'three';
import type { Appearance, CharacterLive, Status, Vec2 } from '@town/shared';
import { toon } from './materials';

const OUTLINE = new THREE.MeshBasicMaterial({ color: '#2b2036', side: THREE.BackSide });

function part(geo: THREE.BufferGeometry, color: string, outline = 0.035): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.castShadow = true;
  m.receiveShadow = false;
  if (outline > 0) {
    const o = new THREE.Mesh(geo, OUTLINE);
    o.scale.setScalar(1 + outline / Math.max(0.1, geo.boundingSphere?.radius ?? (geo.computeBoundingSphere(), geo.boundingSphere!.radius)));
    o.userData.outline = true;
    m.add(o);
  }
  return m;
}

function textSprite(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, worldW: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }));
  s.scale.set(worldW, (worldW * h) / w, 1);
  s.renderOrder = 10;
  return s;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function nameTag(name: string, color: string): THREE.Sprite {
  const w = 256;
  const h = 64;
  return textSprite(
    (g) => {
      g.font = 'bold 30px "Trebuchet MS", "Segoe UI", sans-serif';
      const tw = Math.min(w - 24, g.measureText(name).width + 34);
      g.fillStyle = 'rgba(32,24,44,0.72)';
      roundRect(g, (w - tw) / 2, 10, tw, 44, 22);
      g.fill();
      g.fillStyle = color;
      g.beginPath();
      g.arc((w - tw) / 2 + 17, 32, 6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff8ea';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, w / 2 + 7, 34, w - 70);
    },
    w,
    h,
    1.5,
  );
}

function wrapText(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export function bubbleSprite(text: string, thought: boolean): THREE.Sprite {
  const W = 420;
  const size = 26;
  // measure first
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = `${thought ? 'italic ' : ''}${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  let t = text.length > 150 ? text.slice(0, 147) + '…' : text;
  const lines = wrapText(probe, t, W - 48);
  const lh = size * 1.25;
  const H = Math.round(lines.length * lh + 44 + 22);
  const sp = textSprite(
    (g, w, h) => {
      g.fillStyle = thought ? 'rgba(245,244,255,0.96)' : 'rgba(255,252,242,0.97)';
      g.strokeStyle = '#4a3b5c';
      g.lineWidth = 3;
      const bh = h - 22;
      if (thought) {
        g.beginPath();
        // cloudy bubble: rounded rect with scalloped feel
        roundRect(g, 4, 4, w - 8, bh - 4, 30);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(w / 2, h - 14, 9, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(w / 2 + 14, h - 4, 5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else {
        roundRect(g, 4, 4, w - 8, bh - 4, 22);
        g.fill();
        g.stroke();
        g.beginPath();
        g.moveTo(w / 2 - 12, bh - 2);
        g.lineTo(w / 2, h - 3);
        g.lineTo(w / 2 + 12, bh - 2);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = 'rgba(255,252,242,1)';
        g.fillRect(w / 2 - 11, bh - 5, 22, 6);
      }
      g.fillStyle = '#3b2a4a';
      g.font = `${thought ? 'italic ' : ''}${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, w / 2, 24 + lh / 2 + i * lh + 2));
    },
    W,
    H,
    Math.min(3.2, 1.7 + lines.length * 0.1) * (W / 420),
  );
  sp.center.set(0.5, 0);
  return sp;
}

function zSprite(): THREE.Sprite {
  const s = textSprite(
    (g, w, h) => {
      g.font = 'bold 48px "Trebuchet MS", sans-serif';
      g.fillStyle = '#e8ecff';
      g.strokeStyle = '#3b3a7a';
      g.lineWidth = 6;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.strokeText('z', w / 2, h / 2);
      g.fillText('z', w / 2, h / 2);
    },
    64,
    64,
    0.32,
  );
  return s;
}

function emoteSprite(emoji: string): THREE.Sprite {
  return textSprite(
    (g, w, h) => {
      g.font = '44px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(emoji, w / 2, h / 2 + 3);
    },
    64,
    64,
    0.42,
  );
}

export interface CharacterView {
  id: string;
  name: string;
  root: THREE.Group;
  hit: THREE.Mesh;
  pos: THREE.Vector3;
  status: Status;
  update(dt: number, time: number): void;
  setLive(c: CharacterLive, tickSeconds: number, bubbleSeconds: number): void;
  setFacing(x: number, z: number): void;
  setHidden(h: boolean): void;
  setNameTagVisible(v: boolean): void;
  speechTimer: number;
  /** world-space height added to the speech bubble so neighbouring bubbles don't overlap (set by the scene) */
  bubbleLift: number;
  /** the live speech bubble sprite, if any */
  getBubble(): THREE.Sprite | null;
  inside: boolean;
  /** want an umbrella up (set by the scene: bad weather and not indoors) */
  umbrella: boolean;
  dispose(): void;
}

const SKIP_STATUS = new Set(['sleeping']);
void SKIP_STATUS;

export function buildCharacter(id: string, name: string, ap: Appearance, accent: string): CharacterView {
  const root = new THREE.Group();
  root.name = `char:${id}`;
  const rig = new THREE.Group(); // everything that bobs/rotates for sleeping
  root.add(rig);
  root.scale.setScalar(1.3);
  const s = ap.height;
  const wdt = ap.build;

  // shadow blob
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.28, 14), new THREE.MeshBasicMaterial({ color: '#1d1530', transparent: true, opacity: 0.25, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  root.add(blob);

  const body = new THREE.Group();
  rig.add(body);
  body.scale.set(1, s, 1);

  // legs
  const mkLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.3, 0);
    const leg = part(new THREE.CylinderGeometry(0.06, 0.065, 0.28, 8), ap.outfit2, 0.02);
    leg.position.y = -0.1;
    const shoe = part(new THREE.SphereGeometry(0.085, 8, 6), '#4b3a38', 0.02);
    shoe.scale.set(1, 0.7, 1.35);
    shoe.position.set(0, -0.26, 0.03);
    pivot.add(leg, shoe);
    body.add(pivot);
    return pivot;
  };
  const legL = mkLeg(-0.1 * wdt);
  const legR = mkLeg(0.1 * wdt);

  // torso
  const torso = part(new THREE.CapsuleGeometry(0.2 * wdt, 0.22, 6, 12), ap.outfit, 0.03);
  torso.position.y = 0.52;
  torso.scale.set(1, 1, 0.9);
  body.add(torso);
  // belt / hem detail
  const hem = part(new THREE.CylinderGeometry(0.215 * wdt, 0.225 * wdt, 0.07, 14), ap.outfit2, 0);
  hem.position.y = 0.37;
  body.add(hem);

  // arms
  const mkArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.235 * wdt, 0.64, 0);
    const arm = part(new THREE.CapsuleGeometry(0.055, 0.16, 4, 8), ap.outfit, 0.02);
    arm.position.y = -0.11;
    const hand = part(new THREE.SphereGeometry(0.06, 8, 6), ap.skin, 0.02);
    hand.position.y = -0.255;
    pivot.add(arm, hand);
    body.add(pivot);
    return pivot;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  // head
  const head = new THREE.Group();
  head.position.y = 0.98;
  body.add(head);
  const skull = part(new THREE.SphereGeometry(0.3, 18, 14), ap.skin, 0.04);
  skull.scale.set(1.05, 0.95, 1);
  head.add(skull);

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#2b2036' });
  const mkEye = (x: number) => {
    const e = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
    ball.scale.set(0.9, 1.25, 0.5);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    sh.position.set(0.012, 0.02, 0.02);
    e.add(ball, sh);
    e.position.set(x, 0.0, 0.285);
    e.rotation.y = x * 0.9;
    head.add(e);
    return e;
  };
  const eyeL = mkEye(-0.11);
  const eyeR = mkEye(0.11);
  const cheekMat = new THREE.MeshBasicMaterial({ color: '#ff8fa3', transparent: true, opacity: 0.45 });
  for (const x of [-0.18, 0.18]) {
    const ch = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), cheekMat);
    ch.position.set(x, -0.075, 0.262);
    ch.rotation.y = x * 2.2;
    head.add(ch);
  }
  // mouth: a small torus arc scaled for expression
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 5, 12, Math.PI), new THREE.MeshBasicMaterial({ color: '#7a3b3b' }));
  mouth.position.set(0, -0.09, 0.288);
  mouth.rotation.z = Math.PI; // smile (arc facing up → rotate so the curve opens upwards)
  head.add(mouth);
  // brows
  const browMat = new THREE.MeshBasicMaterial({ color: '#3a2c3a' });
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.014, 0.01), browMat);
  const browR = browL.clone();
  browL.position.set(-0.11, 0.085, 0.292);
  browR.position.set(0.11, 0.085, 0.292);
  head.add(browL, browR);

  // hair
  const hairMat = toon(ap.hair);
  const hairPart = (geo: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, hairMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    head.add(m);
    return m;
  };
  const capHair = () => hairPart(new THREE.SphereGeometry(0.325, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, 0.02, -0.015, 1.05, 1, 1.02);
  switch (ap.hairStyle) {
    case 'short':
      capHair();
      hairPart(new THREE.SphereGeometry(0.12, 8, 6), 0.12, 0.2, 0.2, 1.4, 0.7, 0.8);
      break;
    case 'long':
      capHair();
      hairPart(new THREE.CapsuleGeometry(0.12, 0.34, 4, 8), -0.26, -0.15, -0.05);
      hairPart(new THREE.CapsuleGeometry(0.12, 0.34, 4, 8), 0.26, -0.15, -0.05);
      hairPart(new THREE.SphereGeometry(0.3, 12, 8), 0, -0.08, -0.14, 1.0, 1.1, 0.7);
      break;
    case 'bun':
      capHair();
      hairPart(new THREE.SphereGeometry(0.13, 10, 8), 0, 0.38, -0.05);
      break;
    case 'spiky':
      capHair();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const sp = hairPart(new THREE.ConeGeometry(0.075, 0.24, 6), Math.cos(a) * 0.18, 0.31 + (i % 2) * 0.03, Math.sin(a) * 0.17 - 0.03);
        sp.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      }
      break;
    case 'cap':
      capHair();
      hairPart(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 18), 0, 0.14, 0.05, 1, 1, 1.08);
      break;
    case 'curly':
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        hairPart(new THREE.SphereGeometry(0.1, 8, 6), Math.cos(a) * 0.25, 0.14 + Math.sin(i * 2) * 0.04, Math.sin(a) * 0.22 - 0.06);
      }
      hairPart(new THREE.SphereGeometry(0.22, 10, 8), 0, 0.24, -0.04, 1.1, 0.7, 1);
      break;
    case 'bald':
      break;
    case 'braid':
      capHair();
      hairPart(new THREE.CapsuleGeometry(0.07, 0.4, 4, 8), 0.24, -0.2, -0.1);
      hairPart(new THREE.SphereGeometry(0.08, 8, 6), 0.24, -0.46, -0.1);
      break;
    case 'wisp':
      capHair();
      hairPart(new THREE.SphereGeometry(0.09, 8, 6), -0.14, 0.2, 0.2, 1.2, 0.6, 0.8);
      hairPart(new THREE.ConeGeometry(0.04, 0.22, 5), -0.05, 0.38, 0.05);
      hairPart(new THREE.ConeGeometry(0.035, 0.2, 5), 0.08, 0.37, 0.02).rotation.z = -0.4;
      break;
  }

  // accessory
  switch (ap.accessory) {
    case 'glasses': {
      for (const x of [-0.11, 0.11]) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.011, 6, 14), new THREE.MeshBasicMaterial({ color: '#3a2c3a' }));
        r.position.set(x, 0, 0.3);
        r.rotation.y = x * 0.8;
        head.add(r);
      }
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: '#3a2c3a' }));
      br.position.set(0, 0.01, 0.305);
      head.add(br);
      break;
    }
    case 'goggles': {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 20), toon('#7a4e3d'));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.13;
      head.add(band);
      for (const x of [-0.1, 0.1]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12), toon('#d6b25a'));
        l.rotation.x = Math.PI / 2;
        l.position.set(x, 0.17, 0.28);
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), new THREE.MeshBasicMaterial({ color: '#9fdcf0' }));
        glass.position.set(x, 0.17, 0.307);
        head.add(l, glass);
      }
      break;
    }
    case 'hat': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 18), toon('#8a6a3e'));
      brim.position.y = 0.21;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.2, 14), toon('#9a7646'));
      top.position.y = 0.32;
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.05, 14), toon(accent));
      ribbon.position.y = 0.26;
      head.add(brim, top, ribbon);
      for (const m of [brim, top]) m.castShadow = true;
      break;
    }
    case 'scarf': {
      const sc = new THREE.Mesh(new THREE.TorusGeometry(0.19 * wdt, 0.07, 8, 16), toon(accent));
      sc.rotation.x = Math.PI / 2;
      sc.position.y = 0.72;
      sc.castShadow = true;
      body.add(sc);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.04), toon(accent));
      tail.position.set(0.1, 0.58, 0.2);
      tail.rotation.z = 0.15;
      body.add(tail);
      break;
    }
    case 'apron': {
      const ap2 = new THREE.Mesh(new THREE.BoxGeometry(0.3 * wdt, 0.3, 0.03), toon('#f6e7c8'));
      ap2.position.set(0, 0.5, 0.185);
      body.add(ap2);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.035), toon('#e5d3ae'));
      pocket.position.set(0, 0.44, 0.2);
      body.add(pocket);
      break;
    }
    case 'shawl': {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.255 * wdt, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), toon(accent));
      sh.position.y = 0.6;
      sh.scale.set(1.05, 0.7, 1);
      sh.castShadow = true;
      body.add(sh);
      break;
    }
    case 'bag': {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.1), toon('#a0764a'));
      bag.position.set(0.18 * wdt, 0.42, -0.2);
      bag.castShadow = true;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.03), toon('#7b5738'));
      strap.position.set(0, 0.55, 0.18);
      strap.rotation.z = 0.55;
      body.add(bag, strap);
      break;
    }
    case 'beard': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), hairMat);
      b.position.set(0, -0.06, 0.12);
      b.scale.set(1.15, 1.1, 0.9);
      head.add(b);
      break;
    }
    case 'bow': {
      for (const x of [-0.07, 0.07]) {
        const w = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), toon(accent));
        w.position.set(0.22 + x * 0.3, 0.26, 0);
        w.rotation.z = x > 0 ? -Math.PI / 2 : Math.PI / 2;
        head.add(w);
      }
      break;
    }
    case 'cane': {
      const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), toon('#6e4f32'));
      cane.position.set(0.02, -0.18, 0.06);
      const crook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 5, 10, Math.PI), toon('#6e4f32'));
      crook.position.set(0.0, 0.14, 0.06);
      armR.add(cane, crook);
      break;
    }
  }

  // held item (carrying)
  const held = new THREE.Group();
  held.position.set(0.02, -0.28, 0.1);
  held.visible = false;
  armR.add(held);

  // tool for working
  const tool = new THREE.Group();
  const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 5), toon('#7b5738'));
  hammerHandle.position.y = -0.04;
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.07), toon('#8d99a6'));
  hammerHead.position.y = 0.1;
  tool.add(hammerHandle, hammerHead);
  tool.position.set(0, -0.26, 0.04);
  tool.visible = false;
  armR.add(tool);

  // overhead UI
  const tag = nameTag(name, accent);
  tag.position.set(0, 1.62 * s + 0.12, 0);
  root.add(tag);
  const emote = emoteSprite('🙂');
  emote.position.set(0.0, 1.62 * s + 0.62, 0);
  emote.visible = false;
  root.add(emote);
  let bubble: THREE.Sprite | null = null;
  let bubbleText = '';
  const zs = [zSprite(), zSprite(), zSprite()];
  for (const z of zs) {
    z.visible = false;
    root.add(z);
  }

  // umbrella: a little canopy on a stick that pops up when the weather turns and they are caught outside
  const umbrella = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.16, 10), toon(accent));
  canopy.position.y = 0.52;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.55, 5), toon('#5b4636'));
  handle.position.y = 0.26;
  umbrella.add(canopy, handle);
  umbrella.position.set(0.3, 1.18 * s, 0.0);
  umbrella.visible = false;
  umbrella.scale.setScalar(0.001);
  root.add(umbrella);
  let umbrellaBlend = 0;

  // hitbox for picking
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.7 * s, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.85 * s;
  hit.userData.charId = id;
  root.add(hit);

  // ------------------------------------------------------------- dynamic state
  const view: CharacterView = {
    id,
    name,
    root,
    hit,
    pos: root.position,
    status: 'idle',
    speechTimer: 0,
    bubbleLift: 0,
    getBubble: () => bubble,
    inside: false,
    umbrella: false,
    update() {},
    setLive() {},
    setFacing() {},
    setHidden() {},
    setNameTagVisible() {},
    dispose() {},
  };

  const queue: THREE.Vector3[] = [];
  let facing = Math.PI;
  let targetFacing = Math.PI;
  let walkPhase = Math.random() * 6;
  let moving = false;
  let speedNow = 0;
  let tickSec = 2;
  let sleepBlend = 0;
  let mood = 0;
  let lastEmoji = '';
  let emoteTimer = 0;
  let bubbleFade = 0;
  let bubbleAge = 0;
  let bubbleLife = 5;
  let curStatus: Status = 'idle';
  let carryName: string | null = null;
  let hidden = false;
  let tagOn = true;
  let sleepPos: { y: number } = { y: 0 };
  void sleepPos;

  const w2 = (p: Vec2) => new THREE.Vector3(p.x + 0.5, 0, p.y + 0.5);

  view.setFacing = (x, z) => {
    const dx = x - root.position.x;
    const dz = z - root.position.z;
    if (dx * dx + dz * dz > 0.001) targetFacing = Math.atan2(dx, dz);
  };
  view.setHidden = (h) => {
    hidden = h;
    root.visible = !h;
  };
  view.setNameTagVisible = (v) => {
    tagOn = v;
    tag.visible = v;
  };

  view.setLive = (c, tickSeconds, bubbleSeconds) => {
    tickSec = Math.max(0.15, tickSeconds);
    curStatus = c.status;
    view.status = c.status;
    mood = c.mood.valence;
    // path
    const end = w2({ x: c.x, y: c.y });
    const last = queue.length ? queue[queue.length - 1] : root.position;
    if (last.distanceTo(end) > 14 || (c.route.length === 0 && root.position.distanceTo(end) > 3.5 && queue.length === 0)) {
      root.position.copy(end);
      queue.length = 0;
    } else {
      if (c.route.length) for (const r of c.route) queue.push(w2(r));
      else if (last.distanceTo(end) > 0.05) queue.push(end);
    }
    if (c.carrying !== undefined && c.carrying !== carryName) {
      carryName = c.carrying ?? null;
      held.clear();
      held.visible = !!carryName;
      if (carryName) {
        const n = carryName.toLowerCase();
        const m = new THREE.Mesh(
          /book/.test(n) ? new THREE.BoxGeometry(0.16, 0.05, 0.12) : /flower/.test(n) ? new THREE.SphereGeometry(0.06, 8, 6) : new THREE.BoxGeometry(0.1, 0.1, 0.1),
          toon(/book/.test(n) ? '#4f81bd' : /flower/.test(n) ? '#f28cb1' : /cake|bread|pie/.test(n) ? '#e6b37a' : '#c9a06b'),
        );
        held.add(m);
      }
    }
    // speech
    if (c.speech && c.speech.text !== bubbleText) {
      if (bubble) {
        root.remove(bubble);
        (bubble.material as THREE.SpriteMaterial).map?.dispose();
        bubble.material.dispose();
      }
      bubbleText = c.speech.text;
      bubble = bubbleSprite(c.speech.text, !!c.speech.thought);
      bubble.position.set(0, 1.62 * s + 0.2, 0);
      bubble.renderOrder = 12;
      root.add(bubble);
      bubbleAge = 0;
      bubbleLife = Math.max(3.2, Math.min(bubbleSeconds, 9));
      bubbleFade = 0;
    } else if (!c.speech && bubble && bubbleAge > bubbleLife) {
      /* will fade on its own */
    }
    // mood emote
    if (c.mood.emoji && c.mood.emoji !== lastEmoji) {
      lastEmoji = c.mood.emoji;
      if (Math.abs(c.mood.valence) > 0.35) {
        (emote.material as THREE.SpriteMaterial).map?.dispose();
        const e2 = emoteSprite(c.mood.emoji);
        (emote.material as THREE.SpriteMaterial).map = (e2.material as THREE.SpriteMaterial).map;
        emote.material.needsUpdate = true;
        emoteTimer = 3.2;
      }
    }
  };

  const tmpV = new THREE.Vector3();
  view.update = (dt, time) => {
    if (hidden) return;
    const want = view.umbrella && curStatus !== 'sleeping' ? 1 : 0;
    umbrellaBlend += (want - umbrellaBlend) * Math.min(1, dt * 5);
    umbrella.visible = umbrellaBlend > 0.02;
    if (umbrella.visible) {
      umbrella.scale.setScalar(Math.max(0.001, umbrellaBlend));
      umbrella.rotation.z = -0.32 + Math.sin(time * 2 + id.length) * 0.03;
    }
    // ----- movement along queue
    moving = false;
    if (queue.length) {
      let remain = 0;
      let prev = root.position;
      for (const q of queue) {
        remain += prev.distanceTo(q);
        prev = q;
      }
      const target = clampSpeed(remain / Math.max(0.2, tickSec * 0.92));
      speedNow += (target - speedNow) * Math.min(1, dt * 8);
      let step = speedNow * dt;
      while (step > 0 && queue.length) {
        const q = queue[0];
        tmpV.subVectors(q, root.position);
        tmpV.y = 0;
        const d = tmpV.length();
        if (d <= step) {
          root.position.x = q.x;
          root.position.z = q.z;
          queue.shift();
          step -= d;
        } else {
          tmpV.multiplyScalar(step / d);
          root.position.add(tmpV);
          targetFacing = Math.atan2(tmpV.x, tmpV.z);
          step = 0;
        }
      }
      moving = true;
    } else speedNow *= 0.8;

    // facing
    let df = targetFacing - facing;
    df = Math.atan2(Math.sin(df), Math.cos(df));
    facing += df * Math.min(1, dt * 10);
    root.rotation.y = facing;

    // ----- animation
    const sleeping = curStatus === 'sleeping' && !moving;
    sleepBlend += ((sleeping ? 1 : 0) - sleepBlend) * Math.min(1, dt * 4);
    const talking = curStatus === 'talking' && !moving;
    const working = curStatus === 'working' && !moving;
    const eating = curStatus === 'eating' && !moving;
    const using = curStatus === 'using' && !moving;
    const thinking = curStatus === 'thinking' && !moving;
    const swing = Math.min(1, speedNow / 3);
    if (moving) walkPhase += dt * (6 + speedNow * 1.3);
    const w = Math.sin(walkPhase);
    legL.rotation.x = w * 0.75 * swing;
    legR.rotation.x = -w * 0.75 * swing;
    let aL = -w * 0.7 * swing;
    let aR = w * 0.7 * swing;
    let bob = moving ? Math.abs(Math.sin(walkPhase)) * 0.06 * swing : Math.sin(time * 2 + id.length) * 0.012;
    let tilt = moving ? 0.06 * swing : 0;
    let headNod = 0;
    let headTurn = Math.sin(time * 0.6 + id.length * 2) * 0.12 * (moving ? 0 : 1);
    tool.visible = false;
    if (talking) {
      bob = Math.abs(Math.sin(time * 9 + id.length)) * 0.05;
      aR = -0.5 + Math.sin(time * 7) * 0.5;
      aL = -0.2 + Math.sin(time * 6 + 1) * 0.15;
      headNod = Math.sin(time * 8) * 0.08;
      mouth.scale.set(1, 0.4 + Math.abs(Math.sin(time * 14)) * 1.4, 1);
    } else mouth.scale.set(1, 1, 1);
    if (working) {
      tool.visible = true;
      const k = (Math.sin(time * 6 + id.length) + 1) / 2;
      aR = -1.9 + k * 1.3;
      aL = -0.6 + Math.sin(time * 3) * 0.1;
      bob = k > 0.9 ? 0.04 : 0;
      tilt = 0.15 * k;
    }
    if (eating) {
      const k = (Math.sin(time * 3.2) + 1) / 2;
      aR = -2.2 * k - 0.2;
      headNod = 0.06 * k;
    }
    if (using) {
      aR = -0.9 + Math.sin(time * 4) * 0.4;
      aL = -0.8 + Math.cos(time * 4) * 0.4;
      tilt = 0.12;
    }
    if (thinking) {
      aR = -2.4;
      headTurn = 0.3;
      headNod = 0.05 + Math.sin(time * 1.5) * 0.04;
    }
    armL.rotation.x = aL;
    armR.rotation.x = aR;
    armL.rotation.z = 0.08 + (talking ? Math.sin(time * 6) * 0.1 : 0);
    armR.rotation.z = -0.08;
    head.rotation.x = headNod;
    head.rotation.y = headTurn;
    // expressions
    const happy = mood;
    mouth.rotation.z = happy > -0.15 ? Math.PI : 0;
    mouth.position.y = happy > -0.15 ? -0.085 : -0.115;
    mouth.scale.x = talking ? 1 : 0.7 + Math.abs(happy) * 0.9;
    browL.rotation.z = -happy * 0.25 + (happy < -0.3 ? 0.35 : 0);
    browR.rotation.z = happy * 0.25 - (happy < -0.3 ? 0.35 : 0);
    // blink
    const blink = (time * 0.7 + id.length * 1.3) % 4 > 3.88 || sleepBlend > 0.5 ? 0.08 : 1;
    eyeL.scale.y = blink;
    eyeR.scale.y = blink;

    // sleeping: lie flat
    rig.rotation.x = -sleepBlend * (Math.PI / 2) + tilt * (1 - sleepBlend);
    rig.position.y = bob * (1 - sleepBlend) + sleepBlend * 0.36;
    rig.position.z = sleepBlend * 0.1;
    body.rotation.y = 0;
    blob.visible = sleepBlend < 0.5;
    blob.scale.setScalar(1 - bob * 2);
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      z.visible = sleeping;
      if (sleeping) {
        const t = (time * 0.5 + i / zs.length) % 1;
        z.position.set(0.2 + t * 0.35, 0.8 + t * 0.9, 0.1);
        (z.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI);
        z.scale.setScalar(0.22 + t * 0.2);
      }
    }
    // bubble
    if (bubble) {
      bubbleAge += dt;
      const fadeIn = Math.min(1, bubbleAge / 0.18);
      const fadeOut = bubbleAge > bubbleLife ? Math.max(0, 1 - (bubbleAge - bubbleLife) / 0.8) : 1;
      bubbleFade = fadeIn * fadeOut;
      (bubble.material as THREE.SpriteMaterial).opacity = bubbleFade;
      bubble.scale.y = bubble.scale.y; // size fixed
      bubble.position.y = 1.62 * s + 0.2 + (1 - fadeIn) * -0.08 + view.bubbleLift;
      if (bubbleFade <= 0 && bubbleAge > bubbleLife) {
        root.remove(bubble);
        (bubble.material as THREE.SpriteMaterial).map?.dispose();
        bubble.material.dispose();
        bubble = null;
        bubbleText = '';
      }
    }
    view.speechTimer = bubble ? bubbleAge : 99;
    tag.position.y = (bubble ? 1.62 * s + 0.08 : 1.62 * s + 0.12) + 0;
    tag.visible = tagOn && !bubble && !sleeping;
    if (emoteTimer > 0) {
      emoteTimer -= dt;
      emote.visible = !bubble && !sleeping;
      (emote.material as THREE.SpriteMaterial).opacity = Math.min(1, emoteTimer / 0.6);
      emote.position.y = 1.62 * s + 0.55 + Math.sin(time * 3) * 0.04;
    } else emote.visible = false;
    void thinking;
  };

  function clampSpeed(v: number) {
    return Math.max(0, Math.min(16, v));
  }

  view.dispose = () => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  };
  return view;
}
