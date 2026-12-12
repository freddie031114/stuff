import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.RESIDENT_DATA_DIR ? path.resolve(process.env.RESIDENT_DATA_DIR) : path.resolve(here, '../../data');

export interface Recipe { id: string; inputs: Record<string, number>; requires?: { tool?: string; station?: string }; out: Record<string, number>; skill: string; ticks: number; tier: number; hint: string }
export interface PieceDef { cost: Record<string, number>; ticks: number; durability: number; fn: string; color: string; tool?: string; needs?: string[] }

export const RECIPES: Recipe[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'recipes.json'), 'utf8')).recipes;
export const PIECES: Record<string, PieceDef> = JSON.parse(fs.readFileSync(path.join(dataDir, 'pieces.json'), 'utf8')).pieces;
export const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

/** Food values: [hunger, health delta, risk of making it sick]. Cooked food is safer and more filling. */
export const FOODS: Record<string, { hunger: number; health?: number; risk?: number; keeps?: boolean }> = {
  berries: { hunger: 12, risk: 0.04 }, fruit: { hunger: 16 }, nuts: { hunger: 20 }, mushrooms: { hunger: 10, risk: 0.3 }, herbs: { hunger: 4, health: 2 },
  grain: { hunger: 8, risk: 0.05 }, fish: { hunger: 22, risk: 0.2 },
  cooked_fish: { hunger: 38, health: 3 }, roasted_nuts: { hunger: 28, keeps: true }, flatbread: { hunger: 34, keeps: true }, stew: { hunger: 46, health: 6 }, dried_fruit: { hunger: 22, keeps: true },
  salted_fish: { hunger: 34, keeps: true }, honey_cake: { hunger: 40, health: 4, keeps: true },
};

export const BASE_ITEMS = ['berries', 'fruit', 'nuts', 'mushrooms', 'herbs', 'grain', 'fish', 'branch', 'log', 'stone', 'flint', 'clay', 'sand', 'reeds'];
export const TOOLS = ['obsidian_blade', 'sharp_stone', 'digging_stick', 'stone_axe', 'spear', 'hoe', 'torch', 'basket', 'clay_pot'];

export function describeInventory(inv: Record<string, number>): string {
  const e = Object.entries(inv).filter(([, n]) => n > 0);
  return e.length ? e.map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ') : 'nothing';
}
