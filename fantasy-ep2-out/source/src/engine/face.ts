// Anime-style painted faces. A mood picks the eyes, brows and mouth; "open" drives speech.
import * as THREE from "three";
import { canvasTex, rng } from "./kit";

export type Mood =
  | "calm" | "smile" | "soft" | "happy" | "grin" | "sad" | "cry" | "worried" | "shock" | "fear" | "determined"
  | "angry" | "strain" | "hurt" | "smirk" | "cold" | "closed" | "asleep" | "awe" | "plead" | "empty" | "laugh" | "waver" | "wicked" | "wail";

export type FaceOpts = {
  iris: string; brow: string; lashes?: boolean; coal?: number; open?: number; lookX?: number; lookY?: number;
  blink?: boolean; tear?: number; bruise?: number; blush?: number; skin?: string;
};

type Eyes = "open" | "wide" | "half" | "sharp" | "soft" | "closed" | "happy" | "squeeze" | "wink" | "droop" | "tiny";
type Brows = "flat" | "up" | "sad" | "angry" | "firm" | "raised" | "one";
type Mouth = "line" | "smile" | "bigsmile" | "frown" | "open" | "teeth" | "o" | "wobble" | "smirk" | "gritted" | "pout" | "laugh";

const MOODS: Record<Mood, [Eyes, Brows, Mouth]> = {
  calm: ["open", "flat", "line"],
  smile: ["open", "flat", "smile"],
  soft: ["soft", "up", "smile"],
  happy: ["happy", "up", "bigsmile"],
  grin: ["open", "firm", "bigsmile"],
  sad: ["droop", "sad", "frown"],
  cry: ["droop", "sad", "wobble"],
  worried: ["open", "sad", "frown"],
  shock: ["tiny", "raised", "o"],
  fear: ["wide", "sad", "wobble"],
  determined: ["sharp", "firm", "line"],
  angry: ["sharp", "angry", "teeth"],
  strain: ["squeeze", "angry", "gritted"],
  hurt: ["wink", "firm", "gritted"],
  smirk: ["half", "one", "smirk"],
  cold: ["half", "flat", "line"],
  closed: ["closed", "flat", "line"],
  asleep: ["closed", "up", "smile"],
  awe: ["wide", "raised", "o"],
  plead: ["open", "sad", "open"],
  empty: ["tiny", "flat", "line"],
  laugh: ["happy", "raised", "laugh"],
  waver: ["droop", "sad", "gritted"],
  wicked: ["open", "one", "smirk"],
  wail: ["squeeze", "sad", "open"],
};

const S = 768, K = S / 1024;
const cache = new Map<string, THREE.CanvasTexture>();

export function faceTex(mood: Mood, o: FaceOpts) {
  const q = (v: number | undefined, n: number) => Math.round((v ?? 0) * n) / n;
  const open = q(o.open, 6), lx = q(o.lookX, 4), ly = q(o.lookY, 4), tear = o.tear === undefined ? -1 : q(o.tear, 8);
  const coal = q(o.coal, 5), bruise = q(o.bruise, 4), blush = q(o.blush, 2);
  const key = [mood, o.iris, o.brow, o.lashes ? 1 : 0, coal, open, lx, ly, o.blink ? 1 : 0, tear, bruise, blush, o.skin ?? ""].join("|");
  let t = cache.get(key);
  if (!t) {
    t = canvasTex(S, S, (g) => {
      g.scale(K, K);
      drawFace(g, mood, { ...o, open, lookX: lx, lookY: ly, tear: tear < 0 ? undefined : tear, coal, bruise, blush });
    });
    cache.set(key, t);
  }
  return t;
}

const INK = "#1d1014", LIP = "#6b1c24", MOUTH_IN = "#4a0e18", TONGUE = "#e5606c";
const EYE_Y = 505, EYE_X = [318, 706], MOUTH_Y = 772;

const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return `rgb(${c.join(",")})`;
};

export function drawFace(g: CanvasRenderingContext2D, mood: Mood, o: FaceOpts) {
  let [eyes, brows, mouth] = MOODS[mood];
  if (o.blink && !["closed", "happy", "squeeze"].includes(eyes)) eyes = "closed";
  g.lineCap = "round";
  g.lineJoin = "round";
  const coal = o.coal ?? 0;
  const lx = (o.lookX ?? 0) * 26, ly = (o.lookY ?? 0) * 20;

  // cheeks
  if ((o.blush ?? 0) > 0) for (const x of [232, 792]) {
    const rg = g.createRadialGradient(x, 660, 4, x, 660, 90);
    rg.addColorStop(0, `rgba(235,90,95,${0.45 * o.blush!})`); rg.addColorStop(1, "rgba(235,90,95,0)");
    g.fillStyle = rg; g.fillRect(x - 100, 560, 200, 200);
  }
  // dark veins creeping out from the eyes when the darkness takes hold
  if (coal > 0) {
    const r = rng(33);
    g.strokeStyle = `rgba(40,4,6,${0.85 * coal})`;
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      let x = (side < 0 ? EYE_X[0] : EYE_X[1]) + side * (40 + r() * 70), y = EYE_Y + 40 + r() * 40;
      g.lineWidth = 10;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += side * (8 + r() * 26) * (i % 2 ? 1 : 0.4); y += 16 + r() * 34 * coal;
        g.lineTo(x, y); g.lineWidth = 7 - k * 1.5; g.stroke(); g.beginPath(); g.moveTo(x, y);
      }
    }
    for (const x of EYE_X) {
      const rg = g.createRadialGradient(x, EYE_Y, 30, x, EYE_Y, 190);
      rg.addColorStop(0, `rgba(60,0,0,${0.55 * coal})`); rg.addColorStop(1, "rgba(60,0,0,0)");
      g.fillStyle = rg; g.fillRect(x - 200, EYE_Y - 200, 400, 400);
    }
  }

  const eye = (i: number, kind: Eyes) => {
    const x = EYE_X[i], side = i === 0 ? -1 : 1; // side: which way the outer corner points
    const P = (dx: number, dy: number): [number, number] => [x + dx * side, EYE_Y + dy];
    const stroke = (pts: [number, number][], w: number, color = INK) => {
      g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(...pts[0]);
      if (pts.length === 4) g.bezierCurveTo(...pts[1], ...pts[2], ...pts[3]);
      else if (pts.length === 3) g.quadraticCurveTo(...pts[1], ...pts[2]);
      else for (let k = 1; k < pts.length; k++) g.lineTo(...pts[k]);
      g.stroke();
    };
    if (kind === "closed") {
      stroke([P(104, 2), P(40, 46), P(-44, 46), P(-92, 6)], 26);
      stroke([P(96, 8), P(116, -6), P(124, -22)], 14);
      if (o.lashes) for (const dx of [70, 30]) stroke([P(dx, 30), P(dx + 16, 52), P(dx + 22, 62)], 10);
      return;
    }
    if (kind === "happy") {
      stroke([P(100, 26), P(50, -52), P(-40, -52), P(-92, 26)], 30);
      return;
    }
    if (kind === "squeeze") {
      stroke([P(86, -44), P(-60, 8), P(90, 40)], 28);
      return;
    }
    if (kind === "wink" && i === 1) {
      stroke([P(100, 0), P(40, 36), P(-40, 30), P(-92, -4)], 28);
      return;
    }
    // lid shape per kind: [outer corner y, upper control heights, inner corner y, lower depth]
    let oy = -8, u1 = -112, u2 = -104, iy = 10, low = 78, lid = 0;
    if (kind === "wide") { u1 = -138; u2 = -132; low = 96; }
    if (kind === "tiny") { u1 = -128; u2 = -124; low = 92; }
    if (kind === "half") { oy = -20; u1 = -60; u2 = -52; lid = 1; low = 70; }
    if (kind === "sharp" || kind === "wink") { oy = -48; u1 = -86; u2 = -62; iy = 22; low = 64; }
    if (kind === "soft") { oy = 10; u1 = -92; u2 = -100; low = 66; }
    if (kind === "droop") { oy = 26; u1 = -78; u2 = -112; iy = -2; low = 76; }
    const top: [number, number][] = [P(108, oy), P(62, u1), P(-42, u2), P(-90, iy)];
    g.save();
    g.beginPath();
    g.moveTo(...top[0]); g.bezierCurveTo(...top[1], ...top[2], ...top[3]);
    g.bezierCurveTo(...P(-62, low), ...P(70, low + 8), ...top[0]);
    g.closePath();
    g.fillStyle = coal > 0.5 ? "#12040a" : "#fdfbfa";
    g.fill();
    g.clip();
    // shadow of the lid on the white
    const sg = g.createLinearGradient(0, EYE_Y - 90, 0, EYE_Y + 10);
    sg.addColorStop(0, coal > 0.5 ? "rgba(80,0,0,0.9)" : "rgba(120,110,140,0.45)");
    sg.addColorStop(1, "rgba(120,110,140,0)");
    g.fillStyle = sg; g.fillRect(x - 130, EYE_Y - 140, 260, 160);

    const ir = kind === "tiny" ? 46 : kind === "wide" ? 70 : 76;
    const cx = x + lx - side * 4, cy = EYE_Y + ly + (kind === "half" ? 8 : kind === "sharp" ? -4 : 2);
    if (coal > 0.5) {
      const rg = g.createRadialGradient(cx, cy, 4, cx, cy, ir);
      rg.addColorStop(0, "#fff6c0"); rg.addColorStop(0.3, "#ffb426"); rg.addColorStop(0.72, "#e8440c"); rg.addColorStop(1, "#5a0800");
      g.fillStyle = rg; g.beginPath(); g.ellipse(cx, cy, ir * 0.82, ir * 0.92, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#1a0200"; g.beginPath(); g.ellipse(cx, cy, 10, ir * 0.55, 0, 0, Math.PI * 2); g.fill();
    } else {
      const ig = g.createLinearGradient(0, cy - ir, 0, cy + ir);
      ig.addColorStop(0, shade(o.iris, -0.62)); ig.addColorStop(0.55, o.iris); ig.addColorStop(1, shade(o.iris, 0.45));
      g.fillStyle = ig; g.beginPath(); g.ellipse(cx, cy, ir, ir * 1.1, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = shade(o.iris, -0.72); g.lineWidth = 10; g.stroke();
      g.strokeStyle = shade(o.iris, 0.3); g.lineWidth = 6;
      g.beginPath(); g.ellipse(cx, cy + 6, ir * 0.66, ir * 0.72, 0, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
      g.fillStyle = "#140a0c";
      const pr = kind === "tiny" ? 16 : 34;
      g.beginPath(); g.ellipse(cx, cy - 4, pr, pr * 1.15, 0, 0, Math.PI * 2); g.fill();
      if (mood !== "empty" && mood !== "cold") {
        g.fillStyle = "#ffffff";
        g.beginPath(); g.ellipse(cx - 30, cy - 34, 22, 27, -0.4, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(cx + 30, cy + 34, 10, 10, 0, 0, Math.PI * 2); g.fill();
        if (mood === "awe" || mood === "cry" || mood === "plead" || mood === "waver") {
          g.beginPath(); g.ellipse(cx + 34, cy - 14, 9, 9, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = "rgba(200,230,255,0.55)";
          g.beginPath(); g.ellipse(cx, cy + 50, 48, 18, 0, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.restore();
    // lids
    stroke(top, 30);
    stroke([P(100, oy + 2), P(122, oy - 8), P(132, oy - 24)], 17);
    if (lid) stroke([P(92, oy - 40), P(0, -96), P(-80, -40)], 9, shade(o.brow, 0.1));
    stroke([P(80, low - 10), P(30, low + 8), P(-20, low + 4)], 9, shade(o.brow, -0.1));
    if (o.lashes) { stroke([P(90, oy - 16), P(124, oy - 34), P(140, oy - 56)], 12); stroke([P(62, oy - 40), P(92, oy - 66), P(100, oy - 84)], 11); }
  };
  eye(0, eyes);
  eye(1, eyes === "wink" ? "wink" : eyes);
  if (eyes === "wink") { /* left stays sharp */ }

  // brows: [outer y, mid y, inner y] relative to 350
  const brow = (i: number) => {
    const x = EYE_X[i], side = i === 0 ? -1 : 1;
    let kind = brows;
    if (kind === "one") kind = i === 0 ? "flat" : "raised";
    let y = { flat: [356, 334, 350], up: [352, 318, 334], sad: [378, 342, 306], angry: [306, 344, 398], firm: [326, 340, 378], raised: [318, 280, 300], one: [0, 0, 0] }[kind];
    if (mood === "shock" || mood === "awe") y = y.map((v) => v - 22);
    const col = shade(o.brow, -0.25);
    g.fillStyle = col;
    g.beginPath();
    const ox = x + side * 112, ix = x - side * 84;
    g.moveTo(ox, y[0]);
    g.quadraticCurveTo(x + side * 24, y[1] - 20, ix, y[2] - 17);
    g.quadraticCurveTo(x - side * 94, y[2], ix, y[2] + 17);
    g.quadraticCurveTo(x + side * 24, y[1] + 18, ox, y[0]);
    g.fill();
  };
  brow(0); brow(1);

  // nose: a small shaded wedge
  g.strokeStyle = "rgba(120,50,30,0.55)"; g.lineWidth = 12;
  g.beginPath(); g.moveTo(520, 628); g.lineTo(534, 662); g.lineTo(510, 668); g.stroke();

  // mouth
  const open = o.open ?? 0;
  const inside = (path: () => void, teeth: boolean, tongue: boolean, cy: number, h: number) => {
    g.save();
    g.beginPath(); path(); g.closePath();
    g.fillStyle = MOUTH_IN; g.fill(); g.clip();
    if (teeth) { g.fillStyle = "#fbf6f0"; g.fillRect(400, cy - h, 224, h * 0.42 + 6); }
    if (tongue) { g.fillStyle = TONGUE; g.beginPath(); g.ellipse(512, cy + h * 0.82, 66, h * 0.5 + 4, 0, 0, Math.PI * 2); g.fill(); }
    g.restore();
    g.strokeStyle = LIP; g.lineWidth = 10; g.beginPath(); path(); g.closePath(); g.stroke();
  };
  const curve = (pts: number[], w: number) => {
    g.strokeStyle = LIP; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]);
    g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); g.stroke();
  };
  const talkShape = open > 0.08 && !["o", "laugh", "teeth"].includes(mouth);
  if (talkShape) {
    const h = 16 + open * 62, w = 56 + open * 22, dip = mouth === "frown" || mouth === "wobble" ? 10 : 0;
    inside(() => {
      g.moveTo(512 - w, MOUTH_Y - 8 + dip);
      g.quadraticCurveTo(512, MOUTH_Y - 20 - dip, 512 + w, MOUTH_Y - 8 + dip);
      g.quadraticCurveTo(512, MOUTH_Y - 8 + h * 1.7, 512 - w, MOUTH_Y - 8 + dip);
    }, open > 0.35, open > 0.45, MOUTH_Y + h * 0.35, h * 0.8);
  } else if (mouth === "line") curve([466, MOUTH_Y, 512, MOUTH_Y + 8, 558, MOUTH_Y - 2], 15);
  else if (mouth === "smile") { curve([448, MOUTH_Y - 16, 512, MOUTH_Y + 46, 578, MOUTH_Y - 20], 16); curve([438, MOUTH_Y - 26, 446, MOUTH_Y - 18, 456, MOUTH_Y - 10], 9); }
  else if (mouth === "bigsmile") inside(() => { g.moveTo(436, MOUTH_Y - 22); g.quadraticCurveTo(512, MOUTH_Y - 6, 588, MOUTH_Y - 24); g.quadraticCurveTo(562, MOUTH_Y + 68, 512, MOUTH_Y + 70); g.quadraticCurveTo(462, MOUTH_Y + 68, 436, MOUTH_Y - 22); }, true, true, MOUTH_Y + 20, 46);
  else if (mouth === "frown") curve([460, MOUTH_Y + 20, 512, MOUTH_Y - 18, 564, MOUTH_Y + 20], 15);
  else if (mouth === "open") inside(() => { g.ellipse(512, MOUTH_Y + 8, 40, 30, 0, 0, Math.PI * 2); }, false, true, MOUTH_Y + 8, 30);
  else if (mouth === "o") inside(() => { g.ellipse(512, MOUTH_Y + 16, 34 + open * 8, 44 + open * 14, 0, 0, Math.PI * 2); }, false, true, MOUTH_Y + 16, 44);
  else if (mouth === "wobble") {
    g.strokeStyle = LIP; g.lineWidth = 15; g.beginPath(); g.moveTo(452, MOUTH_Y + 14);
    g.quadraticCurveTo(474, MOUTH_Y - 16, 494, MOUTH_Y + 2); g.quadraticCurveTo(514, MOUTH_Y + 18, 534, MOUTH_Y - 2); g.quadraticCurveTo(554, MOUTH_Y - 16, 572, MOUTH_Y + 14); g.stroke();
  } else if (mouth === "smirk") { curve([456, MOUTH_Y + 6, 530, MOUTH_Y + 22, 584, MOUTH_Y - 30], 16); curve([578, MOUTH_Y - 42, 588, MOUTH_Y - 32, 596, MOUTH_Y - 22], 9); }
  else if (mouth === "gritted" || mouth === "teeth") {
    const h = mouth === "teeth" ? 34 + open * 36 : 28;
    const path = () => { g.moveTo(438, MOUTH_Y - 18); g.quadraticCurveTo(512, MOUTH_Y - 30, 586, MOUTH_Y - 18); g.quadraticCurveTo(576, MOUTH_Y + h, 512, MOUTH_Y + h + 6); g.quadraticCurveTo(448, MOUTH_Y + h, 438, MOUTH_Y - 18); };
    g.save(); g.beginPath(); path(); g.closePath();
    g.fillStyle = mouth === "teeth" && open > 0.2 ? MOUTH_IN : "#fbf6f0"; g.fill(); g.clip();
    g.fillStyle = "#fbf6f0"; g.fillRect(430, MOUTH_Y - 34, 170, 30);
    if (mouth === "teeth") g.fillRect(430, MOUTH_Y + h - 14, 170, 30);
    g.strokeStyle = "rgba(90,30,40,0.75)"; g.lineWidth = 7;
    if (mouth === "gritted") { g.beginPath(); g.moveTo(430, MOUTH_Y + 2); g.lineTo(594, MOUTH_Y + 2); g.stroke(); }
    for (const x of [474, 512, 550]) { g.beginPath(); g.moveTo(x, MOUTH_Y - 30); g.lineTo(x, MOUTH_Y - 4); g.stroke(); }
    g.restore();
    g.strokeStyle = LIP; g.lineWidth = 11; g.beginPath(); path(); g.closePath(); g.stroke();
  } else if (mouth === "pout") curve([478, MOUTH_Y + 10, 512, MOUTH_Y - 6, 546, MOUTH_Y + 10], 15);
  else if (mouth === "laugh") inside(() => { g.moveTo(424, MOUTH_Y - 30); g.quadraticCurveTo(512, MOUTH_Y - 8, 600, MOUTH_Y - 30); g.quadraticCurveTo(566, MOUTH_Y + 96, 512, MOUTH_Y + 98); g.quadraticCurveTo(458, MOUTH_Y + 96, 424, MOUTH_Y - 30); }, true, true, MOUTH_Y + 30, 66);

  // bruises and scratches from the fight
  const br = o.bruise ?? 0;
  if (br > 0) {
    const spot = (x: number, y: number, r: number, c: string) => { const rg = g.createRadialGradient(x, y, 2, x, y, r); rg.addColorStop(0, c); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); };
    spot(790, 652, 80, `rgba(150,40,90,${0.6 * br})`);
    g.strokeStyle = `rgba(150,20,25,${br})`; g.lineWidth = 11;
    for (const [a, b, c, d] of [[196, 626, 268, 672], [214, 612, 280, 648]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    if (br > 0.5) { g.beginPath(); g.moveTo(600, 786); g.quadraticCurveTo(606, 820, 598, 850); g.stroke(); spot(300, 850, 60, "rgba(70,40,30,0.5)"); spot(690, 320, 50, "rgba(70,40,30,0.45)"); }
  }

  // tears
  if (o.tear !== undefined) {
    const k = o.tear;
    for (const [i, x] of [[0, EYE_X[0] - 40], [1, EYE_X[1] + 46]] as const) {
      const y0 = EYE_Y + 66, y1 = y0 + 26 + k * (190 - i * 40);
      g.strokeStyle = "rgba(170,220,255,0.75)"; g.lineWidth = 20;
      g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + (i ? 14 : -14), (y0 + y1) / 2, x + (i ? 4 : -4), y1); g.stroke();
      g.fillStyle = "rgba(190,230,255,0.95)";
      g.beginPath(); g.ellipse(x + (i ? 4 : -4), y1 + 8, 19, 23, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(x + (i ? -1 : -9), y1, 6, 8, 0, 0, Math.PI * 2); g.fill();
    }
  }
}

/** Spikes of the hero's hair, as a smoke silhouette: a parted fringe over the brow and locks at the sides. */
function smokeHair(g: CanvasRenderingContext2D) {
  const lock = (x0: number, y0: number, x1: number, y1: number, w: number, bend = 0.16) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const mx = x0 + dx * 0.5 + nx * l * bend, my = y0 + dy * 0.5 + ny * l * bend;
    g.fillStyle = "#11241f";
    g.beginPath();
    g.moveTo(x0 + nx * w, y0 + ny * w);
    g.quadraticCurveTo(mx + nx * w * 0.6, my + ny * w * 0.6, x1, y1);
    g.quadraticCurveTo(mx - nx * w * 0.6, my - ny * w * 0.6, x0 - nx * w, y0 - ny * w);
    g.closePath(); g.fill();
    // one lit strand down the middle of each lock
    g.strokeStyle = "rgba(125,235,192,0.4)"; g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(x0 + dx * 0.12, y0 + dy * 0.12); g.quadraticCurveTo(mx, my, x0 + dx * 0.82, y0 + dy * 0.82); g.stroke();
  };
  // crown, mostly under the hat
  g.fillStyle = "#11241f"; g.beginPath(); g.ellipse(512, 236, 352, 96, 0, 0, Math.PI * 2); g.fill();
  // locks fanning out past the sides of the head
  lock(250, 250, 66, 300, 62, 0.2); lock(774, 250, 958, 290, 62, -0.2);
  lock(214, 290, 92, 440, 52, 0.18); lock(810, 290, 940, 430, 52, -0.18);
  lock(196, 300, 186, 590, 46, -0.08); lock(828, 300, 846, 570, 46, 0.08);
  // the fringe, parted off centre, with the brow showing between the locks
  lock(330, 230, 226, 440, 60, 0.14); lock(424, 224, 352, 344, 52, 0.12); lock(520, 222, 436, 372, 46, 0.14);
  lock(540, 222, 612, 318, 40, -0.12); lock(640, 226, 718, 366, 52, -0.14); lock(724, 236, 812, 430, 56, -0.14);
}

/** The face under the hat: the hero's own face, painted exactly as his is, drained to smoke, with burning eyes. */
export function smokeFaceTex(mouth: "smile" | "open" | "grin", open = 0) {
  const q = Math.round(open * 6) / 6;
  const key = "smoke|" + mouth + q;
  let t = cache.get(key);
  if (!t) {
    const own = document.createElement("canvas");
    own.width = own.height = 1024;
    const f = own.getContext("2d", { willReadFrequently: true })!;
    drawFace(f, mouth === "grin" ? "grin" : "wicked", { iris: "#27a06c", brow: "#4a2c1e", open: mouth === "open" ? q : 0 });
    const img = f.getImageData(0, 0, 1024, 1024), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      if (gg > r * 1.3 && gg > 50) { d[i] = r * 0.6; d[i + 1] = Math.min(255, gg * 1.45 + 45); d[i + 2] = Math.min(255, b * 1.25 + 30); }
      else { const l = 0.3 * r + 0.59 * gg + 0.11 * b; d[i] = l * 0.7; d[i + 1] = l * 0.98; d[i + 2] = l * 0.9; }
    }
    f.putImageData(img, 0, 0);
    t = canvasTex(1024, 1024, (g) => {
      const head = (grow: number) => { g.beginPath(); g.roundRect(166 - grow, 232 - grow, 692 + grow * 2, 712 + grow * 2, 250 + grow); };
      // ragged smoke round a head shaped like his
      const r = rng(5);
      for (let i = 0; i < 90; i++) {
        const a = r() * Math.PI * 2, x = 512 + Math.cos(a) * (330 + r() * 70), y = 590 + Math.sin(a) * (340 + r() * 60), s = 45 + r() * 85;
        const rg = g.createRadialGradient(x, y, 2, x, y, s);
        rg.addColorStop(0, "rgba(30,52,46,0.6)"); rg.addColorStop(1, "rgba(30,52,46,0)");
        g.fillStyle = rg; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
      head(0);
      const skin = g.createRadialGradient(512, 640, 80, 512, 600, 470);
      skin.addColorStop(0, "#5f8377"); skin.addColorStop(0.7, "#456359"); skin.addColorStop(1, "#263c36");
      g.fillStyle = skin; g.fill();
      g.save(); head(0); g.clip();
      for (let i = 0; i < 130; i++) {
        const x = 170 + r() * 690, y = 240 + r() * 700, s = 25 + r() * 75;
        const rg = g.createRadialGradient(x, y, 2, x, y, s);
        const c = r() < 0.5 ? "10,22,19" : "170,230,205";
        rg.addColorStop(0, `rgba(${c},0.16)`); rg.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = rg; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
      g.restore();
      for (const x of EYE_X) {
        const halo = g.createRadialGradient(x, EYE_Y, 20, x, EYE_Y, 200);
        halo.addColorStop(0, "rgba(90,255,185,0.55)"); halo.addColorStop(1, "rgba(90,255,185,0)");
        g.fillStyle = halo; g.fillRect(x - 210, EYE_Y - 210, 420, 420);
      }
      g.drawImage(own, 0, 0);
      smokeHair(g);
      // the edges drift off into smoke
      for (let i = 0; i < 40; i++) {
        const a = Math.PI * (0.05 + r() * 0.9), x = 512 + Math.cos(a) * (300 + r() * 110), y = 640 + Math.sin(a) * (270 + r() * 90), s = 40 + r() * 70;
        const rg = g.createRadialGradient(x, y, 2, x, y, s);
        rg.addColorStop(0, "rgba(14,28,25,0.55)"); rg.addColorStop(1, "rgba(14,28,25,0)");
        g.fillStyle = rg; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
    });
    cache.set(key, t);
  }
  return t;
}
