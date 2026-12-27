// A soft "toy" look: wrapped light so shaded sides stay colourful, a thin rim light, stitched fabric,
// painted canvases and contact shadows.
import * as THREE from "three";
import { canvasTex, rng, rgeo } from "./kit";

/** Rim light shared by every toy material; the atmosphere sets it per scene. */
export const RIM = { color: { value: new THREE.Color("#9fb4ff") }, strength: { value: 0.45 } };

const PARS = /* glsl */ `
uniform vec3 rimColor;
uniform float rimStrength;
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + 0.3 ) / 1.3 );
	reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
const RIM_CODE = /* glsl */ `
{ float rimF = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.8 );
  outgoingLight += rimColor * ( rimF * rimStrength ) * ( diffuseColor.rgb * 0.8 + 0.2 ); }
#include <opaque_fragment>`;

function toyPatch(m: THREE.MeshLambertMaterial, rim: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.rimColor = RIM.color;
    s.uniforms.rimStrength = RIM.strength;
    s.fragmentShader = s.fragmentShader.replace("#include <lights_lambert_pars_fragment>", PARS);
    if (rim) s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", RIM_CODE);
  };
  m.customProgramCacheKey = () => (rim ? "toy-rim" : "toy");
}

export type ToyOpts = { emissive?: string; ei?: number; map?: THREE.Texture; rim?: boolean; side?: THREE.Side; opacity?: number; flat?: boolean; boost?: number };
const cache = new Map<string, THREE.MeshLambertMaterial>();
export function toy(color: string, o: ToyOpts = {}) {
  const key = color + "|" + (o.map?.uuid ?? "") + JSON.stringify({ ...o, map: undefined });
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color, emissive: o.emissive ?? "#000000", emissiveIntensity: o.ei ?? 1, map: o.map ?? null,
      side: o.side ?? THREE.FrontSide, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1,
    });
    if (o.boost) m.color.multiplyScalar(o.boost);
    if (o.flat) m.flatShading = true;
    toyPatch(m, o.rim ?? true);
    cache.set(key, m);
  }
  return m;
}
/** Matte surface without the rim (grounds, walls). */
export const matte = (color: string, o: ToyOpts = {}) => toy(color, { ...o, rim: false });

let weave: THREE.CanvasTexture | undefined;
function weaveTex() {
  if (weave) return weave;
  weave = canvasTex(256, 256, (g) => {
    g.fillStyle = "#e4e4e4";
    g.fillRect(0, 0, 256, 256);
    const r = rng(91);
    for (let i = 0; i < 2600; i++) {
      const v = r() > 0.5 ? 255 : 196;
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      g.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2);
    }
    // a seam shadow and the stitching just inside it
    g.strokeStyle = "rgba(120,120,120,0.55)";
    g.lineWidth = 5;
    g.strokeRect(9, 9, 238, 238);
    g.strokeStyle = "rgba(255,255,255,0.95)";
    g.lineWidth = 4;
    g.setLineDash([11, 9]);
    g.strokeRect(17, 17, 222, 222);
  });
  return weave;
}
/** Stitched fabric in any colour. */
export const cloth = (color: string, o: ToyOpts = {}) => toy(color, { ...o, map: weaveTex(), boost: 1.22 });

/** A canvas-painted surface material. */
export function paint(px: number, py: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, o: ToyOpts = {}) {
  const t = canvasTex(px, py, draw);
  return toy("#ffffff", { rim: false, ...o, map: t });
}

/** Flat ground plane painted on a canvas. u() maps world x or z to canvas pixels. */
export function ground(parent: THREE.Object3D, size: number, px: number, draw: (g: CanvasRenderingContext2D, u: (x: number) => number, s: number) => void, y = 0, o: ToyOpts = {}) {
  const m = paint(px, px, (g) => draw(g, (x) => ((x + size / 2) / size) * px, px / size), o);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

let blobTex: THREE.CanvasTexture | undefined;
/** Soft contact shadow under a character or prop. */
export function blob(parent: THREE.Object3D, r: number, opacity = 0.42) {
  blobTex ??= canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(0,0,0,1)");
    gr.addColorStop(0.55, "rgba(0,0,0,0.55)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 1;
  parent.add(m);
  return m;
}

/** Rounded block with a material, like kit's box() but for toy materials. */
export function block(parent: THREE.Object3D | null, w: number, h: number, d: number, m: THREE.Material | string, x = 0, y = 0, z = 0, r = 0.08, shadow = true) {
  const me = new THREE.Mesh(rgeo(w, h, d, r), typeof m === "string" ? toy(m) : m);
  me.position.set(x, y, z);
  me.castShadow = shadow;
  me.receiveShadow = true;
  parent?.add(me);
  return me;
}
