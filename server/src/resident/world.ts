import { Rng } from '../util/rng.js';
import { W, H, START, T, type NodeKind, type ResNode, type ResidentState, type Piece, timeAt, type GameTime, type Season } from './state.js';
import { PIECES } from './data.js';

// ------------------------------------------------------------------ generation
function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(seed: number, x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash2(seed, xi, yi), b = hash2(seed, xi + 1, yi), c = hash2(seed, xi, yi + 1), d = hash2(seed, xi + 1, yi + 1);
  const u = s(xf), v = s(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export interface Generated { terrain: Uint8Array; nodes: ResNode[] }
const idx = (x: number, y: number) => y * W + x;
const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

export function generateWorld(seed: number): Generated {
  const rng = new Rng(seed);
  const terrain = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const e = vnoise(seed, x / 9, y / 9) * 0.7 + vnoise(seed + 7, x / 4, y / 4) * 0.3;
      const m = vnoise(seed + 13, x / 8, y / 8);
      let t: T = T.Grass;
      if (e > 0.64) t = T.Rock;
      else if (m > 0.55 && e > 0.3) t = T.Forest;
      terrain[idx(x, y)] = t;
    }
  // the clearing where it wakes
  for (let y = START.y - 5; y <= START.y + 5; y++) for (let x = START.x - 5; x <= START.x + 5; x++) if (inb(x, y) && Math.hypot(x - START.x, y - START.y) <= 5.2) terrain[idx(x, y)] = T.Grass;
  // a pond 9-13 tiles away
  const ang = rng.next() * Math.PI * 2;
  const pr = 9 + rng.next() * 4;
  const px = Math.round(START.x + Math.cos(ang) * pr), py = Math.round(START.y + Math.sin(ang) * pr);
  const rx = 3 + rng.next() * 1.5, ry = 2.5 + rng.next() * 1.5;
  for (let y = py - 6; y <= py + 6; y++)
    for (let x = px - 6; x <= px + 6; x++) {
      if (!inb(x, y)) continue;
      const d = ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2;
      if (d <= 1) terrain[idx(x, y)] = T.Water;
      else if (d <= 1.9 && terrain[idx(x, y)] !== T.Water) terrain[idx(x, y)] = rng.chance(0.25) ? T.Clay : T.Shore;
    }
  // a stream leaving the pond away from the start (so the start side is never cut off from the pond)
  let sx = px, sy = py;
  const dirx = Math.sign(px - START.x) || 1, diry = Math.sign(py - START.y) || 1;
  for (let i = 0; i < 40; i++) {
    sx += rng.chance(0.55) ? dirx : 0;
    sy += rng.chance(0.55) ? diry : 0;
    if (rng.chance(0.3)) sx += rng.pick([-1, 1]);
    if (!inb(sx, sy)) break;
    if (Math.hypot(sx - START.x, sy - START.y) < 8) continue;
    terrain[idx(sx, sy)] = T.Water;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inb(sx + ox, sy + oy) && terrain[idx(sx + ox, sy + oy)] !== T.Water && rng.chance(0.5)) terrain[idx(sx + ox, sy + oy)] = T.Shore;
  }
  // -------- resource nodes
  const nodes: ResNode[] = [];
  const taken = new Set<number>();
  taken.add(idx(START.x, START.y));
  const reach = reachable(terrain, START.x, START.y, new Set());
  const place = (kind: NodeKind, count: number, ok: (t: T, x: number, y: number) => boolean, max: number, opts: { near?: number; onlyReach?: boolean } = {}) => {
    let placed = 0;
    for (let tries = 0; tries < 4000 && placed < count; tries++) {
      const x = rng.int(1, W - 2), y = rng.int(1, H - 2);
      const i = idx(x, y);
      if (taken.has(i)) continue;
      const t = terrain[i] as T;
      if (t === T.Water || !ok(t, x, y)) continue;
      if (Math.hypot(x - START.x, y - START.y) < 2.5) continue;
      if (opts.onlyReach && !reach.has(i)) continue;
      if (opts.near !== undefined && Math.hypot(x - START.x, y - START.y) > opts.near) continue;
      taken.add(i);
      nodes.push({ id: nodes.length + 1, kind, x, y, amount: max, max, ...(kind === 'tree' ? { logs: 2 } : {}) });
      placed++;
    }
  };
  const nearWater = (x: number, y: number) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inb(x + dx, y + dy) && terrain[idx(x + dx, y + dy)] === T.Water) return true; return false; };
  // essentials: guaranteed on the start side and within a reasonable walk
  place('berry_bush', 5, (t) => t !== T.Rock, 6, { near: 13, onlyReach: true });
  place('tree', 10, (t) => t === T.Forest || t === T.Grass, 8, { near: 10, onlyReach: true });
  place('rock', 4, () => true, 10, { near: 15, onlyReach: true });
  place('flint', 3, () => true, 6, { near: 16, onlyReach: true });
  place('reeds', 4, (t) => t === T.Shore, 8, { onlyReach: true });
  place('fruit_tree', 2, (t) => t !== T.Rock, 6, { near: 18, onlyReach: true });
  place('nut_tree', 2, (t) => t !== T.Rock, 6, { near: 18, onlyReach: true });
  place('herb', 3, (t) => t !== T.Rock, 5, { near: 16, onlyReach: true });
  place('mushroom', 4, (t) => t === T.Forest, 4, { near: 20, onlyReach: true });
  place('grain', 4, (t) => t === T.Grass, 6, { near: 20, onlyReach: true });
  place('clay_pit', 2, (t) => t === T.Clay || t === T.Shore, 8, { onlyReach: true });
  place('fish_spot', 2, (t, x, y) => t === T.Shore && nearWater(x, y), 4, { onlyReach: true });
  place('sand', 3, (t) => t === T.Shore, 12, { onlyReach: true });
  // the wider world
  place('tree', 160, (t) => t === T.Forest, 8);
  place('tree', 24, (t) => t === T.Grass, 8);
  place('berry_bush', 8, (t) => t !== T.Rock, 6);
  place('fruit_tree', 6, (t) => t !== T.Rock, 6);
  place('nut_tree', 6, (t) => t !== T.Rock, 6);
  place('mushroom', 10, (t) => t === T.Forest, 4);
  place('herb', 10, (t) => t !== T.Rock, 5);
  place('grain', 8, (t) => t === T.Grass, 6);
  place('rock', 16, (t) => t === T.Rock || t === T.Grass, 10);
  place('flint', 6, (t) => t === T.Rock, 6);
  place('reeds', 10, (t) => t === T.Shore, 8);
  place('clay_pit', 4, (t) => t === T.Clay, 8);
  place('fish_spot', 4, (t, x, y) => t === T.Shore && nearWater(x, y), 4);
  place('sand', 6, (t) => t === T.Shore, 12);
  return { terrain, nodes };
}

function reachable(terrain: Uint8Array, sx: number, sy: number, blocked: Set<number>): Set<number> {
  const seen = new Set<number>([idx(sx, sy)]);
  const q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inb(nx, ny)) continue;
      const i = idx(nx, ny);
      if (seen.has(i) || terrain[i] === T.Water || blocked.has(i)) continue;
      seen.add(i);
      q.push([nx, ny]);
    }
  }
  return seen;
}

// ------------------------------------------------------------------ seasonal behaviour of resources
const SEASON_FACTOR: Record<NodeKind, Record<Season, number>> = {
  berry_bush: { spring: 0.6, summer: 1, autumn: 0.8, winter: 0 },
  fruit_tree: { spring: 0.2, summer: 0.8, autumn: 1, winter: 0 },
  nut_tree: { spring: 0, summer: 0.3, autumn: 1, winter: 0.1 },
  mushroom: { spring: 0.7, summer: 0.3, autumn: 1, winter: 0 },
  herb: { spring: 1, summer: 0.8, autumn: 0.3, winter: 0 },
  grain: { spring: 0.2, summer: 0.6, autumn: 1, winter: 0 },
  reeds: { spring: 1, summer: 1, autumn: 0.7, winter: 0.2 },
  fish_spot: { spring: 1, summer: 1, autumn: 1, winter: 0.5 },
  tree: { spring: 1, summer: 1, autumn: 0.8, winter: 0.3 },
  rock: { spring: 0.2, summer: 0.2, autumn: 0.2, winter: 0.2 },
  flint: { spring: 0.1, summer: 0.1, autumn: 0.1, winter: 0.1 },
  clay_pit: { spring: 0.4, summer: 0.4, autumn: 0.4, winter: 0.2 },
  sand: { spring: 1, summer: 1, autumn: 1, winter: 1 },
};
const REGROW: Record<NodeKind, number> = { berry_bush: 1.2, fruit_tree: 1, nut_tree: 0.8, mushroom: 0.8, herb: 0.8, grain: 0.8, reeds: 2, fish_spot: 1, tree: 3, rock: 0.4, flint: 0.2, clay_pit: 0.4, sand: 2 };
export const NODE_ITEM: Record<NodeKind, string> = { tree: 'branch', berry_bush: 'berries', fruit_tree: 'fruit', nut_tree: 'nuts', mushroom: 'mushrooms', herb: 'herbs', grain: 'grain', reeds: 'reeds', fish_spot: 'fish', rock: 'stone', flint: 'flint', clay_pit: 'clay', sand: 'sand' };

// ------------------------------------------------------------------ the live world
export class ResidentWorld {
  readonly terrain: Uint8Array;
  readonly base: ResNode[];
  private baseById = new Map<number, ResNode>();
  rng: Rng;
  constructor(public state: ResidentState, gen?: Generated) {
    const g = gen ?? generateWorld(state.seed);
    this.terrain = g.terrain;
    this.base = g.nodes;
    for (const n of g.nodes) this.baseById.set(n.id, n);
    this.rng = new Rng(state.rng);
  }
  syncRng() { this.state.rng = this.rng.state; }
  get time(): GameTime { return timeAt(this.state.tick); }

  // ---- nodes (base nodes + persisted deltas + extra nodes)
  node(id: number): (ResNode & { dead?: boolean }) | undefined {
    const b = this.baseById.get(id);
    if (b) {
      const d = this.state.nodeDelta[id];
      return { ...b, amount: d ? d.a : b.amount, logs: b.logs !== undefined ? (d?.l ?? b.logs) : undefined, dead: (d?.d ?? 0) >= 3 };
    }
    const e = this.state.extraNodes.find((n) => n.id === id);
    return e ? { ...e } : undefined;
  }
  allNodes(): Array<ResNode & { dead?: boolean }> {
    const out: Array<ResNode & { dead?: boolean }> = [];
    for (const b of this.base) out.push(this.node(b.id)!);
    for (const e of this.state.extraNodes) out.push({ ...e });
    return out;
  }
  setAmount(id: number, amount: number, logs?: number) {
    const b = this.baseById.get(id);
    if (b) {
      const d = (this.state.nodeDelta[id] ??= { a: b.amount });
      d.a = amount;
      if (logs !== undefined) d.l = logs;
      if (amount <= 0) d.d = (d.d ?? 0) + 1; // each time it is stripped bare counts against it
      if (d.a === b.amount && !d.d && d.l === undefined) delete this.state.nodeDelta[id];
    } else {
      const e = this.state.extraNodes.find((n) => n.id === id);
      if (e) e.amount = amount;
    }
  }
  nodesNear(x: number, y: number, r: number): Array<ResNode & { dead?: boolean }> {
    return this.allNodes().filter((n) => !n.dead && Math.hypot(n.x - x, n.y - y) <= r);
  }
  nearestNode(kind: NodeKind, x: number, y: number, opts: { needAmount?: boolean; maxDist?: number } = {}) {
    let best: (ResNode & { dead?: boolean }) | undefined;
    let bd = opts.maxDist ?? 999;
    for (const n of this.allNodes()) {
      if (n.kind !== kind || n.dead) continue;
      if (opts.needAmount && n.amount < 1 && !(kind === 'tree' && (n.logs ?? 0) > 0)) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** Daily regrowth: seasonal, and a node stripped bare three times is gone for good. */
  regrow() {
    const season = this.time.season;
    for (const b of this.base) {
      const n = this.node(b.id)!;
      if (n.dead) continue;
      const f = SEASON_FACTOR[n.kind][season];
      let a = n.amount;
      // out of season, a few things slowly wither back
      if (f === 0 && ['berry_bush', 'fruit_tree', 'mushroom', 'herb', 'grain'].includes(n.kind) && a > 0 && this.rng.chance(0.3)) a = Math.max(0, a - 1);
      else if (f > 0) a = Math.min(n.max, a + REGROW[n.kind] * f + (this.rng.chance((REGROW[n.kind] * f) % 1) ? 1 : 0) - (REGROW[n.kind] * f) % 1);
      a = Math.round(a * 10) / 10;
      let logs = n.logs;
      if (n.kind === 'tree' && logs !== undefined && logs < 2 && this.rng.chance(0.12)) logs += 1;
      if (a !== n.amount || logs !== n.logs) this.regrowSet(b.id, a, logs);
    }
  }
  private regrowSet(id: number, a: number, logs?: number) {
    const b = this.baseById.get(id)!;
    const d = (this.state.nodeDelta[id] ??= { a: b.amount });
    d.a = a;
    if (logs !== undefined) d.l = logs;
    if (d.a === b.amount && !d.d && (d.l === undefined || d.l === b.logs)) delete this.state.nodeDelta[id];
  }

  // ---- terrain & structures
  terrainAt(x: number, y: number): T { return this.terrain[idx(x, y)] as T; }
  pieceAt(x: number, y: number, fn?: string): Piece | undefined {
    return this.state.structures.find((p) => p.x === x && p.y === y && (!fn || PIECES[p.kind]?.fn === fn));
  }
  piecesAt(x: number, y: number): Piece[] { return this.state.structures.filter((p) => p.x === x && p.y === y); }
  private solidFns = new Set(['wall', 'fence', 'fire', 'storage', 'table', 'bed', 'workbench', 'well', 'display', 'easel', 'garden', 'sign', 'lamp']);
  walkable(x: number, y: number): boolean {
    if (!inb(x, y)) return false;
    const t = this.terrainAt(x, y);
    if (t === T.Water && !this.state.structures.some((p) => p.x === x && p.y === y && PIECES[p.kind]?.fn === 'bridge')) return false;
    for (const p of this.piecesAt(x, y)) if (this.solidFns.has(PIECES[p.kind]?.fn) && p.hp > 0) return false;
    return true;
  }
  isWaterAdjacent(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inb(x + dx, y + dy) && this.terrainAt(x + dx, y + dy) === T.Water) return true;
    return false;
  }
  nearestWater(x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bd = 1e9;
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      if (this.terrain[idx(xx, yy)] !== T.Water) continue;
      const d = Math.hypot(xx - x, yy - y);
      if (d < bd) { bd = d; best = { x: xx, y: yy }; }
    }
    if (!best) return null;
    // stand on the walkable tile beside it
    let stand: { x: number; y: number } | null = null;
    let sd = 1e9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const sx = best.x + dx, sy = best.y + dy;
      if (!this.walkable(sx, sy)) continue;
      const d = Math.hypot(sx - x, sy - y);
      if (d < sd) { sd = d; stand = { x: sx, y: sy }; }
    }
    return stand;
  }

  /** A* over walkable tiles (8-neighbour, no corner cutting). Returns tiles excluding the start, or null. */
  path(from: { x: number; y: number }, to: { x: number; y: number }, maxExpand = 6000): Array<{ x: number; y: number }> | null {
    if (from.x === to.x && from.y === to.y) return [];
    if (!this.walkable(to.x, to.y)) return null;
    const key = (x: number, y: number) => y * W + x;
    const open = new Map<number, { x: number; y: number; g: number; f: number; p: number }>();
    const closed = new Map<number, number>();
    const h = (x: number, y: number) => Math.max(Math.abs(x - to.x), Math.abs(y - to.y)) + 0.4 * Math.min(Math.abs(x - to.x), Math.abs(y - to.y));
    open.set(key(from.x, from.y), { ...from, g: 0, f: h(from.x, from.y), p: -1 });
    let expanded = 0;
    while (open.size && expanded++ < maxExpand) {
      let cur: { x: number; y: number; g: number; f: number; p: number } | null = null;
      let ck = -1;
      for (const [k, v] of open) if (!cur || v.f < cur.f) { cur = v; ck = k; }
      open.delete(ck);
      closed.set(ck, cur!.p);
      if (cur!.x === to.x && cur!.y === to.y) {
        const out: Array<{ x: number; y: number }> = [];
        let k = ck;
        while (k !== key(from.x, from.y)) { out.push({ x: k % W, y: Math.floor(k / W) }); k = closed.get(k)!; }
        return out.reverse();
      }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cur!.x + dx, ny = cur!.y + dy;
        if (!this.walkable(nx, ny)) continue;
        if (dx && dy && (!this.walkable(cur!.x + dx, cur!.y) || !this.walkable(cur!.x, cur!.y + dy))) continue;
        const nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const g = cur!.g + (dx && dy ? 1.41 : 1) * (this.terrainAt(nx, ny) === T.Forest ? 1.3 : 1);
        const ex = open.get(nk);
        if (!ex || g < ex.g) open.set(nk, { x: nx, y: ny, g, f: g + h(nx, ny), p: ck });
      }
    }
    return null;
  }

  // ---- shelter, fire, comfort
  /** A tile is "sheltered" if a roof covers it and walls/doors/windows enclose at least 3 of its 4 sides within the roofed area. */
  sheltered(x: number, y: number): boolean {
    const has = (xx: number, yy: number, fn: string) => this.state.structures.some((p) => p.x === xx && p.y === yy && PIECES[p.kind]?.fn === fn && p.hp > 0);
    if (!has(x, y, 'roof')) return false;
    let closed = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (['wall', 'door', 'window'].some((f) => has(nx, ny, f))) closed++;
      else if (has(nx, ny, 'roof') && has(nx, ny, 'floor')) closed += 0.5;
    }
    return closed >= 3;
  }
  fireNear(x: number, y: number, r = 3): Piece | undefined {
    return this.state.structures.find((p) => PIECES[p.kind]?.fn === 'fire' && p.hp > 0 && (p.fuel ?? 0) > 0 && Math.hypot(p.x - x, p.y - y) <= r);
  }
  stationNear(fn: string, x: number, y: number, r = 3): Piece | undefined {
    return this.state.structures.find((p) => PIECES[p.kind]?.fn === fn && p.hp > 0 && Math.hypot(p.x - x, p.y - y) <= r);
  }
  hasTool(inv: Record<string, number>, tool: string): boolean {
    return (inv[tool] ?? 0) > 0;
  }
  ambientTemp(): number {
    const t = this.time;
    const base: Record<Season, number> = { spring: 0.55, summer: 0.82, autumn: 0.5, winter: 0.12 };
    const diurnal = Math.sin(((t.minuteOfDay / 60 - 9) / 24) * Math.PI * 2) * 0.22;
    const w = this.state.weather.kind;
    return Math.max(0, Math.min(1, base[t.season] + diurnal + (w === 'rain' ? -0.08 : w === 'snow' ? -0.12 : w === 'storm' ? -0.1 : 0)));
  }
  freeSpotNear(x: number, y: number, r = 6): { x: number; y: number } | null {
    for (let rad = 1; rad <= r; rad++)
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const nx = x + dx, ny = y + dy;
        if (this.walkable(nx, ny) && this.terrainAt(nx, ny) !== T.Water && !this.allNodes().some((n) => n.x === nx && n.y === ny && !n.dead)) return { x: nx, y: ny };
      }
    return null;
  }
}
