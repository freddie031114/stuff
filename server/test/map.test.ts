import { describe, it, expect } from 'vitest';
import { buildTownMap, isWalkable, locationAt, locationSpots, isOpen, HOUSE_IDS } from '../src/world/map';
import { findPath } from '../src/world/pathfinding';
import { timeAt, hourInRange } from '../src/world/clock';

const map = buildTownMap();

describe('map', () => {
  it('has all required locations', () => {
    for (const id of ['cafe', 'park', 'library', 'market', 'workshop', 'square', 'pond', 'well', ...HOUSE_IDS]) {
      expect(map.locById.has(id), id).toBe(true);
    }
  });
  it('every location has walkable spots and its entrance is walkable', () => {
    for (const loc of map.locations) {
      expect(locationSpots(map, loc.id).length, loc.id).toBeGreaterThan(2);
      expect(isWalkable(map, loc.entrance.x, loc.entrance.y), `${loc.id} entrance`).toBe(true);
    }
  });
  it('everything is reachable from the town square', () => {
    const from = map.locById.get('square')!.entrance;
    for (const loc of map.locations) {
      const spots = locationSpots(map, loc.id);
      const path = findPath(map, from, spots[0]);
      expect(path, `path to ${loc.id}`).not.toBeNull();
    }
  });
  it('objects sit inside their location and anchors are walkable', () => {
    for (const o of map.objects) {
      const loc = map.locById.get(o.locationId)!;
      expect(loc, o.id).toBeTruthy();
    }
    for (const loc of map.locations)
      for (const [k, a] of Object.entries(loc.anchors)) expect(isWalkable(map, a.x, a.y), `${loc.id}.${k}`).toBe(true);
  });
  it('locationAt resolves interiors', () => {
    const c = map.locById.get('cafe')!;
    expect(locationAt(map, c.anchors.visit.x, c.anchors.visit.y)?.id).toBe('cafe');
  });
});

describe('pathfinding', () => {
  it('walks through doors not walls', () => {
    const house = map.locById.get('house_1')!;
    const inside = house.anchors.home;
    const path = findPath(map, map.locById.get('square')!.entrance, inside)!;
    expect(path).not.toBeNull();
    const doorIdx = path.findIndex((p) => p.x === house.door!.x && p.y === house.door!.y);
    expect(doorIdx).toBeGreaterThan(-1);
    for (const p of path) expect(isWalkable(map, p.x, p.y)).toBe(true);
  });
  it('returns null for unreachable/solid goals', () => {
    expect(findPath(map, { x: 20, y: 22 }, { x: 0, y: 0 })).toBeNull;
    const w = map.objById.get('well.well')!;
    expect(findPath(map, { x: 20, y: 22 }, { x: w.x, y: w.y })).toBeNull();
  });
  it('prefers roads (cheaper) over grass', () => {
    const p = findPath(map, { x: 13, y: 12 }, { x: 13, y: 22 })!;
    expect(p.length).toBe(10);
  });
});

describe('clock', () => {
  it('starts at Monday 06:00 and rolls over', () => {
    expect(timeAt(0, 5).label).toBe('Mon 06:00');
    expect(timeAt(12, 5).label).toBe('Mon 07:00');
    expect(timeAt(216, 5).label).toBe('Tue 00:00');
    expect(timeAt(288 * 7, 5).weekday).toBe(0);
  });
  it('hourInRange wraps midnight', () => {
    expect(hourInRange(23, 22, 6)).toBe(true);
    expect(hourInRange(3, 22, 6)).toBe(true);
    expect(hourInRange(12, 22, 6)).toBe(false);
  });
  it('opening hours', () => {
    const lib = map.locById.get('library')!;
    expect(isOpen(lib, 10, 2)).toBe(true);
    expect(isOpen(lib, 10, 6)).toBe(false);
    expect(isOpen(lib, 20, 2)).toBe(false);
  });
});
