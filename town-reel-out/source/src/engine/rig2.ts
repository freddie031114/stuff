// Original blocky townspeople with elbows and knees, stitched clothes and drawn faces. Posed per frame.
import * as THREE from "three";
import { group, canvasTex, rng, clamp, ball, cyl, cone } from "./kit";
import { toy, cloth, block, blob } from "./look";
import { faceTex, Mood, FaceOpts } from "./face2";

export type Outfit = "hoodie" | "puffer" | "cardigan" | "coat" | "labcoat" | "sweater";
export type Hair = "crop" | "curly" | "long" | "bun" | "waves" | "ring" | "swoop" | "pigtails" | "none";
export type Look2 = {
  skin?: string; hair?: string; hairStyle?: Hair;
  hat?: "beanie" | "beret" | "party" | "top" | "earmuffs"; hatColor?: string; pom?: string;
  outfit: Outfit; top: string; sleeve?: string; inner?: string; accent?: string; pants: string; shoes?: string; sole?: string;
  glasses?: "round" | "square"; frame?: string; mustache?: string; brow?: string; scarf?: string;
  emblem?: boolean; lashes?: boolean; size?: number; head?: number;
};

export const SKIN = ["#f6cba4", "#e9b48a", "#c68a5c", "#95623f", "#fbd9bd", "#ad7550"];

export const darken = (hex: string, amt: number) => {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, h.s, clamp(h.l - amt), THREE.SRGBColorSpace);
  return "#" + c.getHexString(THREE.SRGBColorSpace);
};

const HEAD_W = 1.5, HEAD_H = 1.38, HEAD_D = 1.38, FACE_Y = 0.77;

let bellEmblem: THREE.CanvasTexture | undefined;
function emblemTex() {
  bellEmblem ??= canvasTex(256, 256, (g) => {
    g.fillStyle = "#fdf6e3";
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e0a52c";
    g.beginPath();
    g.moveTo(58, 178); g.quadraticCurveTo(88, 160, 84, 116);
    g.quadraticCurveTo(86, 56, 128, 54); g.quadraticCurveTo(170, 56, 172, 116);
    g.quadraticCurveTo(168, 160, 198, 178); g.closePath(); g.fill();
    g.beginPath(); g.arc(128, 190, 20, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(128, 48, 13, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.beginPath(); g.ellipse(106, 100, 9, 30, 0.25, 0, Math.PI * 2); g.fill();
  });
  return bellEmblem;
}

export class Person {
  root = new THREE.Group();
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL!: THREE.Group; armR!: THREE.Group; foreL!: THREE.Group; foreR!: THREE.Group;
  handL!: THREE.Group; handR!: THREE.Group; palmL!: THREE.Mesh; palmR!: THREE.Mesh;
  legL!: THREE.Group; legR!: THREE.Group; shinL!: THREE.Group; shinR!: THREE.Group;
  hat: THREE.Group;
  shadow: THREE.Mesh;
  faceMat: THREE.MeshBasicMaterial;
  /** Named attachments, hidden again at the start of every frame. */
  extra: Record<string, THREE.Object3D> = {};
  size: number;
  phase: number;
  private headScale: number;

  constructor(public look: Look2, parent?: THREE.Object3D, seed = 1) {
    const skin = look.skin ?? SKIN[0];
    this.size = look.size ?? 1;
    this.headScale = look.head ?? 1;
    this.phase = rng(seed * 7 + 3)() * 6;
    this.root.scale.setScalar(this.size);
    this.shadow = blob(this.root, 1.55);
    this.body = group(this.root);
    this.buildLegs();
    this.torso = group(this.body, 0, 2.0, 0);
    this.buildTorso();
    this.buildArms(skin);
    this.head = group(this.torso, 0, 1.9, 0);
    this.head.scale.setScalar(this.headScale);
    cyl(this.head, 0.26, 0.26, 0.24, toy(skin), 0, 0.06, 0, 16);
    block(this.head, HEAD_W, HEAD_H, HEAD_D, toy(skin), 0, FACE_Y, 0, 0.44);
    for (const x of [-1, 1]) block(this.head, 0.16, 0.34, 0.26, toy(skin), x * (HEAD_W / 2 + 0.02), FACE_Y - 0.06, -0.02, 0.08);
    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTex("neutral", { brow: look.brow, lashes: look.lashes }), transparent: true, depthWrite: false, fog: true, color: "#f4eeea" });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.36), this.faceMat);
    face.position.set(0, FACE_Y - 0.02, HEAD_D / 2 + 0.012);
    face.renderOrder = 2;
    this.head.add(face);
    this.hat = group(this.head);
    this.buildHair();
    this.buildHat();
    this.buildFaceWear();
    parent?.add(this.root);
  }

  private buildLegs() {
    const { pants, shoes = "#2b2e3a", sole = "#f2efe8" } = this.look;
    const leg = (x: number) => {
      const hip = group(this.body, x, 2.0, 0);
      block(hip, 0.9, 1.04, 0.92, cloth(pants), 0, -0.47, 0, 0.16);
      const knee = group(hip, 0, -0.98, 0);
      block(knee, 0.86, 0.82, 0.88, cloth(pants), 0, -0.36, 0, 0.16);
      block(knee, 0.98, 0.3, 1.14, toy(shoes), 0, -0.8, 0.08, 0.13);
      block(knee, 1.02, 0.14, 1.18, toy(sole), 0, -0.95, 0.08, 0.06);
      return [hip, knee] as const;
    };
    [this.legL, this.shinL] = leg(-0.48);
    [this.legR, this.shinR] = leg(0.48);
  }

  private buildTorso() {
    const L = this.look, t = this.torso, main = cloth(L.top);
    const accent = L.accent ?? darken(L.top, 0.12);
    if (L.outfit === "puffer") {
      for (let i = 0; i < 4; i++) block(t, 2.04 - (i === 0 ? 0.06 : 0), 0.52, 1.18, main, 0, 0.26 + i * 0.48, 0, 0.24);
      block(t, 0.09, 1.86, 0.06, toy(accent), 0, 0.98, 0.6, 0.03);
      block(t, 0.16, 0.2, 0.08, toy("#e8c35a"), 0, 1.72, 0.63, 0.04);
      block(t, 1.24, 0.36, 1.1, main, 0, 2.02, -0.02, 0.17);
    } else {
      block(t, 1.94, 1.94, 1.06, main, 0, 0.98, 0, 0.24);
    }
    if (L.outfit === "hoodie") {
      block(t, 1.2, 0.56, 0.12, cloth(darken(L.top, 0.07)), 0, 0.46, 0.53, 0.07);
      block(t, 1.5, 0.52, 0.56, main, 0, 1.82, -0.5, 0.24);
      block(t, 1.96, 0.22, 1.08, cloth(darken(L.top, 0.1)), 0, 0.12, 0, 0.09);
      for (const x of [-0.2, 0.2]) {
        block(t, 0.08, 0.62, 0.06, toy("#f6f2ea"), x, 1.5, 0.56, 0.03);
        block(t, 0.13, 0.15, 0.09, toy("#e8c35a"), x, 1.14, 0.57, 0.04);
      }
    } else if (L.outfit === "cardigan") {
      const inner = L.inner ?? "#e9e4da";
      const shape = new THREE.Shape();
      shape.moveTo(-0.46, 0.62); shape.lineTo(0.46, 0.62); shape.lineTo(0, -0.62); shape.closePath();
      const v = new THREE.Mesh(new THREE.ShapeGeometry(shape), toy(inner, { rim: false }));
      v.position.set(0, 1.3, 0.536);
      t.add(v);
      for (const s of [-1, 1]) {
        const lapel = block(t, 0.16, 1.34, 0.07, cloth(accent), s * 0.25, 1.32, 0.545, 0.03);
        lapel.rotation.z = -s * 0.36;
      }
      for (const y of [0.66, 0.4, 0.14]) ball(t, 0.075, toy("#5b3a22"), 0, y, 0.56, 10);
      for (const x of [-0.55, 0.55]) block(t, 0.5, 0.1, 0.06, cloth(accent), x, 0.52, 0.55, 0.03);
    } else if (L.outfit === "coat") {
      block(t, 2.0, 0.78, 1.14, main, 0, -0.22, 0, 0.16);
      block(t, 0.1, 2.5, 0.06, toy(accent), 0, 0.72, 0.585, 0.03);
      for (const y of [1.5, 1.05, 0.6, 0.15]) for (const x of [-0.24, 0.24]) ball(t, 0.085, toy("#f3d06a"), x, y, 0.57, 10);
      for (const s of [-1, 1]) {
        const c = block(t, 0.62, 0.34, 0.2, cloth(L.inner ?? "#f4efe6"), s * 0.42, 1.86, 0.5, 0.09);
        c.rotation.z = s * 0.34;
      }
    } else if (L.outfit === "labcoat") {
      block(t, 1.99, 0.7, 1.12, main, 0, -0.18, 0, 0.14);
      const inner = L.inner ?? "#2bb3a3";
      block(t, 0.62, 2.2, 0.05, cloth(inner), 0, 0.8, 0.545, 0.02);
      for (const s of [-1, 1]) {
        const lapel = block(t, 0.3, 1.2, 0.08, toy("#ffffff"), s * 0.45, 1.36, 0.56, 0.04);
        lapel.rotation.z = -s * 0.24;
      }
      block(t, 0.46, 0.36, 0.06, toy("#e6ebf0"), 0.62, 0.7, 0.56, 0.03);
      block(t, 0.07, 0.34, 0.07, toy("#e0453f"), 0.52, 0.94, 0.58, 0.02);
      block(t, 0.07, 0.34, 0.07, toy("#3f6fd1"), 0.68, 0.94, 0.58, 0.02);
    } else if (L.outfit === "sweater") {
      block(t, 1.98, 0.24, 1.1, cloth(accent), 0, 0.13, 0, 0.09);
      block(t, 1.0, 0.2, 0.94, cloth(accent), 0, 1.93, 0, 0.09);
      block(t, 1.96, 0.16, 1.08, toy(L.inner ?? "#f4efe6"), 0, 1.16, 0, 0.05);
      block(t, 1.96, 0.1, 1.08, toy(L.inner ?? "#f4efe6"), 0, 0.9, 0, 0.04);
    }
    if (L.emblem) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82), new THREE.MeshLambertMaterial({ map: emblemTex(), transparent: true }));
      e.position.set(0, 1.14, 0.545);
      t.add(e);
    }
    if (L.scarf) {
      block(t, 1.34, 0.4, 1.22, cloth(L.scarf), 0, 1.96, 0.02, 0.18);
      const tail = block(t, 0.42, 1.05, 0.14, cloth(L.scarf), 0.34, 1.36, 0.66, 0.07);
      tail.rotation.z = 0.08;
    }
  }

  private buildArms(skin: string) {
    const L = this.look, sleeve = cloth(L.sleeve ?? L.top), cuff = cloth(darken(L.sleeve ?? L.top, 0.1));
    const fat = L.outfit === "puffer" ? 1.14 : 1;
    const arm = (side: number) => {
      const shoulder = group(this.torso, side * (1.4 + (fat - 1) * 0.5), 1.66, 0);
      block(shoulder, 0.82 * fat, 1.02, 0.9 * fat, sleeve, 0, -0.3, 0, 0.26);
      const elbow = group(shoulder, 0, -0.72, 0);
      block(elbow, 0.78 * fat, 0.82, 0.84 * fat, sleeve, 0, -0.3, 0, 0.24);
      block(elbow, 0.82 * fat, 0.2, 0.88 * fat, cuff, 0, -0.66, 0, 0.08);
      const hand = group(elbow, 0, -0.98, 0.02);
      const palm = block(hand, 0.62, 0.54, 0.68, toy(skin), 0, 0.02, 0, 0.2);
      const thumb = block(hand, 0.2, 0.34, 0.24, toy(skin), -side * 0.34, 0.06, 0.2, 0.09);
      thumb.rotation.z = -side * 0.3;
      return { shoulder, elbow, hand, palm };
    };
    const l = arm(-1), r = arm(1);
    this.armL = l.shoulder; this.foreL = l.elbow; this.handL = l.hand; this.palmL = l.palm;
    this.armR = r.shoulder; this.foreR = r.elbow; this.handR = r.hand; this.palmR = r.palm;
  }

  private buildHair() {
    const { hairStyle = "crop", hair = "#4a2f22", hat } = this.look;
    if (hairStyle === "none") return;
    const h = this.head, m = toy(hair), top = FACE_Y + HEAD_H / 2;
    const covered = hat === "beanie" || hat === "top";
    if (hairStyle === "ring") {
      // bald on top, a soft white ring round the back and sides
      const r = rng(17);
      for (let i = 0; i < 26; i++) {
        const a = -0.15 + (i / 25) * (Math.PI + 0.3);
        ball(h, 0.21 + r() * 0.07, m, Math.cos(a) * 0.73, FACE_Y + 0.02 + r() * 0.24, -Math.sin(a) * 0.66 - 0.04, 9);
      }
      return;
    }
    // back and sides
    block(h, HEAD_W + 0.1, 0.96, 0.4, m, 0, FACE_Y + 0.24, -HEAD_D / 2 + 0.12, 0.19);
    for (const x of [-1, 1]) block(h, 0.16, 0.62, 0.86, m, x * (HEAD_W / 2 + 0.01), FACE_Y + 0.34, -0.2, 0.07);
    if (!covered && hairStyle !== "curly") block(h, HEAD_W + 0.1, 0.34, HEAD_D + 0.08, m, 0, top - 0.04, -0.03, 0.17);
    if (hairStyle === "curly") {
      const r = rng(29);
      for (let i = 0; i < 46; i++) {
        const u = r() * Math.PI * 2, v = Math.pow(r(), 0.7);
        const x = Math.cos(u) * 0.78 * v, z = Math.sin(u) * 0.7 * v - 0.08;
        if (covered) { if (z > -0.3) continue; ball(h, 0.2, m, x, FACE_Y + 0.3 + r() * 0.3, z - 0.1, 8); }
        else ball(h, 0.21 + r() * 0.08, m, x, top + 0.14 - v * 0.2 + r() * 0.1, z, 8);
      }
      if (!covered) for (const x of [-0.48, -0.16, 0.18, 0.5]) ball(h, 0.2, m, x, top - 0.04, HEAD_D / 2 - 0.12, 8);
    } else if (hairStyle === "long") {
      block(h, HEAD_W + 0.18, 1.7, 0.4, m, 0, FACE_Y - 0.2, -HEAD_D / 2 + 0.06, 0.19);
      for (const x of [-1, 1]) block(h, 0.26, 1.36, 0.86, m, x * (HEAD_W / 2 + 0.04), FACE_Y - 0.02, -0.14, 0.12);
      if (!covered) block(h, HEAD_W - 0.1, 0.24, 0.3, m, 0, top - 0.13, HEAD_D / 2 - 0.1, 0.1);
    } else if (hairStyle === "waves") {
      const r = rng(41);
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) ball(h, 0.26 + r() * 0.05, m, s * (0.76 + r() * 0.08), FACE_Y + 0.55 - i * 0.2, -0.2 - (i % 2) * 0.14, 9);
      for (let i = 0; i < 6; i++) ball(h, 0.3, m, -0.6 + i * 0.24, FACE_Y - 0.35 + (i % 2) * 0.16, -0.66, 9);
      if (!covered) { const f = block(h, 1.0, 0.3, 0.34, m, -0.2, top - 0.08, HEAD_D / 2 - 0.14, 0.14); f.rotation.z = -0.14; }
    } else if (hairStyle === "swoop") {
      if (!covered) {
        const f = block(h, 1.36, 0.46, 0.66, m, 0.1, top + 0.1, 0.34, 0.22);
        f.rotation.z = -0.15;
        block(h, 0.42, 0.36, 0.42, m, -0.58, top - 0.04, 0.5, 0.16);
      }
    } else if (hairStyle === "bun") {
      ball(h, 0.46, m, 0, top + 0.28, -0.34, 14);
      if (!covered) block(h, HEAD_W - 0.14, 0.2, 0.26, m, 0, top - 0.1, HEAD_D / 2 - 0.12, 0.09);
    } else if (hairStyle === "pigtails") {
      if (!covered) block(h, HEAD_W - 0.14, 0.22, 0.26, m, 0, top - 0.11, HEAD_D / 2 - 0.12, 0.09);
      for (const x of [-1, 1]) {
        ball(h, 0.36, m, x * 1.0, FACE_Y + 0.3, -0.16, 12);
        const c = cone(h, 0.29, 0.82, m, x * 1.12, FACE_Y - 0.24, -0.16, 10);
        c.rotation.z = Math.PI + x * 0.22;
        ball(h, 0.13, toy("#ff7aa8"), x * 0.8, FACE_Y + 0.38, 0.02, 10);
      }
    } else if (!covered) {
      block(h, HEAD_W - 0.2, 0.2, 0.28, m, 0, top - 0.09, HEAD_D / 2 - 0.13, 0.09);
    }
  }

  private buildHat() {
    const { hat, hatColor = "#f2b72d", pom } = this.look;
    if (!hat) return;
    const g = this.hat, top = FACE_Y + HEAD_H / 2;
    if (hat === "beanie") {
      block(g, HEAD_W + 0.16, 0.66, HEAD_D + 0.16, cloth(hatColor), 0, top + 0.02, -0.02, 0.32);
      block(g, HEAD_W + 0.24, 0.26, HEAD_D + 0.24, cloth(darken(hatColor, 0.1)), 0, top - 0.2, -0.02, 0.11);
      const r = rng(5);
      const c = toy(pom ?? "#fbf7ee");
      for (let i = 0; i < 22; i++) ball(g, 0.15, c, (r() - 0.5) * 0.36, top + 0.56 + (r() - 0.5) * 0.3, (r() - 0.5) * 0.36, 8);
    } else if (hat === "beret") {
      const b = group(g, -0.08, top + 0.04, -0.04);
      b.rotation.z = 0.2;
      const disk = ball(b, 0.9, cloth(hatColor), 0, 0.08, 0, 22);
      disk.scale.set(1, 0.3, 1);
      cyl(b, 0.66, 0.7, 0.14, cloth(darken(hatColor, 0.08)), 0, -0.05, 0, 24);
      cyl(b, 0.05, 0.05, 0.2, cloth(hatColor), 0, 0.38, 0, 8);
    } else if (hat === "party") {
      const c = cone(g, 0.46, 1.0, toy(hatColor), 0, top + 0.44, 0, 20);
      c.rotation.z = -0.07;
      ball(g, 0.16, toy(pom ?? "#fbf7ee"), 0.04, top + 0.98, 0, 10);
      cyl(g, 0.48, 0.48, 0.09, toy("#ffd54a"), 0, top + 0.01, 0, 20);
    } else if (hat === "top") {
      cyl(g, 0.62, 0.66, 1.1, toy(hatColor), 0, top + 0.56, 0, 24);
      cyl(g, 1.05, 1.05, 0.11, toy(hatColor), 0, top + 0.04, 0, 30);
      cyl(g, 0.68, 0.68, 0.2, toy(pom ?? "#e9b949"), 0, top + 0.2, 0, 24);
    } else if (hat === "earmuffs") {
      for (const x of [-1, 1]) ball(g, 0.34, toy(hatColor), x * (HEAD_W / 2 + 0.08), FACE_Y, 0, 14);
      const band = new THREE.Mesh(new THREE.TorusGeometry(HEAD_W / 2 + 0.1, 0.07, 8, 28, Math.PI), toy(darken(hatColor, 0.15)));
      band.position.set(0, FACE_Y + 0.04, 0);
      g.add(band);
    }
  }

  private buildFaceWear() {
    const { glasses, frame = "#3b2c20", mustache } = this.look;
    const z = HEAD_D / 2 + 0.05;
    if (glasses === "round") {
      for (const x of [-0.3, 0.3]) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.032, 8, 28), toy(frame));
        r.position.set(x, FACE_Y + 0.02, z);
        this.head.add(r);
      }
      block(this.head, 0.17, 0.045, 0.04, toy(frame), 0, FACE_Y + 0.08, z, 0.015);
      for (const x of [-1, 1]) block(this.head, 0.26, 0.05, 0.04, toy(frame), x * 0.62, FACE_Y + 0.06, z - 0.04, 0.015);
    } else if (glasses === "square") {
      for (const x of [-0.31, 0.31]) {
        block(this.head, 0.46, 0.05, 0.05, toy(frame), x, FACE_Y + 0.2, z, 0.02);
        block(this.head, 0.46, 0.05, 0.05, toy(frame), x, FACE_Y - 0.16, z, 0.02);
        for (const e of [-0.22, 0.22]) block(this.head, 0.05, 0.4, 0.05, toy(frame), x + e, FACE_Y + 0.02, z, 0.02);
      }
      block(this.head, 0.18, 0.05, 0.05, toy(frame), 0, FACE_Y + 0.1, z, 0.02);
    }
    if (mustache) {
      for (const s of [-1, 1]) {
        const m = block(this.head, 0.36, 0.16, 0.14, toy(mustache), s * 0.16, FACE_Y - 0.2, z - 0.01, 0.075);
        m.rotation.z = -s * 0.24;
        ball(this.head, 0.085, toy(mustache), s * 0.34, FACE_Y - 0.25, z - 0.03, 8);
      }
    }
  }

  /** Back to standing. Called every frame before the shot poses anyone. */
  reset() {
    this.root.visible = false;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(this.size);
    for (const g of [this.body, this.torso, this.head, this.armL, this.armR, this.foreL, this.foreR, this.handL, this.handR, this.legL, this.legR, this.shinL, this.shinR]) g.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.body.scale.set(1, 1, 1);
    for (const g of [this.armL, this.armR, this.handL, this.handR, this.legL, this.legR, this.shinL, this.shinR]) g.scale.set(1, 1, 1);
    this.hat.position.set(0, 0, 0);
    this.torso.position.set(0, 2.0, 0);
    this.head.position.set(0, 1.9, 0);
    this.head.scale.setScalar(this.headScale);
    this.legL.position.set(-0.48, 2.0, 0);
    this.legR.position.set(0.48, 2.0, 0);
    this.armL.rotation.z = -0.05;
    this.armR.rotation.z = 0.05;
    this.hat.visible = true;
    this.shadow.visible = true;
    this.palmL.visible = this.palmR.visible = true;
    for (const k in this.extra) {
      const x = this.extra[k];
      x.visible = false;
      if (x.userData.base) { x.position.fromArray(x.userData.base); x.rotation.set(...(x.userData.rot as [number, number, number])); }
      x.scale.setScalar(1);
    }
    this.face("neutral");
  }

  show(x: number, z: number, ry = 0, y = 0) {
    this.root.visible = true;
    this.root.position.set(x, y, z);
    this.root.rotation.y = ry;
    this.shadow.visible = y < 0.3;
    return this;
  }

  face(mood: Mood, o: FaceOpts & { t?: number } = {}) {
    const blink = o.blink ?? (o.t !== undefined && (o.t + this.phase) % 3.3 < 0.12);
    this.faceMat.map = faceTex(mood, { ...o, blink, brow: this.look.brow, lashes: this.look.lashes });
    return this;
  }

  use(name: string) {
    const x = this.extra[name];
    if (x) x.visible = true;
    return this;
  }

  /** World position of a point above the head. */
  top(y = 2.2) {
    this.root.updateWorldMatrix(true, true);
    return this.head.localToWorld(new THREE.Vector3(0, y, 0));
  }
  hand(which: "L" | "R" = "R") {
    this.root.updateWorldMatrix(true, true);
    return (which === "L" ? this.handL : this.handR).getWorldPosition(new THREE.Vector3());
  }
}
