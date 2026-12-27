// Expressive drawn faces on a 512 px canvas, cached per mood.
import * as THREE from "three";
import { canvasTex } from "./kit";

export type Mood =
  | "neutral" | "smile" | "happy" | "grin" | "laugh" | "sad" | "cry" | "determined" | "strain" | "huss" | "o" | "shocked"
  | "smug" | "nervous" | "sleep" | "soft" | "wink" | "blank" | "awe" | "worried" | "serene" | "dizzy" | "bliss" | "glare" | "pout" | "chew";

export type FaceOpts = { lookX?: number; lookY?: number; blink?: boolean; tear?: number; open?: number; brow?: string; lashes?: boolean };

const cache = new Map<string, THREE.CanvasTexture>();
export function faceTex(mood: Mood, o: FaceOpts = {}) {
  const lx = Math.round((o.lookX ?? 0) * 2) / 2, ly = Math.round((o.lookY ?? 0) * 2) / 2;
  const tear = o.tear === undefined ? -1 : Math.round(o.tear * 6) / 6;
  const open = o.open === undefined ? -1 : Math.round(o.open * 4) / 4;
  const brow = o.brow ?? BROW, lashes = !!o.lashes;
  const key = [mood, lx, ly, o.blink ? 1 : 0, tear, open, brow, lashes ? 1 : 0].join(",");
  let t = cache.get(key);
  if (!t) {
    t = canvasTex(512, 512, (g) => draw(g, mood, lx, ly, !!o.blink, tear, open, brow, lashes));
    cache.set(key, t);
  }
  return t;
}

const INK = "#24161a", BROW = "#2b1a14", MOUTH = "#5a1620", TONGUE = "#f0707a";
const EX = [168, 344], EY = 232, MY = 362;

function draw(g: CanvasRenderingContext2D, m: Mood, lx: number, ly: number, blink: boolean, tear: number, open: number, browC: string, lashes: boolean) {
  g.lineCap = "round";
  g.lineJoin = "round";
  const line = (pts: number[], w: number, c = INK) => {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]);
    if (pts.length === 6) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke();
  };
  const oval = (x: number, y: number, rx: number, ry: number, c: string) => {
    g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  };
  const eye = (x: number, rx = 27, ry = 36) => {
    if (blink) return line([x - 30, EY, x, EY + 10, x + 30, EY], 14);
    const cx = x + lx * 14, cy = EY + ly * 12;
    oval(cx, cy, rx, ry, INK);
    oval(cx - rx * 0.32, cy - ry * 0.38, rx * 0.36, ry * 0.3, "#ffffff");
    oval(cx + rx * 0.32, cy + ry * 0.36, rx * 0.17, ry * 0.14, "#ffffff");
    if (lashes) {
      const s = x < 256 ? -1 : 1;
      line([cx + s * rx * 0.7, cy - ry * 0.7, cx + s * (rx + 22), cy - ry - 6], 11);
      line([cx + s * rx * 0.95, cy - ry * 0.2, cx + s * (rx + 26), cy - ry * 0.45], 11);
    }
  };
  const eyes = (rx?: number, ry?: number) => EX.forEach((x) => eye(x, rx, ry));
  const arcs = () => EX.forEach((x) => line([x - 34, EY + 12, x, EY - 38, x + 34, EY + 12], 20));
  const lids = () => EX.forEach((x) => line([x - 34, EY - 4, x, EY + 26, x + 34, EY - 4], 18));
  // brows: inner and outer height offsets (negative is higher)
  const brows = (inner: number, outer: number, y = 160, w = 24) => {
    line([EX[0] - 46, y + outer, EX[0] + 36, y + inner], w, browC);
    line([EX[1] + 46, y + outer, EX[1] - 36, y + inner], w, browC);
  };
  const blush = (a = 0.34) => { oval(104, 310, 42, 25, `rgba(240,100,110,${a})`); oval(408, 310, 42, 25, `rgba(240,100,110,${a})`); };
  const openMouth = (x: number, y: number, rx: number, ry: number, teeth = false) => {
    g.save();
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = MOUTH; g.fill(); g.clip();
    oval(x, y + ry * 0.8, rx * 0.72, ry * 0.55, TONGUE);
    if (teeth) { g.fillStyle = "#ffffff"; g.fillRect(x - rx, y - ry, rx * 2, ry * 0.36); }
    g.restore();
  };
  const dMouth = (w: number, d: number, teeth = true) => {
    g.save();
    g.beginPath(); g.moveTo(256 - w, MY - 22); g.quadraticCurveTo(256, MY - 14, 256 + w, MY - 22);
    g.quadraticCurveTo(256 + w * 0.82, MY - 22 + d * 1.6, 256, MY - 22 + d * 1.6); g.quadraticCurveTo(256 - w * 0.82, MY - 22 + d * 1.6, 256 - w, MY - 22);
    g.closePath(); g.fillStyle = MOUTH; g.fill(); g.clip();
    oval(256, MY - 22 + d * 1.55, w * 0.6, d * 0.55, TONGUE);
    if (teeth) { g.fillStyle = "#fff"; g.fillRect(256 - w, MY - 30, w * 2, 26); }
    g.restore();
  };
  const drop = (x: number, y: number, r: number, c = "#7fd6ff") => {
    g.fillStyle = c; g.beginPath(); g.moveTo(x, y - r * 1.9);
    g.quadraticCurveTo(x + r * 1.25, y, x, y + r); g.quadraticCurveTo(x - r * 1.25, y, x, y - r * 1.9); g.fill();
    oval(x - r * 0.3, y - r * 0.1, r * 0.22, r * 0.3, "rgba(255,255,255,0.85)");
  };

  switch (m) {
    case "neutral": brows(0, 0, 162, 18); eyes(); line([224, MY, 256, MY + 6, 288, MY], 18); break;
    case "blank": oval(EX[0], EY, 20, 20, INK); oval(EX[1], EY, 20, 20, INK); line([214, MY + 4, 298, MY + 4], 17); break;
    case "smile": brows(-4, 0, 156, 18); eyes(); blush(); line([200, MY - 18, 256, MY + 40, 312, MY - 18], 20); break;
    case "happy": brows(-8, -2, 148, 18); arcs(); blush(0.42); dMouth(72, 50); break;
    case "grin": brows(6, -6, 160); eyes(); blush(); dMouth(80, 40); break;
    case "laugh": brows(-12, 0, 146, 18); arcs(); blush(); dMouth(92, 66 + (open > 0 ? open * 12 : 0)); break;
    case "bliss": lids(); blush(0.55); dMouth(60, 40, false); break;
    case "soft": brows(-4, 2, 160, 16); lids(); blush(0.3); line([214, MY - 8, 256, MY + 24, 298, MY - 8], 18); break;
    case "serene": lids(); line([228, MY, 256, MY + 12, 284, MY], 16); break;
    case "sad":
      brows(-26, 14, 164); eyes(29, 38); line([206, MY + 30, 256, MY - 12, 306, MY + 30], 20); break;
    case "cry": {
      brows(-32, 18, 160); eyes(30, 40); line([206, MY + 34, 256, MY - 14, 306, MY + 34], 20);
      const k = tear < 0 ? 0.3 : tear;
      for (const [x, s] of [[EX[0] - 6, 1], [EX[1] + 6, 0.8]]) { line([x, EY + 42, x - 4, EY + 80 + k * 110 * s], 15, "rgba(127,214,255,0.8)"); drop(x - 4, EY + 92 + k * 110 * s, 20); }
      break;
    }
    case "determined": brows(30, -14, 162, 28); eyes(25, 31); line([212, MY + 4, 256, MY - 4, 300, MY + 2], 19); break;
    case "glare": brows(36, -20, 168, 30); EX.forEach((x) => { eye(x, 24, 24); line([x - 36, EY - 24, x + 36, EY - 24], 16); }); line([214, MY + 14, 256, MY - 4, 298, MY + 14], 19); break;
    case "strain": {
      brows(34, -18, 162, 28);
      line([EX[0] - 32, EY - 18, EX[0] + 24, EY, EX[0] - 32, EY + 18], 19);
      line([EX[1] + 32, EY - 18, EX[1] - 24, EY, EX[1] + 32, EY + 18], 19);
      g.fillStyle = "#fff"; g.strokeStyle = INK; g.lineWidth = 14; g.beginPath(); g.roundRect(186, MY - 30, 140, 66, 26); g.fill(); g.stroke();
      line([188, MY + 3, 324, MY + 3], 9);
      for (const x of [222, 256, 290]) line([x, MY - 24, x, MY + 30], 8);
      blush(0.55);
      break;
    }
    case "huss": brows(30, -16, 158, 28); eyes(23, 28); openMouth(256, MY + 14, open >= 0 ? 34 + open * 18 : 50, open >= 0 ? 18 + open * 34 : 46, true); blush(0.3); break;
    case "o": brows(-14, -8, 150, 20); eyes(); openMouth(256, MY + 8, 34, 42); break;
    case "awe":
      brows(-22, -12, 146, 18);
      for (const x of EX) { oval(x, EY, 40, 46, INK); oval(x - 13, EY - 16, 16, 18, "#fff"); oval(x + 15, EY + 16, 8, 8, "#fff"); }
      blush(0.4); openMouth(256, MY + 14, 30, 34);
      break;
    case "shocked":
      brows(-24, -16, 130, 20);
      for (const x of EX) { oval(x, EY, 50, 56, "#fff"); g.strokeStyle = INK; g.lineWidth = 13; g.beginPath(); g.ellipse(x, EY, 50, 56, 0, 0, Math.PI * 2); g.stroke(); oval(x + lx * 14, EY + ly * 12, 17, 20, INK); }
      openMouth(256, MY + 30, 38, 52);
      break;
    case "smug":
      line([EX[0] - 44, 168, EX[0] + 36, 164], 24, browC); line([EX[1] - 40, 138, EX[1] + 6, 108, EX[1] + 46, 132], 24, browC);
      EX.forEach((x) => { oval(x + 10, EY + 8, 27, 25, INK); oval(x + 2, EY + 2, 8, 8, "#fff"); line([x - 36, EY - 16, x + 42, EY - 16], 17); });
      line([206, MY - 2, 290, MY + 22, 330, MY - 30], 20);
      break;
    case "nervous":
      brows(-22, 8, 152, 20); eyes(22, 26);
      line([200, MY + 6, 226, MY - 16, 256, MY + 6], 17); line([256, MY + 6, 286, MY + 28, 312, MY + 4], 17);
      drop(428, 158, 24);
      break;
    case "worried": brows(-24, 10, 156, 22); eyes(); line([216, MY + 18, 256, MY - 6, 296, MY + 18], 18); break;
    case "pout": brows(16, -10, 166, 24); eyes(24, 28); line([232, MY + 12, 256, MY - 2, 280, MY + 12], 18); oval(104, 318, 40, 22, "rgba(240,100,110,0.5)"); oval(408, 318, 40, 22, "rgba(240,100,110,0.5)"); break;
    case "sleep": lids(); openMouth(256, MY + 8, 18, 22 + (open > 0 ? open * 10 : 0)); drop(318, MY + 34, 14, "#bfe8ff"); break;
    case "wink": brows(-2, -4, 156, 20); eye(EX[0]); line([EX[1] - 34, EY + 12, EX[1], EY - 34, EX[1] + 34, EY + 12], 20); blush(); dMouth(70, 36); break;
    case "dizzy":
      for (const x of EX) { line([x - 26, EY - 26, x + 26, EY + 26], 18); line([x + 26, EY - 26, x - 26, EY + 26], 18); }
      line([196, MY + 8, 226, MY - 10, 256, MY + 8], 16); line([256, MY + 8, 286, MY + 26, 316, MY + 8], 16);
      break;
    case "chew": brows(-8, 0, 150, 18); arcs(); blush(0.5); openMouth(256, MY + 6, 26 + (open > 0 ? open * 16 : 0), 14 + (open > 0 ? open * 16 : 0)); break;
  }
}
