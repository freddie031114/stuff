import type { Vec2 } from '@town/shared';
import { MAP_H, MAP_W, type TownMap } from './map.js';

class MinHeap {
  private a: Array<[number, number]> = [];
  get size() {
    return this.a.length;
  }
  push(item: number, pri: number) {
    const a = this.a;
    a.push([pri, item]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414],
];

/**
 * A* over the tile grid. Returns the tiles to walk (excluding the start),
 * or null if unreachable. Diagonal moves are only allowed when both
 * orthogonal neighbours are walkable (no corner cutting).
 */
export function findPath(map: TownMap, from: Vec2, to: Vec2, blocked?: (x: number, y: number) => boolean): Vec2[] | null {
  const W = MAP_W;
  const start = from.y * W + from.x;
  const goal = to.y * W + to.x;
  if (!map.walkable[goal]) return null;
  if (start === goal) return [];
  const g = new Float32Array(W * MAP_H).fill(Infinity);
  const prev = new Int32Array(W * MAP_H).fill(-1);
  const closed = new Uint8Array(W * MAP_H);
  const heap = new MinHeap();
  g[start] = 0;
  heap.push(start, 0);
  const h = (i: number) => {
    const dx = Math.abs((i % W) - to.x);
    const dy = Math.abs(Math.floor(i / W) - to.y);
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === goal) break;
    closed[cur] = 1;
    const cx = cur % W;
    const cy = (cur - cx) / W;
    for (const [dx, dy, c] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= MAP_H) continue;
      const ni = ny * W + nx;
      if (!map.walkable[ni] || closed[ni]) continue;
      if (blocked && ni !== goal && blocked(nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (!map.walkable[cy * W + nx] || !map.walkable[ny * W + cx]) continue;
      }
      const ng = g[cur] + c * map.cost[ni];
      if (ng < g[ni]) {
        g[ni] = ng;
        prev[ni] = cur;
        heap.push(ni, ng + h(ni));
      }
    }
  }
  if (prev[goal] === -1) return null;
  const path: Vec2[] = [];
  for (let c = goal; c !== start; c = prev[c]) path.push({ x: c % W, y: Math.floor(c / W) });
  return path.reverse();
}
