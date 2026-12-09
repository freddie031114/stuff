import * as THREE from 'three';
import type { Season } from '@town/shared';
import { FALLING } from './seasons';

export interface SkyState {
  /** 0 night … 1 day */
  day: number;
  /** 0..1 how "night" we are (inverse-ish, used for lights) */
  night: number;
  /** warm sunrise/sunset glow factor 0..1 */
  golden: number;
  sunDir: THREE.Vector3;
}

export interface Sky {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  ambientFill: THREE.AmbientLight;
  fog: THREE.Fog;
  update(hourFloat: number, weather: WeatherLook, time: number, camera: THREE.Camera, center: THREE.Vector3): SkyState;
  setResolution(w: number, h: number): void;
}

export interface WeatherLook {
  cloud: number; // 0..1 how overcast
  fog: number; // 0..1
  rain: number; // 0..1
  storm: number; // 0..1
  snow: number; // 0..1
}

export const WEATHER_LOOK: Record<string, WeatherLook> = {
  clear: { cloud: 0.15, fog: 0, rain: 0, storm: 0, snow: 0 },
  cloudy: { cloud: 0.7, fog: 0.15, rain: 0, storm: 0, snow: 0 },
  rain: { cloud: 0.9, fog: 0.35, rain: 1, storm: 0, snow: 0 },
  fog: { cloud: 0.6, fog: 1, rain: 0, storm: 0, snow: 0 },
  storm: { cloud: 1, fog: 0.5, rain: 1.5, storm: 1, snow: 0 },
  snow: { cloud: 0.8, fog: 0.4, rain: 0, storm: 0, snow: 1 },
};

const KEYS: Array<{ h: number; top: string; bottom: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; fog: string }> = [
  { h: 0, top: '#0d1030', bottom: '#222554', sun: '#8fa0f0', sunI: 1.0, hemiSky: '#6877c8', hemiGround: '#3a3c66', hemiI: 1.75, fog: '#2c3062' },
  { h: 5, top: '#141a45', bottom: '#3a3770', sun: '#98a6f0', sunI: 1.0, hemiSky: '#6a78c0', hemiGround: '#3a3a62', hemiI: 1.7, fog: '#363a72' },
  { h: 6.2, top: '#7384c0', bottom: '#f6bb94', sun: '#ffb27a', sunI: 1.25, hemiSky: '#a8b4d8', hemiGround: '#8a6a60', hemiI: 0.7, fog: '#eab49a' },
  { h: 8, top: '#6fb7e8', bottom: '#d6eef6', sun: '#fff1d0', sunI: 2.1, hemiSky: '#cfe8ff', hemiGround: '#a8b48a', hemiI: 0.85, fog: '#cfe6ee' },
  { h: 13, top: '#5eb0ea', bottom: '#d8f0f7', sun: '#fffaf0', sunI: 2.3, hemiSky: '#d6ecff', hemiGround: '#b0b890', hemiI: 0.9, fog: '#d0e8f0' },
  { h: 17.5, top: '#6aa9e0', bottom: '#f2dcc0', sun: '#ffe2b0', sunI: 2.0, hemiSky: '#cfe0f4', hemiGround: '#b0a080', hemiI: 0.85, fog: '#ecd8c0' },
  { h: 19.2, top: '#56649f', bottom: '#f2a58a', sun: '#ff9a62', sunI: 1.3, hemiSky: '#9a9fd0', hemiGround: '#7a5a58', hemiI: 0.7, fog: '#d78c78' },
  { h: 20.6, top: '#232a66', bottom: '#5a4a86', sun: '#9aa6f0', sunI: 1.0, hemiSky: '#6a74bc', hemiGround: '#3e3a5c', hemiI: 1.7, fog: '#443f7c' },
  { h: 22, top: '#0f1232', bottom: '#262858', sun: '#8fa0f0', sunI: 1.0, hemiSky: '#6877c8', hemiGround: '#3a3c66', hemiI: 1.75, fog: '#2c3062' },
  { h: 24, top: '#0d1030', bottom: '#222554', sun: '#8fa0f0', sunI: 1.0, hemiSky: '#6877c8', hemiGround: '#3a3c66', hemiI: 1.75, fog: '#2c3062' },
];

const c1 = new THREE.Color();
const c2 = new THREE.Color();
function lerpKey(h: number, field: 'top' | 'bottom' | 'sun' | 'hemiSky' | 'hemiGround' | 'fog', out: THREE.Color) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
  c1.set(a[field]);
  c2.set(b[field]);
  out.copy(c1).lerp(c2, t);
}
function lerpNum(h: number, field: 'sunI' | 'hemiI'): number {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
  return a[field] + (b[field] - a[field]) * t;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uGlow; uniform vec3 uSunDir; uniform float uGlowAmt; uniform float uGrey; uniform vec2 uRes;
varying vec3 vDir;
void main(){
  float sy = gl_FragCoord.y / uRes.y;
  float h = clamp(mix(vDir.y * 3.0 + 0.45, sy * 1.15 - 0.1, 0.75), 0.0, 1.0);
  vec3 col = mix(uBottom, uTop, pow(h, 0.85));
  float sd = max(dot(normalize(vDir), uSunDir), 0.0);
  col += uGlow * pow(sd, 6.0) * uGlowAmt * 0.55;
  col += uGlow * pow(sd, 40.0) * uGlowAmt * 0.5;
  float l = dot(col, vec3(0.3,0.59,0.11));
  col = mix(col, vec3(l) * vec3(0.92,0.95,1.0), uGrey);
  gl_FragColor = vec4(col, 1.0);
}`;

function cloudTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const blobs: Array<[number, number, number]> = [
    [70, 82, 38],
    [112, 64, 46],
    [158, 74, 42],
    [196, 86, 32],
    [42, 92, 24],
    [128, 92, 48],
  ];
  for (const [x, y, r] of blobs) {
    const grad = g.createRadialGradient(x, y, r * 0.25, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildSky(scene: THREE.Scene, bounds: { w: number; h: number }): Sky {
  const group = new THREE.Group();
  group.name = 'sky';
  scene.add(group);

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTop: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color('#ffb070') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uGlowAmt: { value: 0 },
      uGrey: { value: 0 },
      uRes: { value: new THREE.Vector2(1280, 800) },
    },
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  // stars
  const starGeo = new THREE.BufferGeometry();
  const N = 260;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * 0.95 + 0.05;
    const r = 95;
    const y = v;
    const rad = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(u) * rad * r;
    pos[i * 3 + 1] = y * r;
    pos[i * 3 + 2] = Math.sin(u) * rad * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#fff8e0', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  // sun + moon discs
  const discMat = (col: string) => new THREE.MeshBasicMaterial({ color: col, fog: false, transparent: true, depthWrite: false });
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 24), discMat('#fff4c4'));
  const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(11, 24), discMat('#ffe9a0'));
  (sunHalo.material as THREE.MeshBasicMaterial).opacity = 0.25;
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(4, 24), discMat('#f4f1e4'));
  const moonHalo = new THREE.Mesh(new THREE.CircleGeometry(9, 24), discMat('#c9d4ff'));
  (moonHalo.material as THREE.MeshBasicMaterial).opacity = 0.18;
  for (const m of [sunDisc, sunHalo, moonDisc, moonHalo]) {
    m.renderOrder = -8;
    m.frustumCulled = false;
    group.add(m);
  }

  // clouds: billboard puffs drifting in a ring around (and a little over) the town
  const ctex = cloudTexture();
  const clouds: Array<{ m: THREE.Sprite; speed: number; base: number; ang: number; rad: number }> = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({ map: ctex, transparent: true, depthWrite: false, opacity: 0.9, fog: false, color: '#ffffff' });
    const m = new THREE.Sprite(mat);
    const s2 = 12 + (i % 4) * 4;
    m.scale.set(s2, s2 / 2, 1);
    m.renderOrder = -5;
    group.add(m);
    clouds.push({ m, speed: 0.012 + (i % 5) * 0.004, base: 20 + (i % 4) * 5, ang: (i / 14) * Math.PI * 2, rad: Math.max(bounds.w, bounds.h) * (1.1 + (i % 3) * 0.25) });
  }

  // lights
  const hemi = new THREE.HemisphereLight('#cfe8ff', '#a8b48a', 0.85);
  scene.add(hemi);
  const ambientFill = new THREE.AmbientLight('#ffffff', 0.0);
  scene.add(ambientFill);
  const sun = new THREE.DirectionalLight('#fff1d0', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const ext = Math.max(bounds.w, bounds.h) * 0.62;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 140 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 4;
  scene.add(sun);
  scene.add(sun.target);

  const fog = new THREE.Fog('#d0e8f0', 40, 120);
  scene.fog = fog;

  const tmpTop = new THREE.Color();
  const tmpBot = new THREE.Color();
  const tmpSun = new THREE.Color();
  const tmpHS = new THREE.Color();
  const tmpHG = new THREE.Color();
  const tmpFog = new THREE.Color();
  const grey = new THREE.Color('#8e97a6');
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  let flash = 0;
  let nextFlash = 3;
  const center = new THREE.Vector3(bounds.w / 2, 0, bounds.h / 2);
  void center;

  const sky: Sky = {
    group,
    sun,
    hemi,
    ambientFill,
    fog,
    setResolution(w, h) {
      skyMat.uniforms.uRes.value.set(w, h);
    },
    update(hourFloat, wx, time, camera, ctr) {
      const h = ((hourFloat % 24) + 24) % 24;
      lerpKey(h, 'top', tmpTop);
      lerpKey(h, 'bottom', tmpBot);
      lerpKey(h, 'sun', tmpSun);
      lerpKey(h, 'hemiSky', tmpHS);
      lerpKey(h, 'hemiGround', tmpHG);
      lerpKey(h, 'fog', tmpFog);
      let sunI = lerpNum(h, 'sunI');
      let hemiI = lerpNum(h, 'hemiI');
      // weather darkening
      const dark = wx.cloud * 0.32 + wx.storm * 0.35;
      const greyAmt = Math.min(0.85, wx.cloud * 0.55 + wx.storm * 0.3);
      tmpTop.lerp(grey, greyAmt * 0.7).multiplyScalar(1 - dark * 0.5);
      tmpBot.lerp(grey, greyAmt * 0.6).multiplyScalar(1 - dark * 0.4);
      tmpFog.lerp(grey, greyAmt * 0.6).multiplyScalar(1 - dark * 0.4);
      sunI *= 1 - wx.cloud * 0.55 - wx.storm * 0.2;
      hemiI *= 1 - dark * 0.7;

      // lightning
      if (wx.storm > 0) {
        nextFlash -= 1 / 60;
        if (nextFlash <= 0) {
          flash = 1;
          nextFlash = 3 + Math.random() * 7;
        }
      }
      flash = Math.max(0, flash - 0.06);
      const flick = flash > 0 ? Math.max(0, Math.sin(flash * 18)) * flash : 0;

      const dayAmt = THREE.MathUtils.smoothstep(h, 5.2, 7.4) * (1 - THREE.MathUtils.smoothstep(h, 18.8, 20.8));
      const night = 1 - dayAmt;
      const golden = Math.max(0, 1 - Math.abs(h - 6.4) / 1.4, 1 - Math.abs(h - 19.3) / 1.5);

      // sun arc: rises east(-x) sets west(+x) , 6 → 19.5
      const sunT = (h - 6) / 13.5;
      const ang = sunT * Math.PI;
      sunDir.set(-Math.cos(ang) * 0.85, Math.sin(ang) * 0.9 + 0.08, -0.45 + (1 - Math.abs(Math.sin(ang))) * 0.1).normalize();
      const moonT = (((h + 6) % 24) - 6 - 0) / 12; // moon peaks near 00:00
      const mang = ((h < 12 ? h + 24 : h) - 18.5) / 11 * Math.PI;
      moonDir.set(-Math.cos(mang) * 0.85, Math.sin(mang) * 0.9 + 0.08, -0.4).normalize();
      void moonT;
      const sunUp = sunDir.y > 0.02 && h > 5.5 && h < 20.5;
      const lightDir = sunUp ? sunDir : moonDir;
      sun.position.copy(ctr).addScaledVector(lightDir, 60);
      sun.target.position.copy(ctr);
      sun.color.copy(tmpSun);
      sun.intensity = Math.max(0.15, sunI) * (sunUp ? 1 : 0.8) + flick * 2.5;
      hemi.color.copy(tmpHS);
      hemi.groundColor.copy(tmpHG);
      hemi.intensity = hemiI + flick * 1.5;
      ambientFill.intensity = wx.fog * 0.15;

      const u = skyMat.uniforms;
      u.uTop.value.copy(tmpTop);
      u.uBottom.value.copy(tmpBot);
      u.uSunDir.value.copy(sunDir);
      u.uGlowAmt.value = golden * (1 - wx.cloud * 0.6);
      u.uGrey.value = Math.min(0.7, wx.cloud * 0.4);
      if (flick > 0) {
        u.uTop.value.lerp(new THREE.Color('#e9edff'), flick * 0.7);
        u.uBottom.value.lerp(new THREE.Color('#ffffff'), flick * 0.6);
      }
      dome.position.copy(camera.position);
      stars.position.copy(camera.position);
      (stars.material as THREE.PointsMaterial).opacity = Math.max(0, night - 0.25) * (1 - wx.cloud * 0.85) * (0.85 + Math.sin(time * 2) * 0.1);

      for (const [disc, halo, dir, vis] of [
        [sunDisc, sunHalo, sunDir, sunUp ? 1 : 0],
        [moonDisc, moonHalo, moonDir, !sunUp && dir_ok(moonDir) ? 1 : 0],
      ] as Array<[THREE.Mesh, THREE.Mesh, THREE.Vector3, number]>) {
        disc.position.copy(camera.position).addScaledVector(dir, 90);
        halo.position.copy(disc.position);
        disc.lookAt(camera.position);
        halo.lookAt(camera.position);
        const op = vis * (1 - wx.cloud * 0.9);
        (disc.material as THREE.MeshBasicMaterial).opacity = op;
        (halo.material as THREE.MeshBasicMaterial).opacity = op * (disc === sunDisc ? 0.25 : 0.18);
        disc.visible = halo.visible = op > 0.01;
      }
      (sunDisc.material as THREE.MeshBasicMaterial).color.set(golden > 0.3 ? '#ffc58a' : '#fff4c4');

      // clouds
      for (const c of clouds) {
        c.ang += c.speed * 0.016;
        c.m.position.set(ctr.x + Math.cos(c.ang) * c.rad, c.base - wx.cloud * 3, ctr.z + Math.sin(c.ang) * c.rad);
        const mat = c.m.material as THREE.SpriteMaterial;
        mat.opacity = Math.min(0.9, 0.35 + wx.cloud * 0.6) * (0.4 + dayAmt * 0.6);
        mat.color.copy(tmpBot).lerp(new THREE.Color('#ffffff'), 0.6 * dayAmt + 0.15).lerp(grey, wx.cloud * 0.5 * dayAmt);
        c.m.visible = mat.opacity > 0.03;
      }

      // fog
      const fogAmt = wx.fog;
      fog.color.copy(tmpFog);
      if (flick > 0) fog.color.lerp(new THREE.Color('#ffffff'), flick * 0.3);
      fog.near = THREE.MathUtils.lerp(45, 4, fogAmt);
      fog.far = THREE.MathUtils.lerp(130, 38, fogAmt);
      (scene.background as unknown) = null;
      return { day: dayAmt, night, golden, sunDir };
    },
  };
  return sky;
}

function dir_ok(d: THREE.Vector3) {
  return d.y > -0.05;
}

// ===========================================================================
// Weather particles: rain streaks, drifting mist, fireflies, leaves, birds

export interface Atmosphere {
  group: THREE.Group;
  update(dt: number, time: number, wx: WeatherLook, night: number, camera: THREE.Camera, target: THREE.Vector3): void;
  setSeason(season: Season): void;
}

/** A soft round dot, used for snowflakes. */
function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function buildAtmosphere(bounds: { w: number; h: number }, smokeSources: THREE.Vector3[]): Atmosphere {
  const group = new THREE.Group();
  group.name = 'atmosphere';

  // rain: line segments in a box around the camera target
  const RN = 1600;
  const rainGeo = new THREE.BufferGeometry();
  const rpos = new Float32Array(RN * 6);
  const rseed = new Float32Array(RN * 3);
  for (let i = 0; i < RN; i++) {
    rseed[i * 3] = Math.random();
    rseed[i * 3 + 1] = Math.random();
    rseed[i * 3 + 2] = Math.random();
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.5, depthWrite: false, fog: true });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 5;
  group.add(rain);
  const rainRange = { x: 34, z: 34, y: 20 };

  // snow: soft flakes drifting down in the same box around the camera target
  const SN = 900;
  const snowGeo = new THREE.BufferGeometry();
  const spos = new Float32Array(SN * 3);
  const sseed = new Float32Array(SN * 4);
  for (let i = 0; i < SN * 4; i++) sseed[i] = Math.random();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const snowMat = new THREE.PointsMaterial({ color: '#ffffff', size: 5, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: true, map: dotTexture() });
  const snowPts = new THREE.Points(snowGeo, snowMat);
  snowPts.frustumCulled = false;
  snowPts.renderOrder = 5;
  snowPts.visible = false;
  group.add(snowPts);
  let snowOn = 0;

  // fireflies
  const FN = 46;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(FN * 3);
  const ffSeed: Array<[number, number, number]> = [];
  for (let i = 0; i < FN; i++) ffSeed.push([Math.random() * bounds.w, 0.5 + Math.random() * 1.6, Math.random() * bounds.h]);
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(0.4, 'rgba(255,240,140,0.5)'); gr.addColorStop(1, 'rgba(255,230,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const ffMat = new THREE.PointsMaterial({ color: '#f4ff9a', map: ffTex, size: 9, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  group.add(fireflies);

  // falling leaves
  const LN = 90;
  const leafGeo = new THREE.PlaneGeometry(0.12, 0.08);
  const leafMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, fog: true });
  let falling = FALLING.spring;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, LN);
  const leafSeed: Array<{ x: number; y: number; z: number; v: number; ph: number }> = [];
  for (let i = 0; i < LN; i++) leafSeed.push({ x: Math.random() * bounds.w, y: Math.random() * 4, z: Math.random() * bounds.h, v: 0.15 + Math.random() * 0.25, ph: Math.random() * 6 });
  leaves.frustumCulled = false;
  group.add(leaves);
  const leafCol = new THREE.Color();
  const paintLeaves = () => {
    for (let i = 0; i < LN; i++) leaves.setColorAt(i, leafCol.set(falling.colors[i % falling.colors.length]));
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    leaves.count = Math.round(LN * falling.amount);
  };
  paintLeaves();

  // chimney smoke puffs (instanced spheres, recycled)
  const PN = smokeSources.length * 6;
  const smokeMat = new THREE.MeshBasicMaterial({ color: '#f1f1f5', transparent: true, opacity: 0.55, depthWrite: false, fog: true });
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 0), smokeMat, Math.max(1, PN));
  smoke.frustumCulled = false;
  group.add(smoke);

  // birds: simple V shapes circling
  const birds: Array<{ g: THREE.Group; w1: THREE.Mesh; w2: THREE.Mesh; r: number; sp: number; ph: number; h: number; cx: number; cz: number }> = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#2b2a3a', side: THREE.DoubleSide, fog: false });
    const wing = new THREE.PlaneGeometry(0.34, 0.12);
    const w1 = new THREE.Mesh(wing, mat);
    const w2 = new THREE.Mesh(wing, mat);
    w1.position.x = -0.17;
    w2.position.x = 0.17;
    w1.geometry.translate(-0.0, 0, 0);
    g.add(w1, w2);
    group.add(g);
    birds.push({ g, w1, w2, r: 8 + i * 3.5, sp: 0.18 + i * 0.03, ph: i * 1.7, h: 11 + (i % 3) * 2, cx: bounds.w / 2 + (i - 2) * 3, cz: bounds.h / 2 + ((i * 5) % 7) - 3 });
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  let rainOn = 0;

  return {
    group,
    setSeason(season) {
      falling = FALLING[season];
      paintLeaves();
    },
    update(dt, time, wx, night, camera, target) {
      // rain
      const targetRain = Math.min(1, wx.rain);
      rainOn += (targetRain - rainOn) * Math.min(1, dt * 1.5);
      rain.visible = rainOn > 0.02;
      if (rain.visible) {
        const arr = rainGeo.attributes.position.array as Float32Array;
        const fall = 22;
        for (let i = 0; i < RN; i++) {
          const sx = rseed[i * 3];
          const sy = rseed[i * 3 + 1];
          const sz = rseed[i * 3 + 2];
          const y = ((((sy * rainRange.y - time * fall) % rainRange.y) + rainRange.y) % rainRange.y);
          const x = target.x + (sx - 0.5) * rainRange.x + (y - rainRange.y / 2) * 0.12;
          const z = target.z + (sz - 0.5) * rainRange.z;
          const vis = i / RN < rainOn;
          const len = vis ? 0.55 : 0;
          arr[i * 6] = x;
          arr[i * 6 + 1] = y;
          arr[i * 6 + 2] = z;
          arr[i * 6 + 3] = x - len * 0.12;
          arr[i * 6 + 4] = y + len;
          arr[i * 6 + 5] = z;
        }
        rainGeo.attributes.position.needsUpdate = true;
        rainMat.opacity = 0.35 + 0.2 * wx.storm;
      }
      // snow
      snowOn += (Math.min(1, wx.snow) - snowOn) * Math.min(1, dt * 1.2);
      snowPts.visible = snowOn > 0.02;
      if (snowPts.visible) {
        const arr = snowGeo.attributes.position.array as Float32Array;
        const n = Math.floor(SN * snowOn);
        for (let i = 0; i < SN; i++) {
          if (i >= n) {
            arr[i * 3 + 1] = -50;
            continue;
          }
          const a = sseed[i * 4], b = sseed[i * 4 + 1], c = sseed[i * 4 + 2], d = sseed[i * 4 + 3];
          const y = ((((b * rainRange.y - time * (0.9 + d * 0.9)) % rainRange.y) + rainRange.y) % rainRange.y);
          arr[i * 3] = target.x + (a - 0.5) * rainRange.x + Math.sin(time * 0.7 + d * 20) * 0.7 + (y - rainRange.y / 2) * 0.03;
          arr[i * 3 + 1] = y;
          arr[i * 3 + 2] = target.z + (c - 0.5) * rainRange.z + Math.cos(time * 0.5 + a * 20) * 0.6;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
      // fireflies (night, no rain)
      const ffOp = Math.max(0, night - 0.4) * (1 - Math.min(1, wx.rain)) * (1 - 0.8 * Math.min(1, wx.snow)) * 1.6;
      ffMat.opacity = Math.min(0.95, ffOp);
      fireflies.visible = ffOp > 0.02;
      if (fireflies.visible) {
        const arr = ffGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < FN; i++) {
          const [bx, by, bz] = ffSeed[i];
          arr[i * 3] = bx + Math.sin(time * 0.4 + i) * 1.6;
          arr[i * 3 + 1] = by + Math.sin(time * 0.9 + i * 2) * 0.4;
          arr[i * 3 + 2] = bz + Math.cos(time * 0.35 + i * 1.3) * 1.6;
        }
        ffGeo.attributes.position.needsUpdate = true;
      }
      // leaves
      for (let i = 0; i < LN; i++) {
        const l = leafSeed[i];
        l.y -= l.v * dt;
        l.x += (0.25 + Math.sin(time + l.ph) * 0.3) * dt;
        if (l.y < 0.05) {
          l.y = 3.5 + Math.random() * 2;
          l.x = Math.random() * bounds.w;
          l.z = Math.random() * bounds.h;
        }
        p.set(l.x, l.y, l.z + Math.sin(time * 0.8 + l.ph) * 0.4);
        e.set(time * 1.2 + l.ph, time + l.ph * 2, 0);
        q.setFromEuler(e);
        sc.setScalar(falling.size);
        m4.compose(p, q, sc);
        leaves.setMatrixAt(i, m4);
      }
      leaves.instanceMatrix.needsUpdate = true;
      leaves.visible = wx.rain < 0.3 && wx.snow < 0.3 && leaves.count > 0;
      // smoke
      for (let s = 0; s < smokeSources.length; s++) {
        for (let k = 0; k < 6; k++) {
          const t = ((time * 0.22 + k / 6 + s * 0.31) % 1);
          p.copy(smokeSources[s]);
          p.y += t * 1.5;
          p.x += Math.sin(time * 0.6 + k + s) * 0.12 * t + t * 0.5;
          p.z += Math.cos(time * 0.5 + k) * 0.08 * t;
          sc.setScalar(0.5 + t * 1.6);
          q.identity();
          m4.compose(p, q, sc);
          smoke.setMatrixAt(s * 6 + k, m4);
        }
      }
      smoke.instanceMatrix.needsUpdate = true;
      smokeMat.opacity = (0.35 + wx.cloud * 0.1) * (1 - Math.min(1, wx.rain) * 0.3);
      smoke.visible = smokeSources.length > 0;
      // birds
      const birdVis = night < 0.3 && wx.rain < 0.2;
      for (const b of birds) {
        b.g.visible = birdVis;
        if (!birdVis) continue;
        const a = time * b.sp + b.ph;
        b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(time * 0.7 + b.ph) * 0.5, b.cz + Math.sin(a) * b.r * 0.7);
        b.g.rotation.y = -a + Math.PI;
        const flap = Math.sin(time * 9 + b.ph * 3) * 0.6;
        b.w1.rotation.z = flap;
        b.w2.rotation.z = -flap;
        b.w1.position.set(-0.15, 0, 0);
        b.w2.position.set(0.15, 0, 0);
      }
      void camera;
    },
  };
}
