// The camera pass: the scene is drawn in linear HDR, then background blur (depth of field),
// bloom around bright things, tone mapping and sRGB. Labels are drawn afterwards so they stay sharp.
import * as THREE from "three";

export type PostParams = {
  /** distance from the camera that is sharp */
  focus: number;
  /** largest blur radius in output pixels; 0 turns depth of field off */
  blur: number;
  /** how fast things go soft away from the focus distance */
  range: number;
  bloom: number;
  exposure: number;
};

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DIST = /* glsl */ `
uniform float near, far;
float viewDist(float d) { return (near * far) / (far - d * (far - near)); }`;

// half-size copy of the picture with the distance in alpha
const DOWN = /* glsl */ `
uniform sampler2D tScene, tDepth;
uniform vec2 texel;
varying vec2 vUv;
${DIST}
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tScene, vUv + texel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tScene, vUv + texel * vec2( 0.5, -0.5)).rgb;
  c += texture2D(tScene, vUv + texel * vec2(-0.5,  0.5)).rgb;
  c += texture2D(tScene, vUv + texel * vec2( 0.5,  0.5)).rgb;
  gl_FragColor = vec4(c * 0.25, viewDist(texture2D(tDepth, vUv).x));
}`;

const COC = /* glsl */ `
uniform float focus, maxR, range;
float cocOf(float dist) { return maxR * clamp(abs(1.0 - focus / max(dist, 0.05)) * range - 0.08, 0.0, 1.0); }`;

// golden-angle gather; samples behind the pixel cannot smear over something sharp
const BLUR = /* glsl */ `
uniform sampler2D tHalf;
uniform vec2 texel;
varying vec2 vUv;
${COC}
void main() {
  vec4 center = texture2D(tHalf, vUv);
  float centerSize = cocOf(center.a);
  vec3 color = center.rgb;
  float tot = 1.0, radius = 1.6, ang = 0.0, spread = centerSize;
  for (int i = 0; i < 48; i++) {
    if (radius >= maxR) break;
    vec4 s = texture2D(tHalf, vUv + vec2(cos(ang), sin(ang)) * texel * radius);
    float size = cocOf(s.a);
    if (s.a > center.a) size = clamp(size, 0.0, centerSize * 2.0);
    float m = smoothstep(radius - 0.8, radius + 0.8, size);
    color += mix(color / tot, s.rgb, m);
    spread += mix(spread / tot, size, m);
    tot += 1.0;
    ang += 2.39996323;
    radius += 1.6 / radius;
  }
  gl_FragColor = vec4(color / tot, spread / tot);
}`;

const BRIGHT = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) c += texture2D(tScene, vUv + texel * vec2(float(x), float(y))).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = max(0.0, l - 1.25) / max(l, 1e-4);
  gl_FragColor = vec4(min(c * k, vec3(6.0)), 1.0);
}`;

const GAUSS = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
  c += (texture2D(tSrc, vUv + dir * 1.384615).rgb + texture2D(tSrc, vUv - dir * 1.384615).rgb) * 0.316216;
  c += (texture2D(tSrc, vUv + dir * 3.230769).rgb + texture2D(tSrc, vUv - dir * 3.230769).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}`;

const FINAL = /* glsl */ `
uniform sampler2D tScene, tDepth, tBlur, tBloomA, tBloomB;
uniform float bloom, exposure;
varying vec2 vUv;
${DIST}
${COC}
void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  if (maxR > 0.01) {
    float own = cocOf(viewDist(texture2D(tDepth, vUv).x));
    vec4 b = texture2D(tBlur, vUv);
    col = mix(col, b.rgb, smoothstep(0.4, 1.8, max(own, b.a)));
  }
  col += bloom * (texture2D(tBloomA, vUv).rgb * 0.55 + texture2D(tBloomB, vUv).rgb * 0.75);
  gl_FragColor = vec4(col * exposure, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Post {
  private size = new THREE.Vector2();
  private scene!: THREE.WebGLRenderTarget;
  private half!: THREE.WebGLRenderTarget;
  private blur!: THREE.WebGLRenderTarget;
  private bloom: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private root = new THREE.Scene();
  private m: Record<"down" | "blur" | "bright" | "gauss" | "final", THREE.ShaderMaterial>;

  constructor() {
    const make = (frag: string, uniforms: Record<string, unknown>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false });
    const v2 = () => new THREE.Vector2();
    this.m = {
      down: make(DOWN, { tScene: null, tDepth: null, texel: v2(), near: 0.3, far: 1500 }),
      blur: make(BLUR, { tHalf: null, texel: v2(), focus: 10, maxR: 0, range: 1.6 }),
      bright: make(BRIGHT, { tScene: null, texel: v2() }),
      gauss: make(GAUSS, { tSrc: null, dir: v2() }),
      final: make(FINAL, { tScene: null, tDepth: null, tBlur: null, tBloomA: null, tBloomB: null, near: 0.3, far: 1500, focus: 10, maxR: 0, range: 1.6, bloom: 0.5, exposure: 1 }),
    };
    this.root.add(this.quad);
  }

  private target(w: number, h: number, depth = false) {
    const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: depth, samples: depth ? 4 : 0 });
    if (depth) t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    return t;
  }

  private resize(gl: THREE.WebGLRenderer) {
    const s = gl.getDrawingBufferSize(new THREE.Vector2());
    if (s.equals(this.size)) return;
    this.size.copy(s);
    [this.scene, this.half, this.blur, ...this.bloom].forEach((t) => t?.dispose());
    const w = s.x, h = s.y;
    this.scene = this.target(w, h, true);
    this.half = this.target(w >> 1, h >> 1);
    this.blur = this.target(w >> 1, h >> 1);
    this.bloom = [this.target(w >> 2, h >> 2), this.target(w >> 2, h >> 2), this.target(w >> 3, h >> 3), this.target(w >> 3, h >> 3)];
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    gl.setRenderTarget(to);
    gl.render(this.root, this.cam);
  }

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, p: PostParams, overlay?: THREE.Scene) {
    this.resize(gl);
    const { x: w, y: h } = this.size;
    gl.setRenderTarget(this.scene);
    gl.render(scene, camera);

    // blur radius is given in output pixels of a 1080-wide frame; the blur works on the half-size copy
    const maxR = (p.blur * (w / 1080)) / 2;
    if (maxR > 0.3) {
      const d = this.m.down.uniforms;
      d.tScene.value = this.scene.texture; d.tDepth.value = this.scene.depthTexture; d.texel.value.set(1 / w, 1 / h);
      d.near.value = camera.near; d.far.value = camera.far;
      this.pass(gl, this.m.down, this.half);
      const b = this.m.blur.uniforms;
      b.tHalf.value = this.half.texture; b.texel.value.set(2 / w, 2 / h); b.focus.value = p.focus; b.maxR.value = maxR; b.range.value = p.range;
      this.pass(gl, this.m.blur, this.blur);
    }

    const [a, a2, c, c2] = this.bloom;
    this.m.bright.uniforms.tScene.value = this.scene.texture;
    this.m.bright.uniforms.texel.value.set(1 / w, 1 / h);
    this.pass(gl, this.m.bright, a);
    const g = this.m.gauss.uniforms;
    const gauss = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
      g.tSrc.value = from.texture; g.dir.value.set(x / from.width, y / from.height);
      this.pass(gl, this.m.gauss, to);
    };
    gauss(a, a2, 1, 0); gauss(a2, a, 0, 1);
    gauss(a, c, 1.5, 0); gauss(c, c2, 0, 1.5); gauss(c2, c, 2.5, 0); gauss(c, c2, 0, 2.5);

    const f = this.m.final.uniforms;
    f.tScene.value = this.scene.texture; f.tDepth.value = this.scene.depthTexture; f.tBlur.value = this.blur.texture;
    f.tBloomA.value = a.texture; f.tBloomB.value = c2.texture; f.near.value = camera.near; f.far.value = camera.far;
    f.focus.value = p.focus; f.maxR.value = maxR; f.range.value = p.range; f.bloom.value = p.bloom; f.exposure.value = p.exposure;
    this.pass(gl, this.m.final, null);

    if (overlay) {
      gl.autoClear = false;
      gl.render(overlay, camera);
      gl.autoClear = true;
    }
  }
}
