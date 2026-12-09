import { TILE } from '@town/shared';
import type { Decoration, Hours, LocationDef, LocationKind, MapData, ObjectDef, ObjectKind, Rect, Vec2 } from '@town/shared';
import { Rng } from '../util/rng.js';
import { hourInRange } from './clock.js';

export const MAP_W = 40;
export const MAP_H = 40;

export interface TownMap extends MapData {
  walkable: Uint8Array; // 1 = walkable
  cost: Float32Array;
  locById: Map<string, LocationDef>;
  objById: Map<string, ObjectDef>;
  /** location id per tile (-1 for none): used to answer "where am I?" quickly */
  tileLoc: Int16Array;
  locIndex: string[];
}

interface BuildingSpec {
  id: string;
  name: string;
  kind: LocationKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  hours?: Hours;
  sign?: string;
}

const idx = (x: number, y: number) => y * MAP_W + x;

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
}

export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function manhattan(a: Vec2, b: Vec2): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Houses: x starts for 8 houses. 6 for the founding characters, 2 spare for newcomers. */
const HOUSE_SPECS: Array<{ x: number; y: number; color: string }> = [
  { x: 1, y: 31, color: '#e8a87c' },
  { x: 7, y: 31, color: '#c38d9e' },
  { x: 14, y: 31, color: '#85cdca' },
  { x: 20, y: 31, color: '#e27d60' },
  { x: 26, y: 31, color: '#a2b9a0' },
  { x: 32, y: 31, color: '#e7c27d' },
  { x: 35, y: 3, color: '#b8a9c9' },
  { x: 35, y: 13, color: '#d4a5a5' },
];

export const HOUSE_IDS = HOUSE_SPECS.map((_, i) => `house_${i + 1}`);

export function buildTownMap(): TownMap {
  const tiles = new Array<number>(MAP_W * MAP_H).fill(TILE.GRASS);
  const locations: LocationDef[] = [];
  const objects: ObjectDef[] = [];
  const decorations: Decoration[] = [];
  const solid = new Uint8Array(MAP_W * MAP_H); // 1 = blocked
  const reserved = new Uint8Array(MAP_W * MAP_H); // no decoration

  const setTile = (x: number, y: number, t: number) => {
    if (inBounds(x, y)) tiles[idx(x, y)] = t;
  };
  const fillRect = (r: Rect, t: number) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) setTile(x, y, t);
  };
  const reserve = (r: Rect, pad = 0) => {
    for (let y = r.y - pad; y < r.y + r.h + pad; y++)
      for (let x = r.x - pad; x < r.x + r.w + pad; x++) if (inBounds(x, y)) reserved[idx(x, y)] = 1;
  };

  // ---- roads -------------------------------------------------------------
  const hRoad = (y: number, x0: number, x1: number) => {
    for (let x = x0; x <= x1; x++) setTile(x, y, TILE.ROAD);
  };
  const vRoad = (x: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) setTile(x, y, TILE.ROAD);
  };
  hRoad(12, 13, 36);
  hRoad(22, 2, 37);
  hRoad(37, 1, 38);
  vRoad(13, 12, 37);
  vRoad(25, 12, 37);
  vRoad(38, 22, 37);
  // park paths
  hRoad(8, 3, 12);
  vRoad(7, 4, 13);
  vRoad(7, 13, 14);
  vRoad(7, 14, 21);
  hRoad(13, 3, 7);

  // ---- helpers to add locations -----------------------------------------
  const addLocation = (spec: BuildingSpec, building: boolean, door?: Vec2, entrance?: Vec2, anchors: Record<string, Vec2> = {}) => {
    const bounds: Rect = { x: spec.x, y: spec.y, w: spec.w, h: spec.h };
    const loc: LocationDef = {
      id: spec.id,
      name: spec.name,
      kind: spec.kind,
      bounds,
      building,
      door,
      entrance: entrance ?? door ?? { x: spec.x + (spec.w >> 1), y: spec.y + (spec.h >> 1) },
      anchors,
      hours: spec.hours,
      color: spec.color,
      sign: spec.sign,
    };
    locations.push(loc);
    if (building || spec.kind === 'market' || spec.kind === 'square' || spec.kind === 'well') reserve(bounds, 1);
    if (spec.kind === 'pond') reserve(bounds, 0);
    return loc;
  };

  const addObject = (locationId: string, name: string, kind: ObjectKind, x: number, y: number, w = 1, h = 1, isSolid = true) => {
    const o: ObjectDef = { id: `${locationId}.${name}`, kind, name: name.replace(/_/g, ' '), locationId, x, y, w, h, solid: isSolid };
    objects.push(o);
    if (isSolid) for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) solid[idx(xx, yy)] = 1;
    return o;
  };

  /** Build a walled building with a door in the south wall. */
  const building = (spec: BuildingSpec, doorX: number, anchors: Record<string, Vec2>) => {
    const { x, y, w, h } = spec;
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        const edge = xx === x || xx === x + w - 1 || yy === y || yy === y + h - 1;
        setTile(xx, yy, edge ? TILE.WALL : TILE.FLOOR);
        if (edge) solid[idx(xx, yy)] = 1;
      }
    const door = { x: doorX, y: y + h - 1 };
    setTile(door.x, door.y, TILE.DOOR);
    solid[idx(door.x, door.y)] = 0;
    // path from door south until road
    let py = door.y + 1;
    while (py < MAP_H && tiles[idx(door.x, py)] !== TILE.ROAD && py < door.y + 8) {
      if (tiles[idx(door.x, py)] === TILE.GRASS) setTile(door.x, py, TILE.ROAD);
      py++;
    }
    return addLocation(spec, true, door, { x: door.x, y: door.y + 1 }, anchors);
  };

  const HOURS_CAFE: Hours = { open: 7, close: 21 };

  // ---- Library -------------------------------------------------------------
  const lib = { id: 'library', name: 'Library', kind: 'library' as const, x: 14, y: 4, w: 8, h: 6, color: '#8e6c8a', hours: { open: 9, close: 18, closedDays: [6] } };
  building(lib, 17, { work: { x: 19, y: 7 }, visit: { x: 18, y: 6 } });
  for (const [n, x, w] of [['shelf_a', 15, 3], ['shelf_b', 19, 2]] as Array<[string, number, number]>) addObject('library', n, 'bookshelf', x, 5, w, 1);
  addObject('library', 'desk', 'desk', 19, 8, 2, 1);
  addObject('library', 'reading_table', 'table', 16, 7, 2, 1);
  addObject('library', 'armchair', 'armchair', 15, 8, 1, 1, false);
  addObject('library', 'catalog', 'catalog', 20, 6, 1, 1);

  // ---- Workshop ------------------------------------------------------------
  const ws = { id: 'workshop', name: 'Workshop', kind: 'workshop' as const, x: 26, y: 4, w: 8, h: 6, color: '#7d8c6a', hours: { open: 8, close: 18, closedDays: [6] } };
  building(ws, 29, { work: { x: 29, y: 7 }, visit: { x: 30, y: 8 } });
  addObject('workshop', 'forge', 'forge', 27, 5, 1, 2);
  addObject('workshop', 'anvil', 'anvil', 29, 6, 1, 1);
  addObject('workshop', 'workbench', 'workbench', 31, 6, 2, 1);
  addObject('workshop', 'tool_rack', 'rack', 30, 5, 2, 1);

  // ---- Cafe ----------------------------------------------------------------
  const cafe = { id: 'cafe', name: 'Cafe', kind: 'cafe' as const, x: 27, y: 13, w: 7, h: 7, color: '#d98b5f', hours: HOURS_CAFE };
  building(cafe, 30, { work: { x: 29, y: 15 }, visit: { x: 30, y: 17 } });
  addObject('cafe', 'shelf', 'shelf', 28, 14, 3, 1);
  addObject('cafe', 'counter', 'counter', 28, 16, 3, 1);
  addObject('cafe', 'stage', 'stage', 31, 14, 2, 2, false);
  addObject('cafe', 'table_a', 'table', 29, 18, 1, 1);
  addObject('cafe', 'table_b', 'table', 31, 18, 1, 1);
  addObject('cafe', 'chair_a', 'chair', 30, 18, 1, 1, false);
  addObject('cafe', 'chair_b', 'chair', 32, 18, 1, 1, false);

  // ---- Town Square -----------------------------------------------------------
  fillRect({ x: 14, y: 13, w: 11, h: 8 }, TILE.PLAZA);
  const square = addLocation({ id: 'square', name: 'Town Square', kind: 'square', x: 14, y: 13, w: 11, h: 8, color: '#c9b79c' }, false, undefined, { x: 19, y: 19 }, { stage: { x: 22, y: 16 }, center: { x: 19, y: 18 } });
  addObject('square', 'fountain', 'fountain', 19, 16, 2, 2);
  addObject('square', 'noticeboard', 'noticeboard', 15, 14, 1, 1);
  addObject('square', 'stage', 'stage', 21, 14, 3, 2, false);
  addObject('square', 'bench_west', 'bench', 15, 18, 1, 1, false);
  addObject('square', 'bench_east', 'bench', 23, 18, 1, 1, false);
  void square;

  // ---- Market ----------------------------------------------------------------
  fillRect({ x: 27, y: 24, w: 10, h: 6 }, TILE.PLAZA);
  addLocation({ id: 'market', name: 'Market', kind: 'market', x: 27, y: 24, w: 10, h: 6, color: '#e0b04a', hours: { open: 8, close: 17 } }, false, undefined, { x: 30, y: 23 }, { work: { x: 32, y: 24 }, visit: { x: 31, y: 27 } });
  addObject('market', 'stall_produce', 'stall', 28, 25, 2, 1);
  addObject('market', 'stall_fenn', 'stall', 31, 25, 2, 1);
  addObject('market', 'stall_flowers', 'stall', 34, 25, 2, 1);

  // ---- Park ------------------------------------------------------------------
  addLocation({ id: 'park', name: 'Park', kind: 'park', x: 2, y: 3, w: 11, h: 12, color: '#7fb069' }, false, undefined, { x: 7, y: 15 }, { work: { x: 5, y: 7 }, visit: { x: 8, y: 9 } });
  fillRect({ x: 3, y: 4, w: 3, h: 2 }, TILE.GARDEN);
  addObject('park', 'flowerbed', 'flowerbed', 3, 4, 3, 2, false);
  addObject('park', 'bench_north', 'bench', 9, 6, 1, 1, false);
  addObject('park', 'bench_south', 'bench', 9, 11, 1, 1, false);
  addObject('park', 'swing', 'swing', 11, 9, 1, 1);
  addObject('park', 'picnic', 'picnic', 4, 10, 2, 2, false);

  // ---- Pond ------------------------------------------------------------------
  fillRect({ x: 3, y: 24, w: 7, h: 6 }, TILE.SHORE);
  fillRect({ x: 4, y: 25, w: 5, h: 4 }, TILE.WATER);
  for (let yy = 25; yy < 29; yy++) for (let xx = 4; xx < 9; xx++) solid[idx(xx, yy)] = 1;
  // pier
  setTile(6, 25, TILE.FLOOR);
  setTile(6, 26, TILE.FLOOR);
  solid[idx(6, 25)] = 0;
  solid[idx(6, 26)] = 0;
  addLocation({ id: 'pond', name: 'Pond', kind: 'pond', x: 3, y: 24, w: 7, h: 6, color: '#6ba3be' }, false, undefined, { x: 6, y: 24 }, { visit: { x: 6, y: 26 } });
  addObject('pond', 'water', 'pond', 4, 25, 5, 4, false);
  addObject('pond', 'dock', 'dock', 6, 26, 1, 1, false);
  addObject('pond', 'bench', 'bench', 3, 27, 1, 1, false);

  // ---- Old Well -----------------------------------------------------------------
  fillRect({ x: 14, y: 25, w: 4, h: 4 }, TILE.PLAZA);
  addLocation({ id: 'well', name: 'Old Well', kind: 'well', x: 14, y: 25, w: 4, h: 4, color: '#9a8c98' }, false, undefined, { x: 15, y: 24 }, { visit: { x: 16, y: 27 } });
  addObject('well', 'well', 'well', 15, 26, 1, 1);
  addObject('well', 'bench', 'bench', 17, 27, 1, 1, false);

  // ---- Orchard ------------------------------------------------------------------
  addLocation({ id: 'orchard', name: 'Orchard', kind: 'orchard', x: 19, y: 24, w: 5, h: 6, color: '#8fbf6a' }, false, undefined, { x: 21, y: 23 }, { visit: { x: 21, y: 27 } });
  addObject('orchard', 'tree_a', 'appletree', 19, 25, 1, 1);
  addObject('orchard', 'tree_b', 'appletree', 23, 25, 1, 1);
  addObject('orchard', 'tree_c', 'appletree', 20, 28, 1, 1);
  addObject('orchard', 'tree_d', 'appletree', 23, 28, 1, 1);
  addObject('orchard', 'bench', 'bench', 21, 26, 1, 1, false);

  // ---- Houses ------------------------------------------------------------------
  HOUSE_SPECS.forEach((hs, i) => {
    const id = `house_${i + 1}`;
    building(
      { id, name: `House ${i + 1}`, kind: 'house', x: hs.x, y: hs.y, w: 5, h: 5, color: hs.color },
      hs.x + 2,
      { home: { x: hs.x + 2, y: hs.y + 2 }, bed: { x: hs.x + 1, y: hs.y + 2 } },
    );
    addObject(id, 'bed', 'bed', hs.x + 1, hs.y + 1, 1, 2, false);
    addObject(id, 'table', 'table', hs.x + 3, hs.y + 1, 1, 1);
    addObject(id, 'stove', 'stove', hs.x + 3, hs.y + 3, 1, 1);
  });
  // spare houses face south onto new paths: connect to road row 12 / 22
  for (const hs of HOUSE_SPECS.slice(6)) {
    for (let y = hs.y + 5; y < hs.y + 10 && y <= 22; y++) {
      if (tiles[idx(hs.x + 2, y)] === TILE.GRASS) setTile(hs.x + 2, y, TILE.ROAD);
    }
  }

  // ---- derive walkability ------------------------------------------------------------
  // tile-based blocks
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === TILE.WATER || tiles[i] === TILE.WALL) solid[i] = 1;

  // ---- decorations -------------------------------------------------------------------
  const rng = new Rng(20240601);
  const anchorTiles = new Set<number>();
  for (const l of locations) for (const a of Object.values(l.anchors)) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) anchorTiles.add(idx(a.x + dx, a.y + dy));
  }
  for (const o of objects) for (let yy = o.y - 1; yy <= o.y + o.h; yy++) for (let xx = o.x - 1; xx <= o.x + o.w; xx++) anchorTiles.add(idx(xx, yy));
  const free = (x: number, y: number) => inBounds(x, y) && !reserved[idx(x, y)] && !anchorTiles.has(idx(x, y)) && tiles[idx(x, y)] === TILE.GRASS && !solid[idx(x, y)];
  const deco = (kind: Decoration['kind'], x: number, y: number, isSolid = false) => {
    decorations.push({ kind, x, y, variant: rng.int(0, 3), rot: rng.next() * Math.PI * 2 });
    if (isSolid) solid[idx(x, y)] = 1;
  };
  // park trees
  for (let n = 0; n < 40; n++) {
    const x = rng.int(2, 12);
    const y = rng.int(3, 14);
    if (free(x, y) && tiles[idx(x, y)] === TILE.GRASS && !(x >= 3 && x <= 5 && y >= 4 && y <= 5)) deco(rng.chance(0.3) ? 'pine' : 'tree', x, y, true);
  }
  // border trees
  for (let n = 0; n < 160; n++) {
    const edge = rng.int(0, 3);
    const t = rng.int(0, 39);
    const depth = rng.int(0, 1);
    const [x, y] = edge === 0 ? [t, depth] : edge === 1 ? [t, 39 - depth] : edge === 2 ? [depth, t] : [39 - depth, t];
    if (free(x, y)) deco(rng.chance(0.4) ? 'pine' : 'tree', x, y, true);
  }
  // scattered trees, bushes, rocks, flowers
  for (let n = 0; n < 400; n++) {
    const x = rng.int(0, 39);
    const y = rng.int(0, 39);
    if (!free(x, y)) continue;
    const r = rng.next();
    if (r < 0.18) deco('tree', x, y, true);
    else if (r < 0.28) deco('bush', x, y, true);
    else if (r < 0.34) deco('rock', x, y, true);
    else if (r < 0.7) deco('flower', x, y);
    else if (r < 0.74) deco('mushroom', x, y);
  }
  // reeds at pond
  for (let n = 0; n < 12; n++) {
    const x = rng.int(3, 9);
    const y = rng.int(24, 29);
    if ((x === 3 || x === 9 || y === 24 || y === 29) && !solid[idx(x, y)] && tiles[idx(x, y)] === TILE.SHORE && !(x === 6 && y === 24)) deco('reeds', x, y);
  }
  // street lamps along roads
  for (let y = 12; y <= 37; y += 5) deco('lamp', 12, y);
  for (const x of [4, 10, 18, 22, 28, 32, 36]) deco('lamp', x, 21);
  for (const x of [16, 20, 24, 30, 34]) deco('lamp', x, 11);
  for (const x of [5, 11, 17, 23, 29, 35]) deco('lamp', x, 38);
  // market props
  deco('crate', 27, 24);
  deco('barrel', 36, 24);
  deco('crate', 36, 29);
  // fences along the pond path edge / park
  for (let x = 2; x <= 12; x++) if (tiles[idx(x, 15)] === TILE.GRASS && x !== 7) deco('fence', x, 15);

  // ---- walkability and costs -----------------------------------------------------------
  const walkable = new Uint8Array(MAP_W * MAP_H);
  const cost = new Float32Array(MAP_W * MAP_H);
  for (let i = 0; i < walkable.length; i++) {
    walkable[i] = solid[i] ? 0 : 1;
    const t = tiles[i];
    cost[i] = t === TILE.ROAD || t === TILE.PLAZA || t === TILE.FLOOR || t === TILE.DOOR ? 1 : t === TILE.GARDEN ? 2.2 : 1.6;
  }

  const locIndex = locations.map((l) => l.id);
  const tileLoc = new Int16Array(MAP_W * MAP_H).fill(-1);
  // larger buildings last so interiors win over overlapping outdoor areas
  locations.forEach((l, li) => {
    for (let y = l.bounds.y; y < l.bounds.y + l.bounds.h; y++) for (let x = l.bounds.x; x < l.bounds.x + l.bounds.w; x++) tileLoc[idx(x, y)] = li;
  });

  return {
    width: MAP_W,
    height: MAP_H,
    tiles,
    locations,
    objects,
    decorations,
    walkable,
    cost,
    tileLoc,
    locIndex,
    locById: new Map(locations.map((l) => [l.id, l])),
    objById: new Map(objects.map((o) => [o.id, o])),
  };
}

export function isWalkable(map: TownMap, x: number, y: number): boolean {
  return inBounds(x, y) && map.walkable[idx(x, y)] === 1;
}

export function locationAt(map: TownMap, x: number, y: number): LocationDef | null {
  if (!inBounds(x, y)) return null;
  const li = map.tileLoc[idx(x, y)];
  return li >= 0 ? map.locById.get(map.locIndex[li]) ?? null : null;
}

/** Walkable tiles that belong to a location (interior tiles only for buildings). */
export function locationSpots(map: TownMap, locId: string): Vec2[] {
  const loc = map.locById.get(locId);
  if (!loc) return [];
  const out: Vec2[] = [];
  const b = loc.bounds;
  for (let y = b.y; y < b.y + b.h; y++)
    for (let x = b.x; x < b.x + b.w; x++) {
      if (!isWalkable(map, x, y)) continue;
      const t = map.tiles[idx(x, y)];
      if (t === TILE.DOOR || t === TILE.WALL) continue;
      out.push({ x, y });
    }
  return out;
}

/** A walkable tile adjacent to (or within reach of) an object. */
export function objectUseSpot(map: TownMap, obj: ObjectDef, from?: Vec2): Vec2 | null {
  const cands: Vec2[] = [];
  if (!obj.solid) cands.push({ x: obj.x, y: obj.y });
  for (let y = obj.y - 1; y <= obj.y + obj.h; y++)
    for (let x = obj.x - 1; x <= obj.x + obj.w; x++) {
      const onFootprint = x >= obj.x && x < obj.x + obj.w && y >= obj.y && y < obj.y + obj.h;
      if (onFootprint) continue;
      // exclude corners
      const corner = (x < obj.x || x >= obj.x + obj.w) && (y < obj.y || y >= obj.y + obj.h);
      if (corner) continue;
      if (isWalkable(map, x, y)) cands.push({ x, y });
    }
  if (!cands.length) return null;
  if (!from) return cands[0];
  cands.sort((a, b) => manhattan(a, from) - manhattan(b, from));
  return cands[0];
}

export function isOpen(loc: LocationDef, hour: number, weekday: number, extra?: { forceOpen?: boolean }): boolean {
  if (extra?.forceOpen) return true;
  if (!loc.hours) return true;
  if (loc.hours.closedDays?.includes(weekday)) return false;
  return hourInRange(hour, loc.hours.open, loc.hours.close);
}
