import * as THREE from 'three';
import type { CalendarEntry, MapData } from '@town/shared';

export interface LifeInput {
  night: number;
  rain: number;
  /** ids of calendar events happening right now */
  events: Set<string>;
}

export interface Life {
  group: THREE.Group;
  update(dt: number, time: number, input: LifeInput): void;
}

const mat = (c: string, o: Partial<THREE.MeshBasicMaterialParameters> = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });

function noteTexture(ch: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '700 46px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff6d0';
  g.shadowColor = 'rgba(80,40,0,.8)';
  g.shadowBlur = 5;
  g.fillText(ch, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Small ambient life: pond ripples, ducks, butterflies, festival lanterns, open-mic notes. */
export function buildLife(map: MapData, water: { cx: number; cz: number; hw: number; hh: number } | null): Life {
  const group = new THREE.Group();
  group.name = 'life';
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  // ---- pond: ripples + ducks
  const ripples: Array<{ m: THREE.Mesh; t: number; dur: number }> = [];
  const ducks: Array<{ g: THREE.Group; r: number; sp: number; ph: number }> = [];
  if (water) {
    const geo = new THREE.RingGeometry(0.85, 1, 28);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, mat('#ffffff', { transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = -0.07;
      m.visible = false;
      group.add(m);
      ripples.push({ m, t: -rnd(0, 4), dur: rnd(2.2, 3.4) });
    }
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mat(i === 1 ? '#8a6a4a' : '#f6f3e8'));
      body.scale.set(1.3, 0.85, 1);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), mat(i === 1 ? '#2f6b4f' : '#f6f3e8'));
      head.position.set(0.17, 0.14, 0);
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.05), mat('#f2a33a'));
      beak.position.set(0.26, 0.12, 0);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 5), mat(i === 1 ? '#8a6a4a' : '#f6f3e8'));
      tail.rotation.z = Math.PI / 2 + 0.3;
      tail.position.set(-0.22, 0.1, 0);
      g.add(body, head, beak, tail);
      g.position.y = -0.02;
      group.add(g);
      ducks.push({ g, r: 0.35 + i * 0.12, sp: 0.18 + i * 0.05, ph: i * 2.1 });
    }
  }

  // ---- butterflies (park, daytime)
  const park = map.locations.find((l) => l.id === 'park');
  const flies: Array<{ g: THREE.Group; a: THREE.Mesh; b: THREE.Mesh; cx: number; cz: number; ph: number; r: number }> = [];
  if (park) {
    const wing = new THREE.PlaneGeometry(0.12, 0.1);
    wing.translate(0.06, 0, 0);
    const cols = ['#f6c85f', '#f28cb1', '#8fd1f2', '#ffffff', '#c3a6ff', '#f2a65a', '#9bd68a'];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const m = mat(cols[i], { side: THREE.DoubleSide });
      const a = new THREE.Mesh(wing, m);
      const b = new THREE.Mesh(wing, m);
      b.scale.x = -1;
      g.add(a, b);
      group.add(g);
      flies.push({ g, a, b, cx: park.bounds.x + rnd(1.5, park.bounds.w - 1.5), cz: park.bounds.y + rnd(1.5, park.bounds.h - 1.5), ph: rnd(0, 6), r: rnd(0.8, 2.2) });
    }
  }

  // ---- festival lanterns over the square
  const sq = map.locations.find((l) => l.id === 'square');
  const lanterns: Array<{ g: THREE.Group; ph: number; r: number; sp: number; h: number }> = [];
  const lanternCols = ['#ff8f6b', '#ffd36b', '#ff9bd0', '#9be3ff', '#c4ff9b'];
  if (sq) {
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 8), mat(lanternCols[i % 5], { transparent: true, opacity: 0.95 }));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.04, 8), mat('#6b4a2a'));
      cap.position.y = 0.17;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), mat(lanternCols[i % 5], { transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(body, cap, halo);
      g.visible = false;
      group.add(g);
      lanterns.push({ g, ph: rnd(0, 6.28), r: rnd(1.5, 5.2), sp: rnd(0.05, 0.12) * (i % 2 ? 1 : -1), h: rnd(2.2, 4.2) });
    }
  }
  let lanternOn = 0;

  // ---- open-mic notes floating up from the cafe door
  const cafe = map.locations.find((l) => l.id === 'cafe');
  const notes: Array<{ s: THREE.Sprite; t: number }> = [];
  if (cafe) {
    const texs = ['♪', '♫', '♬'].map(noteTexture);
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, depthWrite: false, fog: false, opacity: 0 }));
      s.scale.setScalar(0.55);
      s.visible = false;
      group.add(s);
      notes.push({ s, t: i / 8 });
    }
  }
  let noteOn = 0;

  return {
    group,
    update(dt, time, input) {
      const day = 1 - input.night;
      // ripples
      if (water) {
        for (const r of ripples) {
          r.t += dt;
          if (r.t < 0) continue;
          if (r.t > r.dur) {
            r.t = 0;
            r.dur = rnd(2.2, 3.4);
            r.m.position.x = water.cx + rnd(-0.7, 0.7) * water.hw;
            r.m.position.z = water.cz + rnd(-0.7, 0.7) * water.hh;
          }
          const k = r.t / r.dur;
          r.m.visible = true;
          r.m.scale.setScalar(0.1 + k * (input.rain > 0.3 ? 0.55 : 0.9));
          (r.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (input.rain > 0.3 ? 0.55 : 0.35);
        }
        for (const d of ducks) {
          const a = time * d.sp + d.ph;
          const x = water.cx + Math.cos(a) * water.hw * d.r;
          const z = water.cz + Math.sin(a * 1.1) * water.hh * d.r;
          d.g.position.set(x, -0.02 + Math.sin(time * 1.6 + d.ph) * 0.012, z);
          d.g.rotation.y = -(Math.atan2(Math.cos(a * 1.1) * 1.1 * water.hh * d.r, -Math.sin(a) * water.hw * d.r)) + Math.PI / 2 * 0 ;
          d.g.visible = input.night < 0.8;
        }
      }
      // butterflies
      const flyOn = day > 0.45 && input.rain < 0.2;
      for (const f of flies) {
        f.g.visible = flyOn;
        if (!flyOn) continue;
        const a = time * 0.6 + f.ph;
        f.g.position.set(f.cx + Math.cos(a) * f.r + Math.sin(time * 1.3 + f.ph) * 0.3, 0.7 + Math.sin(time * 1.1 + f.ph * 2) * 0.35, f.cz + Math.sin(a * 0.8) * f.r);
        f.g.rotation.y = -a;
        const flap = Math.sin(time * 14 + f.ph * 5) * 0.9;
        f.a.rotation.z = flap;
        f.b.rotation.z = -flap;
      }
      // lanterns
      lanternOn += (((input.events.has('festival') || input.events.has('lantern_night')) ? 1 : 0) - lanternOn) * Math.min(1, dt * 0.8);
      if (sq) {
        const cx = sq.bounds.x + sq.bounds.w / 2;
        const cz = sq.bounds.y + sq.bounds.h / 2;
        for (const l of lanterns) {
          l.g.visible = lanternOn > 0.03;
          if (!l.g.visible) continue;
          const a = time * l.sp + l.ph;
          l.g.position.set(cx + Math.cos(a) * l.r * 1.25, l.h + Math.sin(time * 0.9 + l.ph) * 0.18 + (1 - lanternOn) * 3, cz + Math.sin(a) * l.r * 0.9);
          l.g.scale.setScalar(lanternOn);
          l.g.rotation.z = Math.sin(time * 0.7 + l.ph) * 0.08;
        }
      }
      // notes
      noteOn += ((input.events.has('open_mic') ? 1 : 0) - noteOn) * Math.min(1, dt * 1.2);
      if (cafe) {
        const door = cafe.door ?? cafe.entrance;
        for (const n of notes) {
          n.s.visible = noteOn > 0.05;
          if (!n.s.visible) continue;
          n.t = (n.t + dt * 0.22) % 1;
          n.s.position.set(door.x + 0.5 + Math.sin(n.t * 6 + n.s.id) * 0.5, 1.2 + n.t * 2.6, door.y + 0.2 - n.t * 0.5);
          (n.s.material as THREE.SpriteMaterial).opacity = Math.sin(n.t * Math.PI) * 0.9 * noteOn;
        }
      }
    },
  };
}
