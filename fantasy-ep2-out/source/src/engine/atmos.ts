// Painted skies, air and light for each mood. The key light travels with the camera so faces stay lit,
// unless a shot fixes its own direction (for long shadows).
import * as THREE from "three";
import { canvasTex, rng, clamp } from "./kit";
import { RIM } from "./look";

export type EnvName = "day" | "golden" | "night" | "fair" | "dark" | "blood" | "reveal" | "memory" | "black" | "morning" | "storm" | "hearth";

type Cloud = { n: number; colors: [string, string]; alpha: number; y: [number, number]; size: [number, number] };
type Env = {
  top: string; mid: string; horizon: string; fog: string; near: number; far: number;
  hemiSky: string; hemiGround: string; hemi: number;
  sun: string; sunI: number; dir: [number, number, number];
  back: string; backI: number; rim: string; rimI: number; bloom: number; exposure: number;
  clouds?: Cloud[]; stars?: number; moon?: { az: number; el: number; size: number; color: string };
  sunDisk?: { az: number; el: number; size: number; color: string; halo: string };
};

export const ENVS: Record<EnvName, Env> = {
  day: {
    top: "#2f6fd0", mid: "#6fb0f0", horizon: "#d9ecff", fog: "#cfe2f7", near: 70, far: 330,
    hemiSky: "#e4eeff", hemiGround: "#8e7458", hemi: 1.25, sun: "#ffe9c4", sunI: 2.55, dir: [-9, 8.5, 6],
    back: "#bcd8ff", backI: 0.9, rim: "#ffffff", rimI: 0.35, bloom: 0.45, exposure: 1.0,
    clouds: [{ n: 42, colors: ["#ffffff", "#b9cdea"], alpha: 0.95, y: [250, 470], size: [70, 200] }, { n: 40, colors: ["#ffffff", "#c6d8f0"], alpha: 0.7, y: [430, 505], size: [40, 110] }],
  },
  golden: {
    top: "#3c4f9c", mid: "#c77f8e", horizon: "#ffc47e", fog: "#f2b489", near: 60, far: 300,
    hemiSky: "#ffe3c8", hemiGround: "#6a4a3c", hemi: 1.2, sun: "#ffae62", sunI: 2.8, dir: [-10, 6, 6],
    back: "#ff8e55", backI: 1.6, rim: "#ffc48a", rimI: 0.7, bloom: 0.62, exposure: 1.0,
    sunDisk: { az: -0.35, el: 0.08, size: 26, color: "#fff2d0", halo: "#ffb060" },
    clouds: [{ n: 46, colors: ["#ffd2a8", "#a0587c"], alpha: 0.85, y: [240, 480], size: [70, 190] }, { n: 34, colors: ["#ffe0b0", "#d9826e"], alpha: 0.75, y: [440, 505], size: [50, 150] }],
  },
  night: {
    top: "#050817", mid: "#121b45", horizon: "#2b3b72", fog: "#1d2852", near: 50, far: 260,
    hemiSky: "#7f97ea", hemiGround: "#1a1428", hemi: 1.05, sun: "#a9c2ff", sunI: 1.55, dir: [-7, 10, 6],
    back: "#6f8cff", backI: 1.6, rim: "#8fb0ff", rimI: 0.75, bloom: 0.8, exposure: 1.05,
    stars: 1, moon: { az: 0.2, el: 0.2, size: 24, color: "#f2f6ff" },
    clouds: [{ n: 24, colors: ["#3b4a86", "#0f1536"], alpha: 0.55, y: [300, 500], size: [80, 220] }],
  },
  fair: {
    top: "#0b0a24", mid: "#24143a", horizon: "#5a2a48", fog: "#2b1730", near: 46, far: 220,
    hemiSky: "#b58ac8", hemiGround: "#3a1f22", hemi: 1.15, sun: "#ffbc82", sunI: 1.5, dir: [6, 9, 9],
    back: "#7a6cff", backI: 1.2, rim: "#ffb27a", rimI: 0.55, bloom: 0.95, exposure: 1.02,
    stars: 0.5, moon: { az: -0.3, el: 0.24, size: 16, color: "#ffe9c2" },
    clouds: [{ n: 26, colors: ["#5a2f58", "#160c24"], alpha: 0.6, y: [330, 500], size: [80, 200] }],
  },
  dark: {
    top: "#010204", mid: "#040b0d", horizon: "#0b1d1b", fog: "#06100f", near: 22, far: 130,
    hemiSky: "#3f7d70", hemiGround: "#050507", hemi: 0.62, sun: "#6fb8a2", sunI: 0.55, dir: [-7, 10, 5],
    back: "#43ffc0", backI: 0.8, rim: "#5cffc6", rimI: 0.55, bloom: 1.1, exposure: 1.08,
    stars: 0.6,
  },
  blood: {
    top: "#12030a", mid: "#4a0a14", horizon: "#b42a22", fog: "#57131a", near: 40, far: 230,
    hemiSky: "#e88a7e", hemiGround: "#1d0a10", hemi: 0.95, sun: "#ffa078", sunI: 2.0, dir: [-8, 9, 7],
    back: "#ff3a2a", backI: 2.2, rim: "#ff6a50", rimI: 0.95, bloom: 0.85, exposure: 1.02,
    clouds: [{ n: 60, colors: ["#9a1e1c", "#16030a"], alpha: 0.85, y: [180, 505], size: [70, 230] }, { n: 26, colors: ["#e0553a", "#5a0c10"], alpha: 0.55, y: [430, 508], size: [50, 140] }],
  },
  reveal: {
    top: "#000103", mid: "#03100d", horizon: "#0a2a22", fog: "#04100d", near: 14, far: 90,
    hemiSky: "#2e6b5c", hemiGround: "#020303", hemi: 0.45, sun: "#3f8f7a", sunI: 0.45, dir: [-7, 9, 5],
    back: "#3dffb8", backI: 1.3, rim: "#55ffc4", rimI: 0.75, bloom: 1.15, exposure: 1.1,
  },
  memory: {
    top: "#8a6a4a", mid: "#d8b48a", horizon: "#f6e0bc", fog: "#e8cfa8", near: 30, far: 160,
    hemiSky: "#fff0d8", hemiGround: "#7a5a40", hemi: 1.45, sun: "#ffd9a0", sunI: 2.0, dir: [-6, 8, 9],
    back: "#ffe0b0", backI: 1.2, rim: "#fff0d0", rimI: 0.6, bloom: 0.8, exposure: 1.0,
    clouds: [{ n: 30, colors: ["#fff2da", "#c9a47c"], alpha: 0.8, y: [280, 500], size: [70, 180] }],
  },
  morning: {
    top: "#7ba6e0", mid: "#b9d3f2", horizon: "#ffe4c4", fog: "#e6d6c6", near: 60, far: 300,
    hemiSky: "#fff0dc", hemiGround: "#5e4234", hemi: 0.92, sun: "#ffd4a4", sunI: 1.65, dir: [-7, 7, 8],
    back: "#ffcf9c", backI: 0.8, rim: "#ffe4c4", rimI: 0.45, bloom: 0.55, exposure: 1.0,
    sunDisk: { az: -0.1, el: 0.1, size: 22, color: "#fff6e0", halo: "#ffd29a" },
    clouds: [{ n: 30, colors: ["#fff6ea", "#d8b8b0"], alpha: 0.85, y: [260, 490], size: [60, 170] }],
  },
  storm: {
    top: "#04050c", mid: "#10152a", horizon: "#2a3050", fog: "#0e1122", near: 30, far: 200,
    hemiSky: "#5a6aa0", hemiGround: "#140b12", hemi: 0.72, sun: "#90a0d0", sunI: 0.55, dir: [-7, 9, 7],
    back: "#6f7cff", backI: 0.9, rim: "#a0b4ff", rimI: 0.65, bloom: 0.95, exposure: 1.05,
    clouds: [{ n: 60, colors: ["#3a4268", "#06070f"], alpha: 0.85, y: [180, 505], size: [80, 240] }],
  },
  hearth: {
    top: "#05071a", mid: "#141a40", horizon: "#2b3566", fog: "#1a1426", near: 40, far: 220,
    hemiSky: "#b08a80", hemiGround: "#1a0e10", hemi: 0.78, sun: "#ffa060", sunI: 0.9, dir: [-7, 7, 8],
    back: "#6a80e0", backI: 0.8, rim: "#ffb070", rimI: 0.45, bloom: 0.85, exposure: 1.04,
    stars: 0.8, moon: { az: 0.12, el: 0.16, size: 18, color: "#f2f6ff" },
  },
  black: {
    top: "#000000", mid: "#000000", horizon: "#000000", fog: "#000000", near: 1, far: 2,
    hemiSky: "#000000", hemiGround: "#000000", hemi: 0, sun: "#000000", sunI: 0, dir: [0, 10, 0],
    back: "#000000", backI: 0, rim: "#000000", rimI: 0, bloom: 0, exposure: 1,
  },
};

/** An extra lamp a shot places: a lantern, a fire, glowing eyes. */
export type Lamp = { p: [number, number, number]; color: string; i: number; reach?: number };

const W = 4096, H = 2048;

function paintSky(e: Env, seed: number) {
  return canvasTex(W, H, (g) => {
    const k = W / 2048;
    const gr = g.createLinearGradient(0, 0, 0, H / 2);
    gr.addColorStop(0, e.top);
    gr.addColorStop(0.62, e.mid);
    gr.addColorStop(1, e.horizon);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H / 2);
    g.fillStyle = e.horizon;
    g.fillRect(0, H / 2, W, H / 2);
    const r = rng(seed);
    const blob = (x: number, y: number, rx: number, ry: number, c: string, a: number) => {
      for (const dx of [-W, 0, W]) {
        if (x + dx + rx < 0 || x + dx - rx > W) continue;
        const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        const n = parseInt(c.slice(1), 16);
        const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
        rg.addColorStop(0, `rgba(${rgb},${a})`);
        rg.addColorStop(0.62, `rgba(${rgb},${a * 0.75})`);
        rg.addColorStop(1, `rgba(${rgb},0)`);
        g.save();
        g.translate(x + dx, y);
        g.scale(rx, ry);
        g.fillStyle = rg;
        g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    };
    for (const c of e.clouds ?? []) {
      for (let i = 0; i < c.n; i++) {
        const cx = r() * W, cy = (c.y[0] + r() * (c.y[1] - c.y[0])) * k;
        const s = (c.size[0] + r() * (c.size[1] - c.size[0])) * k;
        const puffs = 9 + Math.floor(r() * 9);
        // shadow side first, lit tops after
        for (let j = 0; j < puffs; j++) {
          const px = cx + (r() - 0.5) * s * 1.7, py = cy + (r() - 0.5) * s * 0.28 + s * 0.06;
          blob(px, py + s * 0.08, s * (0.28 + r() * 0.3), s * (0.14 + r() * 0.14), c.colors[1], c.alpha * 0.8);
        }
        for (let j = 0; j < puffs; j++) {
          const px = cx + (r() - 0.5) * s * 1.4, py = cy + (r() - 0.62) * s * 0.3;
          blob(px, py, s * (0.2 + r() * 0.24), s * (0.1 + r() * 0.13), c.colors[0], c.alpha * (0.45 + r() * 0.4));
        }
      }
    }
    if (e.sunDisk) {
      const x = ((e.sunDisk.az / (Math.PI * 2)) % 1 + 1) % 1 * W, y = H / 2 - (e.sunDisk.el / Math.PI) * H;
      const s = e.sunDisk.size * k;
      blob(x, y, s * 7, s * 7, e.sunDisk.halo, 0.55);
      blob(x, y, s * 2.4, s * 2.4, e.sunDisk.halo, 0.8);
      g.fillStyle = e.sunDisk.color;
      g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
    }
    // haze along the horizon
    const hz = g.createLinearGradient(0, H / 2 - 90 * k, 0, H / 2 + 8);
    hz.addColorStop(0, "rgba(0,0,0,0)");
    hz.addColorStop(1, e.horizon);
    g.globalAlpha = 0.65;
    g.fillStyle = hz;
    g.fillRect(0, H / 2 - 90 * k, W, 90 * k + 8);
    g.globalAlpha = 1;
  });
}

function moonTex(color: string) {
  return canvasTex(512, 512, (g) => {
    const halo = g.createRadialGradient(256, 256, 60, 256, 256, 256);
    halo.addColorStop(0, "rgba(210,225,255,0.5)");
    halo.addColorStop(1, "rgba(210,225,255,0)");
    g.fillStyle = halo; g.fillRect(0, 0, 512, 512);
    g.fillStyle = color; g.beginPath(); g.arc(256, 256, 96, 0, Math.PI * 2); g.fill();
    const r = rng(12);
    g.save(); g.beginPath(); g.arc(256, 256, 96, 0, Math.PI * 2); g.clip();
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(150,160,190,${0.18 + r() * 0.2})`;
      g.beginPath(); g.arc(256 + (r() - 0.5) * 170, 256 + (r() - 0.5) * 170, 8 + r() * 22, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  });
}

export class Atmosphere {
  root = new THREE.Group();
  private sky: THREE.Mesh;
  private stars: THREE.Points;
  private moon: THREE.Sprite;
  private skyTex = new Map<string, THREE.CanvasTexture>();
  private moonTexs = new Map<string, THREE.CanvasTexture>();
  hemi = new THREE.HemisphereLight();
  sun = new THREE.DirectionalLight();
  back = new THREE.DirectionalLight();
  lamps: THREE.PointLight[] = [];
  /** camera-relative key direction for this frame, set by a shot */
  sunOverride?: [number, number, number];

  constructor() {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
    this.sky.renderOrder = -10;
    const r = rng(7), pts: number[] = [], cols: number[] = [];
    for (let i = 0; i < 1600; i++) {
      const a = r() * Math.PI * 2, y = 0.02 + Math.pow(r(), 1.2) * 0.98, q = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * q * 640, y * 640, Math.sin(a) * q * 640);
      const b = 0.5 + Math.pow(r(), 4) * 2.4;
      cols.push(b, b, b * 1.08);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    const dot = canvasTex(32, 32, (c) => { c.fillStyle = "#fff"; c.beginPath(); c.arc(16, 16, 13, 0, 7); c.fill(); });
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, map: dot, vertexColors: true, transparent: true, fog: false, depthWrite: false }));
    this.stars.renderOrder = -9;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, fog: false, depthWrite: false }));
    this.moon.renderOrder = -8;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.root.add(this.sky, this.stars, this.moon, this.hemi, this.sun, this.sun.target, this.back);
    for (let i = 0; i < 4; i++) {
      const p = new THREE.PointLight("#ffffff", 0, 30, 1.3);
      this.lamps.push(p);
      this.root.add(p);
    }
  }

  env(name: EnvName) { return ENVS[name]; }

  apply(name: EnvName, scene: THREE.Scene, focus: THREE.Vector3, camera: THREE.Vector3, _t = 0, lamps?: Lamp[]) {
    const e = ENVS[name];
    let t = this.skyTex.get(name);
    if (!t) {
      t = paintSky(e, name.length * 977 + name.charCodeAt(0));
      this.skyTex.set(name, t);
    }
    const m = this.sky.material as THREE.MeshBasicMaterial;
    if (m.map !== t) { m.map = t; m.needsUpdate = true; }
    this.sky.position.set(camera.x, 0, camera.z);
    this.stars.visible = (e.stars ?? 0) > 0;
    (this.stars.material as THREE.PointsMaterial).opacity = e.stars ?? 0;
    this.stars.position.set(camera.x, 0, camera.z);
    this.moon.visible = !!e.moon;
    if (e.moon) {
      let mt = this.moonTexs.get(e.moon.color);
      if (!mt) { mt = moonTex(e.moon.color); this.moonTexs.set(e.moon.color, mt); }
      const sm = this.moon.material as THREE.SpriteMaterial;
      if (sm.map !== mt) { sm.map = mt; sm.needsUpdate = true; }
      sm.color.setScalar(1.6);
      const d = 600, el = e.moon.el, az = e.moon.az;
      this.moon.position.set(camera.x + Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, camera.z - Math.cos(az) * Math.cos(el) * d);
      this.moon.scale.setScalar(e.moon.size * 5);
    }
    scene.fog = scene.fog ?? new THREE.Fog("#000000", 1, 100);
    const f = scene.fog as THREE.Fog;
    f.color.set(e.fog); f.near = e.near; f.far = e.far;
    this.hemi.color.set(e.hemiSky); this.hemi.groundColor.set(e.hemiGround); this.hemi.intensity = e.hemi;
    this.sun.color.set(e.sun); this.sun.intensity = e.sunI;
    const toCam = camera.clone().sub(focus).setY(0).normalize();
    const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
    const d = this.sunOverride ?? e.dir;
    this.sun.position.copy(focus).addScaledVector(right, d[0]).addScaledVector(toCam, d[2]);
    this.sun.position.y += d[1];
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();
    // shadow box grows with the framing: tight and crisp for close-ups, wide for establishing shots
    const dist = camera.distanceTo(focus);
    const half = Math.round(clamp(dist * 0.8, 8, 36));
    const sc = this.sun.shadow.camera;
    if (sc.right !== half) {
      sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 110;
      sc.updateProjectionMatrix();
    }
    this.back.color.set(e.back); this.back.intensity = e.backI;
    this.back.position.copy(focus).addScaledVector(right, -6).addScaledVector(toCam, -10);
    this.back.position.y += 5;
    this.back.target = this.sun.target;
    RIM.color.value.set(e.rim);
    RIM.strength.value = e.rimI;
    for (let i = 0; i < 4; i++) {
      const l = lamps?.[i], p = this.lamps[i];
      if (l) { p.position.set(...l.p); p.color.set(l.color); p.intensity = l.i; p.distance = l.reach ?? 30; }
      else p.intensity = 0;
    }
  }
}
