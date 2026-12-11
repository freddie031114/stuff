import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { decide } from '../src/resident/policy';
import { PIECES } from '../src/resident/data';
import { ActionSchema } from '../src/resident/actions';

const mk = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '41', RESIDENT_DIFFICULTY: 'gentle' } as any));
const firePiece = Object.entries(PIECES).find(([, v]) => v.fn === 'fire')![0];

describe('hunger: hands full of fish, a lit fire', () => {
  it('cooks (or walks to the fire to cook) instead of foraging again', () => {
    const r = mk(), e = r.engine, me = e.me;
    e.state.structures.push({ id: 7000, kind: firePiece, x: 30, y: 30, hp: 50, maxHp: 50, day: 0, fuel: 20 } as any);
    me.x = 30.5; me.y = 30.5; me.inventory = { fish: 5, grain: 0 } as any; me.known.cooked_fish = { day: 1, how: 'test', story: '' } as any; me.needs.hunger = 10; me.needs.thirst = 90; me.needs.energy = 90; me.needs.warmth = 90;
    const near = decide(e, {});
    expect(near.action.type).toBe('cook');
    me.x = 36; me.y = 30;
    const far = decide(e, {});
    expect(far.action.type).toBe('move_to');
  });
  it('learns to cook by trying fish at a lit fire when it has never done it', () => {
    const r = mk(), e = r.engine, me = e.me;
    e.state.structures.push({ id: 7001, kind: firePiece, x: 30, y: 30, hp: 50, maxHp: 50, day: 0, fuel: 20 } as any);
    me.x = 30.5; me.y = 30.5; me.inventory = { fish: 5 } as any; delete me.known.cooked_fish; me.needs.hunger = 10; me.needs.thirst = 90; me.needs.energy = 90; me.needs.warmth = 90;
    const d = decide(e, {});
    expect(d.action.type).toBe('combine'); expect((d.action as any).items).toEqual(['fish']);
    expect(ActionSchema.safeParse(d.action).success).toBe(true); // an invalid instinct action would stall every tick
    // and the engine accepts it: it ends up knowing how to cook fish
    e.act(d.action as any);
    for (let i = 0; i < 8 && !me.known.cooked_fish; i++) e.step();
    expect(me.known.cooked_fish).toBeTruthy();
  });
  it('a truly starving Kami eats even a food it distrusts', () => {
    const r = mk(), e = r.engine, me = e.me;
    me.inventory = { grain: 3 } as any; me.needs.hunger = 8; me.needs.thirst = 90; me.needs.energy = 90; me.needs.warmth = 90;
    expect(decide(e, { avoid: ['grain'] }).action.type).toBe('eat');
    me.needs.hunger = 30;
    expect(decide(e, { avoid: ['grain'] }).action.type).not.toBe('eat');
  });
});
