// Hand props and gag objects: mittens, pizza, violin with flowers, cane, dumbbell, lollipop, bricks.
import * as THREE from "three";
import { group, rng, ball, cyl, cone, canvasTex } from "./kit";
import { toy, cloth, block, paint } from "./look";

/** Grandpa's ringing glove: a big red mitten with a knitted white cuff. Fingers point down -y. */
export function mitten(parent: THREE.Object3D, side: number, s = 1) {
  const g = group(parent);
  g.scale.setScalar(s);
  const red = cloth("#d8342c"), cuff = cloth("#f3ead8");
  block(g, 0.92, 0.9, 0.86, red, 0, -0.14, 0, 0.36);
  const thumb = block(g, 0.34, 0.54, 0.36, red, -side * 0.5, 0.02, 0.2, 0.16);
  thumb.rotation.z = -side * 0.42;
  block(g, 1.0, 0.34, 0.94, cuff, 0, 0.4, 0, 0.12);
  block(g, 0.5, 0.14, 0.05, toy("#f2c14e"), 0, -0.12, 0.44, 0.04);
  return g;
}

/** A brick where a hand should be. */
export function brickHand(parent: THREE.Object3D, s = 1) {
  const g = group(parent);
  g.scale.setScalar(s);
  const red = paint(256, 128, (c, w, h) => {
    c.fillStyle = "#b4492f"; c.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 700; i++) { c.fillStyle = r() > 0.5 ? "rgba(255,180,140,0.25)" : "rgba(90,25,15,0.3)"; c.fillRect(r() * w, r() * h, 3, 3); }
    c.strokeStyle = "rgba(245,225,205,0.9)"; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8);
  });
  block(g, 1.24, 0.74, 0.86, red, 0, -0.14, 0.02, 0.05);
  return g;
}

export function pizzaTex() {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = "#e0a057"; g.beginPath(); g.arc(256, 256, 252, 0, 7); g.fill();
    g.fillStyle = "#c8432c"; g.beginPath(); g.arc(256, 256, 214, 0, 7); g.fill();
    g.fillStyle = "#ffd766"; g.beginPath(); g.arc(256, 256, 202, 0, 7); g.fill();
    const r = rng(12);
    for (let i = 0; i < 90; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,240,170,0.8)" : "rgba(230,150,40,0.55)"; g.beginPath(); g.arc(256 + (r() - 0.5) * 340, 256 + (r() - 0.5) * 340, 6 + r() * 18, 0, 7); g.fill(); }
  });
}
export function pepperoni(parent: THREE.Object3D, x: number, y: number, z: number, r = 0.2) {
  const m = cyl(parent, r, r, 0.08, toy("#c23a2a", { emissive: "#2a0500" }), x, y, z, 20);
  m.rotation.x = Math.PI / 2;
  ball(parent, r * 0.16, toy("#e8735c"), x - r * 0.35, y + r * 0.3, z + 0.05, 8, false);
  return m;
}
/** A whole pizza facing +z, with six pepperoni set out as a six-pack. */
export function pizzaAbs(parent: THREE.Object3D) {
  const g = group(parent);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.98, 40), toy("#ffffff", { map: pizzaTex(), rim: false, emissive: "#2a1c00" }));
  g.add(disc);
  const crust = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.12, 10, 44), toy("#d8964e"));
  g.add(crust);
  for (const x of [-0.29, 0.29]) for (const y of [0.45, 0, -0.45]) pepperoni(g, x, y, 0.06, 0.21);
  return g;
}
export function pizzaSlice(parent: THREE.Object3D, s = 1) {
  const g = group(parent);
  g.scale.setScalar(s);
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.75); sh.lineTo(0.48, 0.45); sh.quadraticCurveTo(0, 0.62, -0.48, 0.45); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  g.add(new THREE.Mesh(geo, toy("#ffd461", { emissive: "#3a2600" })));
  const crust = cyl(g, 0.12, 0.12, 1.0, toy("#d8964e"), 0, 0.53, 0.06, 10);
  crust.rotation.z = Math.PI / 2;
  pepperoni(g, -0.1, 0.18, 0.15, 0.13); pepperoni(g, 0.14, 0.08, 0.15, 0.11); pepperoni(g, 0.0, -0.24, 0.15, 0.11);
  return g;
}
export function pizzaBox(parent: THREE.Object3D, x: number, y: number, z: number, open = false) {
  const g = group(parent, x, y, z);
  const card = toy("#d9b27c");
  block(g, 2.2, 0.22, 2.2, card, 0, 0.11, 0, 0.04);
  const lid = group(g, 0, 0.22, -1.1);
  block(lid, 2.2, 0.08, 2.2, card, 0, 0.04, 1.1, 0.03);
  if (open) {
    lid.rotation.x = -1.9;
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.98, 32), toy("#ffffff", { map: pizzaTex(), rim: false }));
    d.rotation.x = -Math.PI / 2; d.position.y = 0.24; g.add(d);
  }
  return g;
}

export function flower(parent: THREE.Object3D, x: number, y: number, z: number, h: number, color: string, lean = 0) {
  const g = group(parent, x, y, z);
  g.rotation.z = lean;
  cyl(g, 0.035, 0.045, h, toy("#3f8a4a"), 0, h / 2, 0, 6);
  const leaf = ball(g, 0.14, toy("#4fa05a"), 0.12, h * 0.45, 0, 8);
  leaf.scale.set(1.3, 0.4, 0.8);
  const head = group(g, 0, h, 0);
  head.rotation.x = 0.55;
  const petal = toy(color, { emissive: color, ei: 0.16 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = ball(head, 0.14, petal, Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0, 8);
    p.scale.z = 0.45;
  }
  ball(head, 0.11, toy("#ffd23f", { emissive: "#5a4000" }), 0, 0, 0.05, 10);
  return g;
}

/** A violin lying face to +z, body about 2.6 tall, neck pointing up. */
export function violin(parent: THREE.Object3D) {
  const g = group(parent);
  const s = new THREE.Shape();
  s.moveTo(0, 0.95);
  s.bezierCurveTo(0.55, 0.98, 0.78, 0.62, 0.66, 0.3);
  s.bezierCurveTo(0.6, 0.14, 0.34, 0.14, 0.34, -0.06);
  s.bezierCurveTo(0.34, -0.26, 0.62, -0.26, 0.76, -0.42);
  s.bezierCurveTo(1.06, -0.86, 0.66, -1.34, 0, -1.34);
  s.bezierCurveTo(-0.66, -1.34, -1.06, -0.86, -0.76, -0.42);
  s.bezierCurveTo(-0.62, -0.26, -0.34, -0.26, -0.34, -0.06);
  s.bezierCurveTo(-0.34, 0.14, -0.6, 0.14, -0.66, 0.3);
  s.bezierCurveTo(-0.78, 0.62, -0.55, 0.98, 0, 0.95);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3, curveSegments: 20 });
  const body = new THREE.Mesh(geo, toy("#c0662a", { emissive: "#2a0c00" }));
  body.position.z = -0.17; body.castShadow = true; g.add(body);
  const dark = toy("#2a1710");
  for (const x of [-0.36, 0.36]) {
    const f = block(g, 0.07, 0.56, 0.02, dark, x, -0.42, 0.255, 0.01, false);
    f.rotation.z = x < 0 ? -0.16 : 0.16;
    ball(g, 0.05, dark, x * 0.82, -0.13, 0.255, 8, false);
    ball(g, 0.05, dark, x * 1.14, -0.72, 0.255, 8, false);
  }
  block(g, 0.3, 1.5, 0.14, dark, 0, 0.95, 0.3, 0.05);
  block(g, 0.34, 0.24, 0.1, dark, 0, -0.62, 0.3, 0.03);
  block(g, 0.22, 0.6, 0.24, toy("#8a4a22"), 0, 1.86, 0.2, 0.08);
  const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.08, 8, 18), toy("#8a4a22"));
  scroll.position.set(0, 2.24, 0.2); g.add(scroll);
  for (const x of [-0.14, 0.14]) for (const y of [1.74, 1.94]) block(g, 0.22, 0.07, 0.07, dark, x * 1.2, y, 0.2, 0.02, false);
  const pts: THREE.Vector3[] = [];
  for (const x of [-0.09, -0.03, 0.03, 0.09]) pts.push(new THREE.Vector3(x, -0.62, 0.42), new THREE.Vector3(x * 0.8, 1.7, 0.4));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#f4efe0" })));
  return g;
}
export function bow(parent: THREE.Object3D) {
  const g = group(parent);
  cyl(g, 0.045, 0.045, 2.5, toy("#6d3a1c"), 0, 0, 0, 8);
  cyl(g, 0.018, 0.018, 2.3, toy("#fbf5e6"), 0.12, 0, 0, 6);
  return g;
}

export function cane(parent: THREE.Object3D) {
  const g = group(parent);
  const wood = toy("#6d4128");
  cyl(g, 0.11, 0.09, 2.7, wood, 0, -1.3, 0, 10);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.11, 8, 18, Math.PI), wood);
  hook.position.set(0, 0.05, -0.28); hook.rotation.y = Math.PI / 2; g.add(hook);
  cyl(g, 0.12, 0.12, 0.2, toy("#2c2f3a"), 0, -2.72, 0, 10);
  return g;
}

export function dumbbell(parent: THREE.Object3D, s = 1) {
  const g = group(parent);
  g.scale.setScalar(s);
  const bar = cyl(g, 0.11, 0.11, 1.5, toy("#c9ced8"), 0, 0, 0, 10);
  bar.rotation.z = Math.PI / 2;
  for (const x of [-0.72, 0.72]) {
    for (const [dx, r] of [[0, 0.46], [Math.sign(x) * 0.2, 0.34]]) {
      const p = cyl(g, r, r, 0.2, toy("#3b4056"), x + dx, 0, 0, 16);
      p.rotation.z = Math.PI / 2;
    }
  }
  return g;
}

export function lollipop(parent: THREE.Object3D, s = 1, a = "#ff5f8f", b = "#ffffff") {
  const g = group(parent);
  g.scale.setScalar(s);
  const t = canvasTex(256, 256, (c) => {
    c.fillStyle = b; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = a; c.lineWidth = 26; c.beginPath();
    for (let i = 0; i < 260; i++) { const k = i / 260, ang = k * Math.PI * 7, r = k * 140; c.lineTo(128 + Math.cos(ang) * r, 128 + Math.sin(ang) * r); }
    c.stroke();
  });
  const disc = cyl(g, 0.55, 0.55, 0.18, toy(a), 0, 0.55, 0, 28);
  disc.rotation.x = Math.PI / 2;
  for (const z of [-0.095, 0.095]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.54, 28), toy("#ffffff", { map: t, rim: false }));
    m.position.set(0, 0.55, z); if (z < 0) m.rotation.y = Math.PI; g.add(m);
  }
  cyl(g, 0.06, 0.06, 1.3, toy("#fbf7ee"), 0, -0.6, 0, 8);
  return g;
}

export function wateringCan(parent: THREE.Object3D) {
  const g = group(parent);
  const m = toy("#4fb3c9");
  cyl(g, 0.46, 0.52, 0.8, m, 0, 0, 0, 20);
  const spout = cyl(g, 0.07, 0.12, 1.0, m, 0.7, 0.14, 0, 10);
  spout.rotation.z = -0.95;
  cone(g, 0.18, 0.2, m, 1.13, 0.43, 0, 12).rotation.z = Math.PI / 2 - 0.95 + Math.PI;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 20, Math.PI * 1.2), m);
  handle.position.set(-0.3, 0.28, 0); handle.rotation.z = 0.5; g.add(handle);
  return g;
}

/** Cartoon "2027" party glasses, worn in front of the face. */
export function yearGlasses(parent: THREE.Object3D, color: string) {
  const t = canvasTex(512, 180, (g) => {
    g.lineJoin = "round"; g.font = "900 170px Nunito, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 22; g.strokeStyle = "#ffffff"; g.strokeText("2027", 256, 96);
    g.fillStyle = color; g.fillText("2027", 256, 96);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  parent.add(m);
  return m;
}
