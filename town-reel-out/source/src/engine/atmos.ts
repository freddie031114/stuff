// Sky, light and air for each time of day. The key light travels with the camera so faces stay lit.
import * as THREE from "three";
import { canvasTex, rng } from "./kit";
import { RIM } from "./look";

export type EnvName =
  | "nye" | "jan2" | "dawn" | "cozy" | "living" | "dentist" | "winter" | "spring" | "summer" | "bedroom" | "dusk" | "sepia";

type Env = {
  top: string; bottom: string; fog: [number, number]; hemiSky: string; hemiGround: string; hemi: number;
  sun: string; sunI: number; dir: [number, number, number]; stars: number; back: string; backI: number;
  rim: string; rimI: number; bloom: number; exposure: number;
};

export const ENVS: Record<EnvName, Env> = {
  nye:     { top: "#090d2b", bottom: "#3b3f7c", fog: [60, 240], hemiSky: "#a9b8ff", hemiGround: "#54405e", hemi: 1.6, sun: "#ffd9b4", sunI: 2.15, dir: [6, 11, 12], stars: 1, back: "#7f98ff", backI: 1.5, rim: "#8fb0ff", rimI: 0.55, bloom: 0.8, exposure: 1.02 },
  jan2:    { top: "#69707f", bottom: "#b4bac6", fog: [30, 150], hemiSky: "#e8ecf4", hemiGround: "#72727c", hemi: 1.75, sun: "#dfe4ee", sunI: 1.15, dir: [-6, 12, 9], stars: 0, back: "#ffffff", backI: 0.4, rim: "#ffffff", rimI: 0.22, bloom: 0.2, exposure: 0.96 },
  dawn:    { top: "#5c7fe0", bottom: "#ffc39a", fog: [70, 300], hemiSky: "#fff0e6", hemiGround: "#86687c", hemi: 1.55, sun: "#ffcf9c", sunI: 2.35, dir: [-10, 8, 9], stars: 0, back: "#ff9a60", backI: 1.2, rim: "#ffb888", rimI: 0.55, bloom: 0.5, exposure: 1.0 },
  cozy:    { top: "#24140f", bottom: "#3a2119", fog: [40, 110], hemiSky: "#ffd9ae", hemiGround: "#55301f", hemi: 1.3, sun: "#ffd2a0", sunI: 1.65, dir: [-6, 8, 11], stars: 0, back: "#ff8a3c", backI: 1.0, rim: "#ffa45e", rimI: 0.55, bloom: 0.75, exposure: 1.02 },
  living:  { top: "#2b2340", bottom: "#3f335c", fog: [40, 110], hemiSky: "#ffe8d2", hemiGround: "#4a3a58", hemi: 1.45, sun: "#fff0dc", sunI: 1.75, dir: [5, 9, 11], stars: 0, back: "#8fb0ff", backI: 0.9, rim: "#9fbcff", rimI: 0.45, bloom: 0.55, exposure: 1.0 },
  dentist: { top: "#bfe8e6", bottom: "#d8f4f2", fog: [60, 160], hemiSky: "#f4fcff", hemiGround: "#93a8b4", hemi: 1.6, sun: "#ffffff", sunI: 1.45, dir: [5, 11, 10], stars: 0, back: "#9fe0ff", backI: 0.7, rim: "#d0f6ff", rimI: 0.3, bloom: 0.3, exposure: 0.95 },
  winter:  { top: "#6f9fe0", bottom: "#d6e6ff", fog: [50, 200], hemiSky: "#ffffff", hemiGround: "#8a90b0", hemi: 1.45, sun: "#fff0d8", sunI: 2.0, dir: [8, 10, 10], stars: 0, back: "#bcd4ff", backI: 0.8, rim: "#dce8ff", rimI: 0.45, bloom: 0.35, exposure: 0.95 },
  spring:  { top: "#48a9f2", bottom: "#cdeeff", fog: [60, 240], hemiSky: "#ffffff", hemiGround: "#6f9452", hemi: 1.65, sun: "#fff0c8", sunI: 2.25, dir: [8, 13, 9], stars: 0, back: "#ffffff", backI: 0.6, rim: "#ffffff", rimI: 0.3, bloom: 0.35, exposure: 0.98 },
  summer:  { top: "#3f8fe6", bottom: "#ffdca4", fog: [60, 240], hemiSky: "#fff4dc", hemiGround: "#8a7a44", hemi: 1.55, sun: "#ffc878", sunI: 2.55, dir: [-9, 10, 9], stars: 0, back: "#ffab48", backI: 1.2, rim: "#ffc070", rimI: 0.55, bloom: 0.45, exposure: 1.0 },
  bedroom: { top: "#0b1030", bottom: "#1b2255", fog: [40, 110], hemiSky: "#8d9ee0", hemiGround: "#2c2246", hemi: 1.3, sun: "#b4c8ff", sunI: 1.5, dir: [-7, 9, 9], stars: 1, back: "#5b7cff", backI: 1.6, rim: "#7090ff", rimI: 0.7, bloom: 0.6, exposure: 1.08 },
  dusk:    { top: "#31417f", bottom: "#ff9a76", fog: [50, 220], hemiSky: "#ffd8d0", hemiGround: "#5c4670", hemi: 1.45, sun: "#ffbc82", sunI: 2.2, dir: [-9, 8, 9], stars: 0, back: "#8aa0ff", backI: 1.4, rim: "#ffc090", rimI: 0.55, bloom: 0.55, exposure: 1.0 },
  sepia:   { top: "#5d422c", bottom: "#c4a274", fog: [40, 170], hemiSky: "#ffe8c0", hemiGround: "#664630", hemi: 1.55, sun: "#ffd694", sunI: 2.0, dir: [6, 10, 11], stars: 0, back: "#ffdc9c", backI: 0.8, rim: "#ffe4b0", rimI: 0.45, bloom: 0.65, exposure: 0.98 },
};

/** An extra lamp a shot can place: a fire, a firework burst, a glowing bell. */
export type Glow = { p: [number, number, number]; color: string; i: number; reach?: number };

export class Atmosphere {
  root = new THREE.Group();
  private sky: THREE.Mesh;
  private stars: THREE.Points;
  private skyTex = new Map<string, THREE.CanvasTexture>();
  hemi = new THREE.HemisphereLight();
  sun = new THREE.DirectionalLight();
  back = new THREE.DirectionalLight();
  point = new THREE.PointLight("#ffffff", 0, 40, 1.4);

  constructor() {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
    this.sky.renderOrder = -10;
    const r = rng(7), pts: number[] = [];
    for (let i = 0; i < 1100; i++) {
      const a = r() * Math.PI * 2, y = 0.03 + Math.pow(r(), 1.3) * 0.97, q = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * q * 640, y * 640, Math.sin(a) * q * 640);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const dot = canvasTex(32, 32, (c) => { c.fillStyle = "#fff"; c.beginPath(); c.arc(16, 16, 13, 0, 7); c.fill(); });
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, map: dot, color: new THREE.Color(2.2, 2.2, 2.4), transparent: true, fog: false, depthWrite: false }));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 4;
    this.root.add(this.sky, this.stars, this.hemi, this.sun, this.sun.target, this.back, this.point);
  }

  env(name: EnvName) { return ENVS[name]; }

  apply(name: EnvName, scene: THREE.Scene, focus: THREE.Vector3, camera: THREE.Vector3, _t = 0, glow?: Glow) {
    const e = ENVS[name];
    let t = this.skyTex.get(name);
    if (!t) {
      t = canvasTex(4, 512, (c) => {
        const gr = c.createLinearGradient(0, 40, 0, 256);
        gr.addColorStop(0, e.top);
        gr.addColorStop(1, e.bottom);
        c.fillStyle = gr; c.fillRect(0, 0, 4, 256);
        c.fillStyle = e.bottom; c.fillRect(0, 256, 4, 256);
      });
      this.skyTex.set(name, t);
    }
    const m = this.sky.material as THREE.MeshBasicMaterial;
    if (m.map !== t) { m.map = t; m.needsUpdate = true; }
    this.stars.visible = e.stars > 0;
    scene.fog = scene.fog ?? new THREE.Fog("#000000", 1, 100);
    const f = scene.fog as THREE.Fog;
    f.color.set(e.bottom); f.near = e.fog[0]; f.far = e.fog[1];
    this.hemi.color.set(e.hemiSky); this.hemi.groundColor.set(e.hemiGround); this.hemi.intensity = e.hemi;
    this.sun.color.set(e.sun); this.sun.intensity = e.sunI;
    const toCam = camera.clone().sub(focus).setY(0).normalize();
    const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
    this.sun.position.copy(focus).addScaledVector(right, e.dir[0]).addScaledVector(toCam, e.dir[2]);
    this.sun.position.y += e.dir[1];
    this.sun.target.position.copy(focus);
    // shadow box grows with the framing: tight and crisp for close-ups, wide for establishing shots
    const half = Math.min(34, Math.max(9, camera.distanceTo(focus) * 0.75));
    const sc = this.sun.shadow.camera;
    if (sc.right !== half) {
      sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 90;
      sc.updateProjectionMatrix();
    }
    this.back.color.set(e.back); this.back.intensity = e.backI;
    this.back.position.copy(right).multiplyScalar(-6).addScaledVector(toCam, -10);
    this.back.position.y = 5;
    RIM.color.value.set(e.rim);
    RIM.strength.value = e.rimI;
    if (glow) {
      this.point.position.set(...glow.p); this.point.color.set(glow.color); this.point.intensity = glow.i; this.point.distance = glow.reach ?? 40;
    } else this.point.intensity = 0;
  }
}
