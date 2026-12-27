// The Lantern Man: very tall and thin, a wide black hat, a long dark coat, pale hands and a green lantern.
// There is nothing under the hat until the lantern light climbs up to it.
import * as THREE from "three";
import { group, rng, clamp } from "./kit";
import { toy, block } from "./look";
import { smokeFaceTex } from "./face";
import { Flow, strand } from "./rig";
import { Lantern, soft } from "./fx";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const PIVOT = 4.5;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const FACE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FACE_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uReveal, uTime, uGlow;
uniform vec3 uLight;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  uv.x += sin(vUv.y * 31.0 + uTime * 2.3) * 0.0035;
  vec4 t = texture2D(uMap, uv);
  float h = uReveal * 1.3 - 0.08;                       // how high the lantern light has climbed
  float lit = 1.0 - smoothstep(h - 0.24, h, vUv.y);
  float band = 1.0 - smoothstep(0.0, 0.07, abs(vUv.y - (h - 0.07)));
  band *= step(0.001, uReveal) * (1.0 - smoothstep(0.85, 1.0, uReveal));
  vec3 col = t.rgb * (0.75 + 0.75 * (1.0 - vUv.y)) * uGlow + uLight * band * 0.45;
  gl_FragColor = vec4(col, t.a * clamp(lit + band * 0.5, 0.0, 1.0));
}`;

export class LanternMan {
  root = new THREE.Group();
  upper: THREE.Group;
  head: THREE.Group;
  armL!: THREE.Group; armR!: THREE.Group; foreL!: THREE.Group; foreR!: THREE.Group; handL!: THREE.Group; handR!: THREE.Group;
  lantern: Lantern;
  private coat: THREE.Group;
  private cape: Flow;
  private faceMat: THREE.ShaderMaterial;
  private fingers: { L: THREE.Group[]; R: THREE.Group[] } = { L: [], R: [] };
  private puffs: THREE.Sprite[] = [];

  constructor(parent: THREE.Object3D) {
    const coatMat = toy("#17131f"), coatDark = toy("#0d0b12"), trim = toy("#26433c"), skin = toy("#b9c6c0"), black = new THREE.MeshBasicMaterial({ color: "#000000" });

    // the coat: one long bell from the shoulders to the ground, with a ragged hem
    this.coat = group(this.root);
    const prof = [[1.7, 0.06], [1.42, 0.55], [1.02, 2.1], [0.74, 3.5], [0.72, 4.3], [0.9, 5.05], [0.98, 5.55], [0.82, 5.95], [0.36, 6.2]].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 36), coatMat);
    body.scale.z = 0.72; body.castShadow = body.receiveShadow = true;
    this.coat.add(body);
    const r = rng(31);
    const hem: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + r() * 0.1, rad = 1.5 + r() * 0.16;
      hem.push(strand(V(Math.sin(a) * rad, 0.62 + r() * 0.25, Math.cos(a) * rad * 0.72), V(Math.sin(a) * 0.3, -1, Math.cos(a) * 0.3), 0.55 + r() * 0.5, 0.16, V(Math.sin(a) * 0.4, 0.1, Math.cos(a) * 0.4), 4, 4, 0.5));
    }
    const hm = new THREE.Mesh(mergeGeometries(hem)!, coatMat); hm.castShadow = true; this.coat.add(hm);
    // front seam and dull buttons
    for (const [y, z] of [[5.3, 0.69], [4.6, 0.55], [3.9, 0.54], [3.2, 0.56], [2.5, 0.66]] as const) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), toy("#7fa596", { emissive: "#0e2a20" }));
      b.position.set(0.07, y, z + 0.03); this.coat.add(b);
    }
    block(this.coat, 0.09, 3.6, 0.04, trim, -0.06, 3.5, 0.6, 0.02, false);

    // everything above the waist, which can bow and sink
    this.upper = group(this.root, 0, PIVOT, 0);
    const capeProf = [[1.62, 0.3], [1.42, 0.8], [1.06, 1.45], [0.62, 1.78], [0.42, 1.92]].map(([x, y]) => new THREE.Vector2(x, y));
    const mantle = new THREE.Mesh(new THREE.LatheGeometry(capeProf, 36), toy("#100d17", { side: THREE.DoubleSide }));
    mantle.scale.z = 0.74; mantle.castShadow = true; this.upper.add(mantle);
    const mrim = new THREE.Mesh(new THREE.TorusGeometry(1.61, 0.06, 8, 48), trim);
    mrim.rotation.x = Math.PI / 2; mrim.scale.set(1, 0.74, 1); mrim.position.y = 0.3; this.upper.add(mrim);
    // high collar
    for (const s of [-1, 1]) {
      const c = block(this.upper, 0.16, 1.05, 0.95, coatDark, s * 0.66, 2.18, 0.0, 0.07);
      c.rotation.z = -s * 0.28; c.rotation.y = s * 0.35;
    }
    block(this.upper, 1.2, 1.0, 0.16, coatDark, 0, 2.15, -0.55, 0.07);
    const cape = group(this.upper, 0, 1.4, -0.7);
    this.cape = new Flow(cape, 1.8, 3.0, 5.4, "#0f0c15", 14);

    // head: a hollow of black, the face plane in front of it, and the hat
    this.head = group(this.upper, 0, 2.3, 0.05);
    const hollow = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 20), black);
    hollow.scale.set(0.98, 1.06, 0.95); this.head.add(hollow);
    this.faceMat = new THREE.ShaderMaterial({
      vertexShader: FACE_VERT, fragmentShader: FACE_FRAG, transparent: true, depthWrite: false,
      uniforms: { uMap: { value: smokeFaceTex("smile") }, uReveal: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 1.3 }, uLight: { value: new THREE.Color("#5dffb4") } },
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.34), this.faceMat);
    face.position.set(0, -0.03, 0.66); face.renderOrder = 6; this.head.add(face);
    const hat = group(this.head, 0, 0.5, -0.02);
    const brimGeo = new THREE.CylinderGeometry(1.05, 2.15, 0.26, 48, 2, false);
    const p = brimGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rad = Math.hypot(x, z), a = Math.atan2(x, z);
      if (rad > 1.4) p.setY(i, p.getY(i) - (rad - 1.4) * (0.12 + 0.08 * Math.sin(a * 3 + 1)));
    }
    brimGeo.computeVertexNormals();
    const brim = new THREE.Mesh(brimGeo, toy("#0b090f")); brim.castShadow = true; hat.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.86, 1.25, 32), toy("#0e0b13"));
    crown.position.y = 0.66; crown.castShadow = true; hat.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.835, 0.865, 0.2, 32), trim);
    band.position.y = 0.2; hat.add(band);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.69, 0.68, 0.08, 32), coatDark);
    top.position.y = 1.31; hat.add(top);

    // long arms and longer fingers
    const arm = (side: number, key: "L" | "R") => {
      const shoulder = group(this.upper, side * 1.04, 0.98, 0);
      const ua = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 1.8, 14), coatMat);
      ua.position.y = -0.86; ua.castShadow = true; shoulder.add(ua);
      const elbow = group(shoulder, 0, -1.7, 0);
      const fa = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.46, 1.6, 14), coatMat);
      fa.position.y = -0.74; fa.castShadow = true; elbow.add(fa);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 8, 24), trim);
      cuff.rotation.x = Math.PI / 2; cuff.position.y = -1.54; elbow.add(cuff);
      const hand = group(elbow, 0, -1.72, 0);
      block(hand, 0.34, 0.42, 0.17, skin, 0, -0.08, 0, 0.08);
      for (let i = 0; i < 4; i++) {
        const f = group(hand, -0.12 + i * 0.083, -0.27, 0.02);
        block(f, 0.07, 0.38, 0.08, skin, 0, -0.17, 0, 0.032);
        const tip = group(f, 0, -0.35, 0);
        block(tip, 0.058, 0.32, 0.066, skin, 0, -0.14, 0, 0.028);
        this.fingers[key].push(f, tip);
      }
      const thumb = group(hand, -side * 0.2, -0.04, 0.08);
      block(thumb, 0.09, 0.36, 0.09, skin, 0, -0.15, 0, 0.04);
      thumb.rotation.z = -side * 0.55;
      return { shoulder, elbow, hand };
    };
    const l = arm(-1, "L"), rr = arm(1, "R");
    this.armL = l.shoulder; this.foreL = l.elbow; this.handL = l.hand;
    this.armR = rr.shoulder; this.foreR = rr.elbow; this.handR = rr.hand;

    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: "#06050a", transparent: true, opacity: 0.6, depthWrite: false }));
      this.root.add(s); this.puffs.push(s);
    }
    parent.add(this.root);
    this.lantern = new Lantern(parent);
    this.lantern.root.scale.setScalar(0.9);
  }

  reset() {
    this.root.visible = false;
    this.lantern.root.visible = false;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(1);
    this.coat.scale.set(1, 1, 1);
    this.upper.position.set(0, PIVOT, 0);
    this.upper.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    for (const g of [this.armL, this.armR, this.foreL, this.foreR, this.handL, this.handR]) g.rotation.set(0, 0, 0);
    this.armL.rotation.z = -0.16;
    this.armR.rotation.z = 0.16;
    this.curl("L", 0.25);
    this.curl("R", 0.25);
    this.face(0);
  }

  show(x: number, z: number, ry = 0, y = 0) {
    this.root.visible = true;
    this.root.position.set(x, y, z);
    this.root.rotation.y = ry;
    return this;
  }

  curl(which: "L" | "R", c: number) {
    const f = this.fingers[which];
    for (let i = 0; i < 4; i++) {
      f[i * 2].rotation.x = -c * (0.8 + i * 0.06);
      f[i * 2 + 1].rotation.x = -c * 0.9;
      f[i * 2].rotation.z = (i - 1.5) * 0.07 * (1 - clamp(c));
    }
    return this;
  }

  /** Sink to one knee: k from 0 to 1. */
  kneel(k: number) {
    this.coat.scale.y = 1 - 0.36 * k;
    this.coat.scale.x = 1 + 0.12 * k;
    this.upper.position.y = PIVOT - 2.3 * k;
    this.upper.position.z = 0.5 * k;
    this.upper.rotation.x = 0.22 * k;
    return this;
  }

  /** reveal 0: only black under the hat. 1: the face, fully lit. */
  face(reveal: number, mouth: "smile" | "open" | "grin" = "smile", open = 0) {
    this.faceMat.uniforms.uReveal.value = clamp(reveal);
    this.faceMat.uniforms.uMap.value = smokeFaceTex(mouth, open);
    return this;
  }

  /** Cloth, smoke, and the lantern hanging from a hand. Call after posing. */
  animate(t: number, o: { power?: number; hand?: "L" | "R" | "none"; wind?: number } = {}) {
    this.faceMat.uniforms.uTime.value = t;
    const wind = o.wind ?? 0.2;
    this.cape.update(t * 0.8, wind, 0.03, 0.06 + wind * 0.2, 1.3);
    this.puffs.forEach((p, i) => {
      const k = (t * (0.16 + (i % 4) * 0.035) + i * 0.137) % 1;
      const a = i * 2.4 + t * 0.35;
      p.position.set(Math.sin(a) * (1.4 + k * 0.9), 0.15 + k * 1.7, Math.cos(a) * (1.1 + k * 0.7));
      p.scale.setScalar(0.9 + k * 1.6);
      (p.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * 0.55;
    });
    const hand = o.hand ?? "R";
    if (hand !== "none") {
      this.root.updateWorldMatrix(true, true);
      const h = (hand === "R" ? this.handR : this.handL).localToWorld(new THREE.Vector3(0, -0.3, 0.05));
      this.lantern.root.visible = true;
      this.lantern.root.position.set(h.x, h.y - 1.42 * 0.9 * this.root.scale.x, h.z);
      this.lantern.root.scale.setScalar(0.9 * this.root.scale.x);
      this.lantern.root.rotation.set(Math.sin(t * 1.9) * 0.04, this.root.rotation.y, Math.sin(t * 2.3 + 1) * 0.06);
    }
    this.lantern.update(t, o.power ?? 1);
    return this;
  }

  /** Where the lantern's flame is. */
  lamp() { return this.lantern.root.position.clone(); }
  headPos() { this.root.updateWorldMatrix(true, true); return this.head.localToWorld(new THREE.Vector3(0, 0, 0)); }
}
