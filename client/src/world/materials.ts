import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;
/** 3-step toon ramp. */
export function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
    gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const cache = new Map<string, THREE.MeshToonMaterial>();
export function toon(color: string, opts: { emissive?: string; transparent?: boolean; opacity?: number; side?: THREE.Side } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.transparent ?? ''}|${opts.opacity ?? ''}|${opts.side ?? ''}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color,
      gradientMap: toonGradient(),
      emissive: opts.emissive ?? '#000000',
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    });
    cache.set(key, m);
  }
  return m;
}

/** Non-cached toon material (for per-instance fades). */
export function toonUnique(color: string, opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1 });
}

export const outlineMat = new THREE.MeshBasicMaterial({ color: '#2b2036', side: THREE.BackSide });

export function box(w: number, h: number, d: number, color: string, opts: { cast?: boolean; receive?: boolean } = {}): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  return m;
}

export function cyl(rt: number, rb: number, h: number, color: string, seg = 10): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), toon(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function sphere(r: number, color: string, seg = 12): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), toon(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Deterministic pseudo-random from integers. */
export function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function textTexture(text: string, opts: { w?: number; h?: number; bg?: string; fg?: string; font?: string; border?: string } = {}): THREE.CanvasTexture {
  const w = opts.w ?? 256;
  const h = opts.h ?? 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, w, h);
  }
  if (opts.border) {
    g.strokeStyle = opts.border;
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);
  }
  g.fillStyle = opts.fg ?? '#3b2a1c';
  g.font = opts.font ?? `bold ${Math.floor(h * 0.5)}px "Trebuchet MS", "Segoe UI", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function signMesh(text: string, w = 1.6, h = 0.55, bg = '#f6e7c8', fg = '#4a3320'): THREE.Group {
  const g = new THREE.Group();
  const board = box(w, h, 0.08, '#8a5a35');
  g.add(board);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, h - 0.12), new THREE.MeshBasicMaterial({ map: textTexture(text, { w: 320, h: Math.round((320 * h) / w), bg, fg, font: `bold ${Math.round(320 * 0.13)}px "Trebuchet MS", sans-serif` }) }));
  face.position.z = 0.045;
  g.add(face);
  const back = face.clone();
  back.position.z = -0.045;
  back.rotation.y = Math.PI;
  g.add(back);
  return g;
}
