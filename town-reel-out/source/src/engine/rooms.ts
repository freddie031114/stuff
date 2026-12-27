// The other places: Benny's couch, the dentist's office, Rosa's garden, grandpa's fireside,
// the training yard and the bedroom. All built round the origin, seen from +z.
import * as THREE from "three";
import { group, canvasTex, rng, ball, cyl, cone, basic, glow } from "./kit";
import { toy, cloth, matte, block, ground, paint } from "./look";
import { bright, cottage, pine } from "./town";
import { violin, flower, dumbbell, pizzaBox, lollipop, mitten } from "./props";

const wall = (parent: THREE.Object3D, w: number, h: number, z: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, x = 0, ry = 0) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paint(1024, Math.round((1024 * h) / w), draw));
  m.position.set(x, h / 2, z);
  m.rotation.y = ry;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};

const planks = (base: string, line: string) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
  const r = rng(19);
  for (let x = 0; x < 1024; x += 46) {
    for (let y = -200; y < 1024; y += 210) {
      const oy = y + ((x / 46) % 3) * 70;
      g.fillStyle = `rgba(${r() > 0.5 ? "255,220,180" : "40,15,0"},${0.05 + r() * 0.09})`;
      g.fillRect(x + 2, oy + 2, 42, 206);
      g.fillStyle = line; g.fillRect(x, oy, 46, 3);
    }
    g.fillStyle = line; g.fillRect(x, 0, 3, 1024);
  }
};

/** A window with a snowy night outside. */
function nightWindow(parent: THREE.Object3D, x: number, y: number, z: number, w = 3.2, h = 3.8, seed = 4) {
  const t = canvasTex(320, 380, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 380);
    gr.addColorStop(0, "#10163e"); gr.addColorStop(1, "#46508e");
    g.fillStyle = gr; g.fillRect(0, 0, 320, 380);
    const r = rng(seed);
    g.fillStyle = "#1b2048";
    for (let i = 0; i < 6; i++) { const bx = i * 58 - 10, bh = 60 + r() * 80; g.fillRect(bx, 380 - bh, 50, bh); g.beginPath(); g.moveTo(bx - 6, 380 - bh); g.lineTo(bx + 25, 380 - bh - 34); g.lineTo(bx + 56, 380 - bh); g.fill(); g.fillStyle = "#ffce72"; g.fillRect(bx + 12, 380 - bh + 16, 10, 12); g.fillStyle = "#1b2048"; }
    g.fillStyle = "#ffffff";
    for (let i = 0; i < 90; i++) { g.globalAlpha = 0.4 + r() * 0.6; g.beginPath(); g.arc(r() * 320, r() * 380, 1 + r() * 2.6, 0, 7); g.fill(); }
  });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  pane.position.set(x, y, z + 0.02); parent.add(pane);
  const frame = toy("#f1e7d6");
  block(parent, w + 0.4, 0.22, 0.3, frame, x, y + h / 2, z + 0.1, 0.06);
  block(parent, w + 0.6, 0.26, 0.5, frame, x, y - h / 2, z + 0.2, 0.08);
  for (const s of [-1, 0, 1]) block(parent, s ? 0.22 : 0.1, h, 0.2, frame, x + s * (w / 2), y, z + 0.1, 0.04);
  block(parent, w, 0.1, 0.2, frame, x, y, z + 0.1, 0.03);
}

export function calendarCard(month: string, day: string, head = "#e0453f") {
  return (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#fffaf0"; g.beginPath(); g.roundRect(6, 30, 500, 540, 46); g.fill();
    g.fillStyle = head; g.beginPath(); g.roundRect(6, 30, 500, 160, [46, 46, 0, 0]); g.fill();
    for (const x of [140, 372]) { g.fillStyle = "#3a3f55"; g.beginPath(); g.roundRect(x - 16, 4, 32, 90, 16); g.fill(); }
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ffffff"; g.font = `900 ${month.length > 5 ? 84 : 104}px Nunito, sans-serif`; g.fillText(month, 256, 122);
    g.fillStyle = "#20222e"; g.font = "900 290px Nunito, sans-serif"; g.fillText(day, 256, 392);
    g.strokeStyle = "rgba(30,30,50,0.8)"; g.lineWidth = 10; g.beginPath(); g.roundRect(6, 30, 500, 540, 46); g.stroke();
  };
}

export function livingRoom(root: THREE.Group) {
  ground(root, 30, 1024, planks("#8a5a3c", "rgba(40,18,8,0.45)"));
  wall(root, 26, 18, -4.6, (g, w, h) => {
    g.fillStyle = "#6d5a96"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 44) { g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(x, 0, 18, h); }
    g.fillStyle = "#4d3d6e"; g.fillRect(0, h - 150, w, 150);
    g.fillStyle = "#e9dfd0"; g.fillRect(0, h - 162, w, 14);
  });
  nightWindow(root, 3.3, 6.9, -4.55, 2.8, 3.6, 9);
  // calendar and a framed dumbbell
  const cal = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.72), new THREE.MeshLambertMaterial({ map: canvasTex(512, 588, calendarCard("JAN", "2")), transparent: true }));
  cal.position.set(-2.7, 6.6, -4.5); root.add(cal);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.5), paint(256, 200, (g) => {
    g.fillStyle = "#f5e9d2"; g.fillRect(0, 0, 256, 200);
    g.fillStyle = "#39405c"; g.fillRect(58, 88, 140, 18); g.fillRect(40, 58, 24, 78); g.fillRect(66, 68, 18, 58); g.fillRect(172, 68, 18, 58); g.fillRect(192, 58, 24, 78);
    g.fillStyle = "#e0453f"; g.font = "900 40px Nunito, sans-serif"; g.textAlign = "center"; g.fillText("GOALS", 128, 180);
  }));
  art.position.set(0.3, 8.4, -4.5); root.add(art);
  block(root, 2.14, 1.74, 0.1, toy("#3a2a20"), 0.3, 8.4, -4.56, 0.04, false);
  // couch
  const couch = group(root, 0, 0, -2.5);
  const teal = cloth("#2f8c8a"), teal2 = cloth("#3aa29c");
  block(couch, 7.0, 0.75, 2.4, teal, 0, 0.42, 0, 0.3);
  for (const x of [-1.7, 1.7]) block(couch, 3.3, 0.42, 2.2, teal2, x, 0.82, 0.08, 0.2);
  block(couch, 7.0, 2.3, 0.75, teal, 0, 2.0, -1.0, 0.34);
  for (const x of [-3.75, 3.75]) block(couch, 0.75, 1.7, 2.5, teal, x, 0.9, 0, 0.34);
  for (const [x, c] of [[-2.7, "#f2b84a"], [2.8, "#e0696b"]] as const) { const p = block(couch, 1.15, 1.15, 0.42, cloth(c), x, 1.8, -0.45, 0.2); p.rotation.z = x < 0 ? 0.2 : -0.24; }
  // lamp
  cyl(root, 0.5, 0.55, 0.14, toy("#2c2f45"), -4.1, 0.07, -3.4, 20);
  cyl(root, 0.07, 0.07, 5.2, toy("#2c2f45"), -4.1, 2.6, -3.4, 8);
  cyl(root, 0.55, 0.95, 1.1, bright("#ffdca0", 1.35), -4.1, 5.5, -3.4, 24, false);
  const halo = glow(root, 5.5, "#ffc978", 0.4); halo.position.set(-4.1, 5.4, -3.2);
  // coffee table, pizza boxes, cans
  const table = group(root, -2.9, 0, 0.3);
  block(table, 2.7, 0.18, 1.7, toy("#6d442c"), 0, 1.0, 0, 0.07);
  for (const x of [-1.15, 1.15]) for (const z of [-0.65, 0.65]) block(table, 0.15, 1.0, 0.15, toy("#4f3020"), x, 0.5, z, 0.04);
  pizzaBox(table, 0.2, 1.1, 0).scale.setScalar(0.72);
  for (const [x, z, c] of [[-0.95, 0.4, "#e0453f"], [-1.0, -0.3, "#3f6fd1"], [1.0, 0.45, "#3fae6a"]] as const) cyl(table, 0.17, 0.17, 0.52, toy(c), x, 1.35, z, 14);
  const db = dumbbell(root, 0.9); db.position.set(3.4, 0.42, 0.4); db.rotation.y = -0.5;
  const web: THREE.Vector3[] = [];
  for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; web.push(new THREE.Vector3(3.4, 0.9, 0.4), new THREE.Vector3(3.4 + Math.cos(a) * 0.9, 0.9 + Math.sin(a) * 0.55, 0.4)); }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(web), new THREE.LineBasicMaterial({ color: "#f4f6ff", transparent: true, opacity: 0.7 })));
  // plant
  cyl(root, 0.5, 0.38, 0.9, toy("#c96a4a"), 4.7, 0.45, -3.6, 16);
  const rr = rng(31);
  for (let i = 0; i < 14; i++) ball(root, 0.34, toy("#2f7a52"), 4.7 + (rr() - 0.5) * 1.1, 1.3 + rr() * 1.3, -3.6 + (rr() - 0.5) * 0.8, 9);
  return {};
}

export function dentistOffice(root: THREE.Group) {
  ground(root, 30, 1024, (g) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { g.fillStyle = (i + j) % 2 ? "#e9f4f4" : "#8fc7c4"; g.fillRect(i * 64, j * 64, 64, 64); }
  });
  wall(root, 26, 18, -4.6, (g, w, h) => {
    g.fillStyle = "#a9dcd3"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#eef7f6"; g.fillRect(0, h - 250, w, 250);
    g.strokeStyle = "#c3dedd"; g.lineWidth = 3;
    for (let x = 0; x < w; x += 50) { g.beginPath(); g.moveTo(x, h - 250); g.lineTo(x, h); g.stroke(); }
    for (let y = h - 250; y < h; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = "#5fb3ac"; g.fillRect(0, h - 262, w, 14);
  });
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.2), paint(432, 512, (g) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 432, 512);
    g.fillStyle = "#eaf6ff"; g.strokeStyle = "#3f9fd1"; g.lineWidth = 12;
    g.beginPath();
    g.moveTo(116, 130); g.bezierCurveTo(130, 60, 190, 92, 216, 100); g.bezierCurveTo(242, 92, 302, 60, 316, 130);
    g.bezierCurveTo(330, 190, 296, 240, 290, 300); g.bezierCurveTo(284, 370, 250, 372, 244, 300); g.bezierCurveTo(240, 260, 192, 260, 188, 300);
    g.bezierCurveTo(182, 372, 148, 370, 142, 300); g.bezierCurveTo(136, 240, 102, 190, 116, 130); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#24161a"; for (const x of [180, 252]) { g.beginPath(); g.arc(x, 170, 10, 0, 7); g.fill(); }
    g.strokeStyle = "#24161a"; g.lineWidth = 9; g.beginPath(); g.arc(216, 190, 34, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.fillStyle = "#e0453f"; g.font = "900 72px Nunito, sans-serif"; g.textAlign = "center"; g.fillText("NO SUGAR", 216, 456);
  }));
  const sign = group(root); // hidden in shots that would cut its words in half
  poster.position.set(2.05, 7.4, -4.5); sign.add(poster);
  block(sign, 2.95, 3.45, 0.1, toy("#3f9fd1"), 2.05, 7.4, -4.57, 0.04, false);
  // dental chair and lamp
  const chair = group(root, -3.6, 0, -2.6);
  chair.rotation.y = 0.55;
  const seat = cloth("#3bb3a9"), steel = toy("#c9d2dc");
  cyl(chair, 0.7, 0.9, 0.3, steel, 0, 0.15, 0, 24);
  cyl(chair, 0.26, 0.26, 1.1, steel, 0, 0.8, 0, 14);
  block(chair, 1.7, 0.45, 2.4, seat, 0, 1.5, 0, 0.2);
  const back = block(chair, 1.7, 2.5, 0.45, seat, 0, 2.55, -1.55, 0.22); back.rotation.x = -0.55;
  const head = block(chair, 0.9, 0.55, 0.4, seat, 0, 3.8, -2.3, 0.18); head.rotation.x = -0.55;
  const foot = block(chair, 1.5, 0.35, 1.2, seat, 0, 1.25, 1.7, 0.16); foot.rotation.x = 0.4;
  cyl(root, 0.1, 0.1, 7.4, steel, -5.2, 3.7, -3.4, 10);
  const arm = cyl(root, 0.08, 0.08, 2.6, steel, -4.2, 7.1, -3.0, 8); arm.rotation.z = Math.PI / 2 - 0.25;
  cyl(root, 0.72, 0.5, 0.5, steel, -3.0, 6.55, -2.8, 24);
  cyl(root, 0.55, 0.55, 0.08, bright("#f4fbff", 1.7), -3.0, 6.28, -2.8, 24, false);
  // cabinet with a giant toothbrush
  block(root, 2.6, 2.6, 1.3, toy("#eef4f8"), 4.3, 1.3, -3.7, 0.14);
  for (const y of [0.7, 1.55, 2.25]) block(root, 2.2, 0.08, 0.06, toy("#a9b8c6"), 4.3, y, -3.02, 0.02, false);
  for (const [x, c, h] of [[3.5, "#4fb3c9", 0.9], [4.0, "#e86a92", 0.65], [4.5, "#ffd166", 0.8]] as const) { cyl(root, 0.2, 0.22, h, toy(c), x, 2.6 + h / 2, -3.7, 12); ball(root, 0.14, toy("#ffffff"), x, 2.66 + h, -3.7, 8); }
  const brush = group(root, 5.3, 2.6, -3.6); brush.rotation.z = -0.3;
  block(brush, 0.26, 2.4, 0.2, toy("#3f6fd1"), 0, 1.2, 0, 0.09);
  block(brush, 0.5, 0.75, 0.34, toy("#ffffff"), 0, 2.6, 0.08, 0.1);
  // the mountain of candy
  const pile = group(root, 0.2, 0, -0.7);
  const r = rng(52), cols = ["#ff5f8f", "#ffd24a", "#4fd1ff", "#7dff9b", "#b58cff", "#ff8a3d", "#f7f3ea"];
  const ballGeo = new THREE.SphereGeometry(0.27, 12, 9), wrapGeo = new THREE.CapsuleGeometry(0.17, 0.34, 4, 10), tipGeo = new THREE.ConeGeometry(0.17, 0.22, 8);
  const inst = (geo: THREE.BufferGeometry, color: string, n: number) => { const m = new THREE.InstancedMesh(geo, toy(color, { emissive: color, ei: 0.08 }), n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; pile.add(m); return m; };
  const d = new THREE.Object3D();
  cols.forEach((c, ci) => {
    const balls = inst(ballGeo, c, 62), wraps = inst(wrapGeo, c, 24), tips = inst(tipGeo, c, 48);
    const place = () => {
      const u = Math.sqrt(r()), a = r() * Math.PI * 2, R = 3.2 * u, top = 3.1 * (1 - u * u * 0.95);
      d.position.set(Math.cos(a) * R, Math.max(0.16, top * (0.72 + r() * 0.3)), Math.sin(a) * R * 0.72);
      d.rotation.set(r() * 6, r() * 6, r() * 6);
      d.scale.setScalar(0.85 + r() * 0.4);
      d.updateMatrix();
    };
    for (let i = 0; i < 62; i++) { place(); balls.setMatrixAt(i, d.matrix); }
    for (let i = 0; i < 24; i++) {
      place(); wraps.setMatrixAt(i, d.matrix);
      const base = d.matrix.clone();
      for (const s of [-1, 1]) {
        const t = new THREE.Matrix4().makeRotationZ(s > 0 ? Math.PI : 0).setPosition(0, s * 0.44, 0);
        tips.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), base.clone().multiply(t));
      }
    }
    for (let i = 0; i < 2; i++) {
      const a = (ci * 2 + i) * 0.92 + 0.3, R = 2.5 - i * 0.9;
      const l = lollipop(pile, 0.8, c === "#f7f3ea" ? "#e0453f" : c);
      l.position.set(Math.cos(a) * R, 1.6 + i * 1.0, Math.sin(a) * R * 0.6);
      l.rotation.z = -Math.cos(a) * 0.55; l.rotation.x = Math.sin(a) * 0.3;
    }
  });
  return { pile, sign };
}

export function garden(root: THREE.Group) {
  const winter = ground(root, 30, 1024, (g) => {
    g.fillStyle = "#dce6f6"; g.fillRect(0, 0, 1024, 1024);
    const r = rng(3);
    for (let i = 0; i < 500; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.5)" : "rgba(130,150,200,0.18)"; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 8 + r() * 26, 5 + r() * 16, r() * 3, 0, 7); g.fill(); }
  });
  const spring = ground(root, 30, 1024, (g) => {
    g.fillStyle = "#67a84c"; g.fillRect(0, 0, 1024, 1024);
    const r = rng(4);
    for (let i = 0; i < 2600; i++) { g.strokeStyle = r() > 0.5 ? "rgba(150,210,90,0.7)" : "rgba(50,110,40,0.5)"; g.lineWidth = 3; const x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y - 8 - r() * 9); g.stroke(); }
    for (let i = 0; i < 260; i++) { g.fillStyle = ["#ffffff", "#ffd24a", "#ff7aa8"][Math.floor(r() * 3)]; g.beginPath(); g.arc(r() * 1024, r() * 1024, 3 + r() * 4, 0, 7); g.fill(); }
  }, 0.01);
  // house wall with a window box, and the fence
  block(root, 9, 11, 1, toy("#d98a92", { rim: false }), -6.0, 5.5, -7.2, 0.2);
  nightWindow(root, -3.9, 5.2, -6.65, 2.4, 2.8, 14);
  block(root, 2.9, 0.55, 0.6, toy("#7a4a34"), -3.9, 3.55, -6.4, 0.1);
  for (let i = 0; i < 7; i++) flower(root, -5.1 + i * 0.4, 3.7, -6.35, 0.55, ["#ff7aa8", "#ffd24a", "#b58cff"][i % 3], (i - 3) * 0.05);
  const fence = toy("#f4efe6");
  for (let x = -9; x <= 12; x += 0.85) { block(root, 0.45, 2.1, 0.16, fence, x, 1.05, -6.0, 0.08); cone(root, 0.3, 0.34, fence, x, 2.25, -6.0, 4).rotation.y = Math.PI / 4; }
  for (const y of [0.7, 1.55]) block(root, 21, 0.2, 0.12, fence, 1.5, y, -6.1, 0.05);
  for (const [x, z, s] of [[5.5, -9, 1.5], [9, -7.5, 1.2], [-11, -9, 1.6], [2, -11, 1.8]] as const) pine(root, x, z, s);
  cottage(root, 7, -16, { wall: "#8571bd", roof: "#40356a" });
  // the little violin planter on a stool
  const stool = group(root, 0, 0, 0);
  cyl(stool, 1.05, 1.05, 0.2, toy("#8a5a3c"), 0, 1.65, 0, 24);
  for (const a of [0.6, 2.6, 4.2, 5.6]) { const leg = cyl(stool, 0.1, 0.12, 1.7, toy("#6d442c"), Math.cos(a) * 0.68, 0.8, Math.sin(a) * 0.68, 8); leg.rotation.set(-Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14); }
  const small = group(stool, 0, 2.05, 0.1);
  const v = violin(small); v.rotation.x = -0.86; v.position.set(0, 0.45, 0); v.scale.setScalar(0.95);
  const soil = ball(small, 0.56, toy("#4a2f1f"), 0, 0.66, 0.24, 16); soil.scale.set(1.0, 0.34, 0.7);
  const cols = ["#ff7aa8", "#ffd24a", "#b58cff", "#ff8a3d", "#ffffff", "#ff5f6d"];
  const blooms: THREE.Group[] = [];
  for (let i = 0; i < 11; i++) { const r = rng(70 + i); blooms.push(flower(small, (r() - 0.5) * 0.9, 0.62, 0.2 + (r() - 0.5) * 0.45, 0.7 + r() * 1.0, cols[i % 6], (r() - 0.5) * 0.5)); }
  // and the big one he lands in
  const big = group(root, 0, 0, 0);
  const bv = violin(big); bv.rotation.x = -1.22; bv.scale.set(2.3, 2.3, 2.3); bv.position.set(0, 0.85, 0.3);
  const mound = ball(big, 1.65, toy("#4a2f1f"), 0, 1.05, 0.85, 20); mound.scale.set(1.05, 0.42, 0.8);
  for (let i = 0; i < 24; i++) { const r = rng(170 + i), a = r() * Math.PI * 2, R = 0.7 + r() * 1.0; flower(big, Math.cos(a) * R, 1.15, 0.85 + Math.sin(a) * R * 0.6, 0.8 + r() * 1.1, cols[i % 6], -Math.cos(a) * 0.35); }
  const season = (s: "winter" | "spring") => { winter.visible = s === "winter"; spring.visible = s === "spring"; stool.visible = s === "winter"; big.visible = s === "spring"; };
  season("winter");
  return { season, blooms, small, big };
}

/** The framed photo: young grandpa ringing the bell. */
function photoTex() {
  return canvasTex(400, 480, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 480);
    gr.addColorStop(0, "#8a6a48"); gr.addColorStop(1, "#d9bd90");
    g.fillStyle = gr; g.fillRect(0, 0, 400, 480);
    g.fillStyle = "#5a3f28";
    g.beginPath(); g.moveTo(208, 96); g.quadraticCurveTo(150, 110, 148, 190); g.lineTo(128, 244); g.lineTo(316, 244); g.lineTo(296, 190); g.quadraticCurveTo(290, 108, 232, 96); g.closePath(); g.fill();
    g.fillRect(212, 70, 18, 34);
    g.strokeStyle = "#4a321f"; g.lineWidth = 8; g.beginPath(); g.moveTo(222, 250); g.lineTo(196, 430); g.stroke();
    g.fillStyle = "#4a321f"; g.fillRect(96, 300, 76, 130);
    g.fillStyle = "#e9d3ae"; g.fillRect(108, 246, 58, 58);
    g.fillStyle = "#2a1a10"; g.fillRect(104, 232, 66, 24);
    g.fillRect(122, 284, 34, 8); g.beginPath(); g.arc(128, 270, 4, 0, 7); g.arc(150, 270, 4, 0, 7); g.fill();
    g.strokeStyle = "#4a321f"; g.lineWidth = 24; g.beginPath(); g.moveTo(166, 330); g.lineTo(206, 300); g.stroke();
    g.fillStyle = "#8a2f24"; g.beginPath(); g.arc(208, 298, 22, 0, 7); g.fill();
  });
}

export function grandpaRoom(root: THREE.Group) {
  ground(root, 30, 1024, planks("#6d4430", "rgba(30,12,4,0.5)"));
  const rug = ground(root, 9, 512, (g) => {
    g.fillStyle = "#6d442f"; g.fillRect(0, 0, 512, 512);
    g.fillStyle = "#a63a35"; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill();
    for (const [r, c] of [[220, "#f0d9a8"], [200, "#a63a35"], [120, "#2f5c56"], [96, "#a63a35"]] as const) { g.fillStyle = c; g.beginPath(); g.arc(256, 256, r, 0, 7); g.fill(); }
  }, 0.02);
  rug.position.z = 0.5;
  (rug.material as THREE.MeshLambertMaterial).transparent = false;
  wall(root, 26, 18, -4.8, (g, w, h) => {
    g.fillStyle = "#7c4636"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,220,170,0.13)";
    for (let x = 0; x < w; x += 62) for (let y = 0; y < h; y += 80) { g.beginPath(); const ox = x + ((y / 80) % 2) * 31; g.moveTo(ox, y - 16); g.lineTo(ox + 12, y); g.lineTo(ox, y + 16); g.lineTo(ox - 12, y); g.fill(); }
    g.fillStyle = "#4f2b1e"; g.fillRect(0, h - 190, w, 190);
    g.fillStyle = "#a06a48"; g.fillRect(0, h - 204, w, 16);
    for (let x = 0; x < w; x += 92) { g.strokeStyle = "rgba(255,210,160,0.18)"; g.lineWidth = 6; g.strokeRect(x + 14, h - 168, 66, 140); }
  });
  // fireplace
  const fp = group(root, -1.9, 0, -4.4);
  const brick = toy("#a9563f"), dark = matte("#1c0f0c"), mantel = toy("#5f3826");
  for (const x of [-1.7, 1.7]) block(fp, 0.95, 3.6, 1.0, brick, x, 1.8, 0, 0.1);
  block(fp, 4.4, 1.0, 1.0, brick, 0, 3.6, 0, 0.1);
  block(fp, 2.5, 3.1, 0.2, dark, 0, 1.55, -0.3, 0.02, false);
  block(fp, 5.1, 0.34, 1.35, mantel, 0, 4.28, 0.1, 0.1);
  block(fp, 4.8, 0.22, 1.5, toy("#8d8a90"), 0, 0.11, 0.25, 0.08);
  for (const [x, z, a] of [[-0.45, 0.2, 0.35], [0.4, 0.25, -0.3], [0, 0.0, 0.05]] as const) { const log = cyl(fp, 0.2, 0.2, 1.7, toy("#4a2a18"), x, 0.45, z, 10); log.rotation.set(0, a, Math.PI / 2); }
  const flames: THREE.Mesh[] = [];
  [["#ff6a1f", 0.5, 1.6, -0.45], ["#ff8f2a", 0.62, 2.1, 0.0], ["#ff6a1f", 0.46, 1.4, 0.5], ["#ffc94a", 0.34, 1.35, -0.12], ["#ffc94a", 0.26, 0.95, 0.3], ["#fff2b0", 0.18, 0.75, 0.05]].forEach(([c, rad, h, x], i) => {
    const f = cone(fp, rad as number, h as number, bright(c as string, 1.9), x as number, 0.5 + (h as number) / 2, 0.15 + i * 0.03, 9, false);
    f.userData.h = h; flames.push(f);
  });
  const fireGlow = glow(fp, 5.6, "#ff8a2a", 0.55); fireGlow.position.set(0, 1.4, 0.8);
  const animate = (t: number) => {
    flames.forEach((f, i) => {
      const k = 0.82 + 0.24 * Math.sin(t * (11 + i * 2.3) + i * 1.9) + 0.1 * Math.sin(t * 23 + i);
      f.scale.set(1.05 - (k - 0.82) * 0.3, k, 1);
      f.position.y = 0.5 + (f.userData.h * k) / 2;
      f.rotation.z = Math.sin(t * 7 + i * 2) * 0.1;
    });
    (fireGlow.material as THREE.SpriteMaterial).opacity = 0.45 + Math.sin(t * 13) * 0.06 + Math.sin(t * 29) * 0.04;
  };
  // photo above the mantel, clock and a little brass bell on it
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.76), new THREE.MeshLambertMaterial({ map: photoTex(), emissive: "#1a1008" }));
  photo.position.set(-1.9, 6.35, -4.62); root.add(photo);
  block(root, 2.6, 3.06, 0.14, toy("#d9a441", { emissive: "#2a1c00" }), -1.9, 6.35, -4.72, 0.06, false);
  cyl(root, 0.42, 0.42, 0.24, toy("#8a5a2c"), 0.15, 4.95, -4.3, 24).rotation.x = Math.PI / 2;
  const cface = new THREE.Mesh(new THREE.CircleGeometry(0.33, 24), basic("#fff6df")); cface.position.set(0.15, 4.95, -4.16); root.add(cface);
  block(root, 0.05, 0.24, 0.02, basic("#1c120c"), 0.15, 5.03, -4.14, 0.01, false);
  block(root, 0.2, 0.05, 0.02, basic("#1c120c"), 0.08, 4.95, -4.14, 0.01, false);
  cone(root, 0.3, 0.45, toy("#e2a52e", { emissive: "#4a2e00" }), -3.9, 4.7, -4.2, 18);
  ball(root, 0.09, toy("#e2a52e"), -3.9, 4.97, -4.2, 10);
  // armchair
  const chair = group(root, 1.7, 0, -1.7);
  const green = cloth("#3f6b4a"), green2 = cloth("#4a7c56");
  block(chair, 3.0, 0.7, 2.4, green, 0, 0.4, 0, 0.28);
  block(chair, 2.3, 0.4, 2.2, green2, 0, 0.82, 0.1, 0.18);
  block(chair, 3.0, 3.4, 0.7, green, 0, 2.45, -1.1, 0.34);
  for (const x of [-1.6, 1.6]) block(chair, 0.6, 1.55, 2.5, green, x, 1.0, 0, 0.28);
  // side table with the gloves and a mug
  const table = group(root, -1.55, 0, 0.3);
  cyl(table, 0.95, 0.95, 0.14, toy("#6d442c"), 0, 1.9, 0, 26);
  cyl(table, 0.13, 0.13, 1.85, toy("#4f3020"), 0, 0.92, 0, 10);
  cyl(table, 0.65, 0.7, 0.12, toy("#4f3020"), 0, 0.06, 0, 20);
  const gloves = group(table, 0, 2.12, 0.1);
  for (const s of [-1, 1]) { const m = mitten(gloves, s, 0.78); m.position.set(s * 0.4, 0.22, 0); m.rotation.set(Math.PI - 0.25, 0, s * 0.3); }
  cyl(table, 0.2, 0.18, 0.4, toy("#f4efe6"), 0.62, 2.17, -0.5, 14);
  nightWindow(root, 4.4, 6.2, -4.75, 2.4, 3.4, 22);
  return { animate, gloves, chair };
}

export function yard(root: THREE.Group) {
  const snowG = ground(root, 40, 1024, (g) => {
    g.fillStyle = "#dbe4f6"; g.fillRect(0, 0, 1024, 1024);
    const r = rng(13);
    for (let i = 0; i < 600; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.5)" : "rgba(130,150,200,0.18)"; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 8 + r() * 30, 5 + r() * 16, r() * 3, 0, 7); g.fill(); }
  });
  const grass = ground(root, 40, 1024, (g) => {
    g.fillStyle = "#6e9e44"; g.fillRect(0, 0, 1024, 1024);
    const r = rng(14);
    for (let i = 0; i < 2800; i++) { g.strokeStyle = r() > 0.5 ? "rgba(190,215,90,0.65)" : "rgba(55,105,40,0.5)"; g.lineWidth = 3; const x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y - 7 - r() * 8); g.stroke(); }
    g.fillStyle = "rgba(150,110,60,0.55)"; g.beginPath(); g.ellipse(512, 512, 70, 55, 0, 0, 7); g.fill();
  }, 0.01);
  // the tree that holds the rope
  const bark = toy("#6b4733");
  cyl(root, 0.85, 1.25, 14, bark, 4.6, 7, -2.6, 14);
  const limb = cyl(root, 0.34, 0.6, 5.8, bark, 2.0, 12.9, -1.4, 10); limb.rotation.set(0.42, 0, Math.PI / 2 - 0.12);
  const limb2 = cyl(root, 0.26, 0.45, 4.2, bark, 6.2, 12.0, -3, 8); limb2.rotation.z = -0.9;
  const limb3 = cyl(root, 0.22, 0.4, 3.6, bark, 3.6, 14.6, -3.6, 8); limb3.rotation.z = 0.7;
  const r = rng(63);
  const leaves = group(root), caps = group(root);
  for (let i = 0; i < 46; i++) {
    const x = -0.5 + r() * 9, y = 13.4 + r() * 3.4, z = -4.6 + r() * 3.2;
    ball(leaves, 0.8 + r() * 0.8, toy(r() > 0.5 ? "#4f9a48" : "#3f8a4a"), x, y, z, 10);
  }
  for (const [x, y, z, l] of [[0.4, 13.45, -0.55, 1.3], [2.2, 13.55, -1.2, 1.6], [3.8, 13.7, -2.0, 1.2], [6.4, 13.1, -3, 1.4], [4.6, 14.1, -2.6, 1.7], [3.0, 16.0, -3.6, 1.2]] as const) {
    const s = ball(caps, 0.34, toy("#f6f9ff"), x, y, z, 10); s.scale.set(l * 1.6, 0.55, 1.1);
  }
  // rope with knots
  const rope = group(root, 0, 12.6, 0);
  cyl(rope, 0.13, 0.13, 11.6, toy("#d8b06a"), 0, -5.8, 0, 10);
  for (let y = 1.0; y < 11.4; y += 1.25) { const k = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.085, 8, 14), toy("#c39a55")); k.rotation.x = Math.PI / 2 + 0.18; k.position.y = -y; rope.add(k); }
  ball(rope, 0.3, toy("#c39a55"), 0, -11.7, 0, 12);
  // fence, house, shed and trees behind
  const fence = toy("#a7764e");
  for (let x = -14; x <= 14; x += 1.0) block(root, 0.6, 2.6, 0.18, fence, x, 1.3, -7.6, 0.1);
  block(root, 28, 0.22, 0.14, fence, 0, 1.9, -7.72, 0.05);
  const home = cottage(root, -7.5, -13, { wall: "#c4705a", roof: "#5d3b52", ry: 0.3 });
  cottage(root, 9, -17, { wall: "#5799a8", roof: "#2c4a60", ry: -0.3 });
  for (const [x, z, s] of [[-13, -9, 1.6], [-2.5, -11, 1.4], [12, -10, 1.9], [2, -19, 2.2]] as const) pine(root, x, z, s);
  const snowman = group(root, -3.9, 0, -3.2);
  for (const [y, rad] of [[0.75, 0.9], [1.95, 0.66], [2.85, 0.46]]) ball(snowman, rad, toy("#f4f7ff"), 0, y, 0, 18);
  cone(snowman, 0.1, 0.5, toy("#ff8a3d"), 0, 2.85, 0.6, 8).rotation.x = Math.PI / 2;
  for (const x of [-0.16, 0.16]) ball(snowman, 0.065, toy("#1c120c"), x, 3.0, 0.42, 8);
  block(snowman, 1.0, 0.2, 1.0, toy("#e0453f"), 0, 2.4, 0, 0.09);
  const season = (s: "winter" | "summer" | "dusk") => {
    snowG.visible = s !== "summer"; grass.visible = s === "summer";
    leaves.visible = s === "summer"; caps.visible = s !== "summer"; snowman.visible = s !== "summer";
  };
  season("winter");
  return { season, rope, home };
}

export function bedroom(root: THREE.Group) {
  ground(root, 30, 1024, planks("#5a4470", "rgba(20,10,40,0.5)"));
  wall(root, 26, 20, -4.6, (g, w, h) => {
    g.fillStyle = "#34468c"; g.fillRect(0, 0, w, h);
    const r = rng(6);
    g.fillStyle = "rgba(255,236,160,0.5)";
    for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * (h - 160), s = 4 + r() * 7; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? s * 0.45 : s; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }
    g.fillStyle = "#2a3670"; g.fillRect(0, h - 130, w, 130);
  });
  nightWindow(root, 3.0, 6.6, -4.55, 2.6, 3.2, 30);
  const moon = ball(root, 0.42, bright("#fff1c4", 1.8), 3.5, 7.5, -4.48, 18, false); moon.scale.z = 0.1;
  // bed
  const bed = group(root, -2.6, 0, -2.6);
  block(bed, 3.6, 0.8, 5.0, toy("#6d442c"), 0, 0.5, 0, 0.16);
  block(bed, 3.4, 0.6, 4.6, toy("#f4efe6"), 0, 1.15, 0.05, 0.24);
  block(bed, 3.5, 0.5, 3.0, cloth("#e0696b"), 0, 1.42, 0.9, 0.22);
  block(bed, 2.4, 0.5, 1.0, cloth("#ffffff"), 0, 1.6, -1.6, 0.24);
  block(bed, 3.8, 2.6, 0.4, toy("#5f3826"), 0, 1.5, -2.5, 0.18);
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.3), paint(360, 460, (g) => {
    g.fillStyle = "#1d1f3a"; g.fillRect(0, 0, 360, 460);
    g.fillStyle = "#ffc938"; g.beginPath(); g.moveTo(70, 270); g.quadraticCurveTo(112, 246, 108, 180); g.quadraticCurveTo(110, 90, 180, 88); g.quadraticCurveTo(250, 90, 252, 180); g.quadraticCurveTo(248, 246, 290, 270); g.closePath(); g.fill(); g.beginPath(); g.arc(180, 292, 26, 0, 7); g.fill();
    g.fillStyle = "#ffffff"; g.font = "900 96px Nunito, sans-serif"; g.textAlign = "center"; g.fillText("BONG", 180, 420);
  }));
  poster.position.set(-2.2, 6.5, -4.5); root.add(poster);
  block(root, 1.6, 1.4, 1.4, toy("#6d442c"), 3.6, 0.7, -3.6, 0.12);
  cyl(root, 0.12, 0.2, 0.8, toy("#c9d2dc"), 3.6, 1.8, -3.6, 10);
  cyl(root, 0.4, 0.62, 0.6, bright("#ffe0a0", 1.1), 3.6, 2.4, -3.6, 18, false);
  // ceiling fan
  const fan = group(root, 0, 10.2, -0.6);
  cyl(root, 0.1, 0.1, 6, toy("#8d93ad"), 0, 13.4, -0.6, 8);
  const rotor = group(fan);
  cyl(rotor, 0.6, 0.6, 0.45, toy("#c9a24a"), 0, 0, 0, 22);
  for (let i = 0; i < 4; i++) {
    const a = group(rotor); a.rotation.y = (i * Math.PI) / 2;
    block(a, 2.6, 0.16, 0.8, toy("#8a5a3c"), 1.8, -0.04, 0, 0.07);
  }
  ball(fan, 0.3, bright("#ffefc0", 0.9), 0, -0.45, 0, 14, false);
  return { rotor, fanY: 10.2, fanZ: -0.6 };
}
