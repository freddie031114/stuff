// A person's shadow on the ground is shaped like the creature it really is. Milo has none.
import * as THREE from "three";
import { canvasTex } from "./kit";

export type Beast = "bear" | "stag" | "wolf" | "cat" | "hawk";

function silhouette(kind: Beast) {
  return canvasTex(512, 768, (g) => {
    g.fillStyle = "#000";
    g.strokeStyle = "#000";
    g.lineCap = "round"; g.lineJoin = "round";
    const oval = (x: number, y: number, rx: number, ry: number, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2); g.fill(); };
    const poly = (pts: number[]) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
    const line = (pts: number[], w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
    // feet sit at the bottom middle of the canvas
    poly([216, 768, 296, 768, 330, 600, 182, 600]);
    if (kind === "bear") {
      oval(256, 470, 150, 190); oval(256, 250, 98, 90); oval(172, 178, 38, 40); oval(340, 178, 38, 40);
      line([140, 430, 60, 300, 76, 190], 74); line([372, 430, 452, 300, 436, 190], 74);
      for (const x of [50, 82, 112]) line([x + 6, 170, x - 6, 130], 14);
      for (const x of [408, 440, 470]) line([x - 6, 170, x + 6, 130], 14);
    } else if (kind === "stag") {
      oval(256, 540, 96, 130); line([256, 500, 256, 330], 62); oval(256, 300, 50, 62);
      for (const s of [-1, 1]) {
        const x = (d: number) => 256 + s * d;
        line([x(26), 262, x(90), 190, x(160), 130, x(170), 40], 24); line([x(92), 190, x(70), 110, x(96), 60], 16); line([x(150), 138, x(215), 112, x(232), 50], 14);
        line([x(30), 300, x(92), 276], 20);
      }
    } else if (kind === "wolf") {
      oval(256, 520, 110, 160); line([256, 460, 270, 300], 110); oval(272, 270, 74, 66); poly([300, 232, 420, 276, 300, 320]); poly([222, 246, 214, 130, 272, 214]); poly([282, 214, 330, 124, 334, 236]);
      line([330, 620, 430, 520, 440, 400], 56);
    } else if (kind === "hawk") {
      oval(256, 440, 74, 150); oval(256, 280, 52, 52); poly([256, 298, 232, 262, 280, 262]);
      for (const s of [-1, 1]) { const x = (d: number) => 256 + s * d; poly([x(40), 370, x(250), 170, x(230), 260, x(246), 270, x(206), 340, x(224), 354, x(176), 412, x(190), 430, x(52), 500]); }
      poly([220, 560, 292, 560, 320, 690, 256, 660, 192, 690]);
    } else {
      oval(256, 560, 92, 108); oval(256, 420, 70, 64); poly([196, 396, 194, 300, 244, 366]); poly([268, 366, 318, 300, 316, 396]); line([330, 620, 420, 570, 414, 470], 34);
    }
  });
}

const cache = new Map<Beast, THREE.CanvasTexture>();

/** Flat on the ground from the feet at (x, z), stretching along angle (0 = toward -z). */
export class GroundShadow {
  mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 1;
    parent.add(this.mesh);
  }
  hide() { this.mesh.visible = false; }
  show(kind: Beast, x: number, z: number, angle: number, width: number, length: number, opacity = 0.62) {
    let t = cache.get(kind);
    if (!t) cache.set(kind, (t = silhouette(kind)));
    if (this.mat.map !== t) { this.mat.map = t; this.mat.needsUpdate = true; }
    this.mat.opacity = opacity;
    this.mesh.visible = true;
    this.mesh.position.set(x, 0.035, z);
    this.mesh.rotation.y = angle;
    this.mesh.scale.set(width, 1, length);
  }
}
