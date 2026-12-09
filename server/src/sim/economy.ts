import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { adjustRel } from '../agent/relationships.js';
import { createFact, learn } from '../agent/gossip.js';
import { recordGoalEvent } from './goals.js';

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  hunger: number;
  energy?: number;
  fun?: number;
}

export const CAFE_MENU: MenuItem[] = [
  { id: 'soup', name: 'a bowl of soup', price: 6, hunger: 45, energy: 3 },
  { id: 'scone', name: 'a warm scone', price: 4, hunger: 30, fun: 3 },
  { id: 'coffee', name: 'a cup of coffee', price: 2, hunger: 8, energy: 10 },
];

export const RENT = 7;

export const MARKET_MENU: MenuItem[] = [
  { id: 'pie', name: 'a meat pie', price: 5, hunger: 38 },
  { id: 'bread', name: 'a crusty loaf', price: 3, hunger: 26 },
  { id: 'apple', name: 'an apple', price: 2, hunger: 14, fun: 1 },
];

// ============================================================================ ledger + dynamic prices

export interface DayLedger {
  day: number;
  /** coins that entered pockets, by source */
  in: Record<string, number>;
  /** coins that left pockets, by sink */
  out: Record<string, number>;
  /** per shop: number of sales */
  sales: Record<string, number>;
  /** coins that changed hands between villagers (sales + gifts) */
  volume: number;
}

export interface EconomyFlags {
  today: DayLedger;
  history: DayLedger[];
  cheats: number;
  caught: number;
  lastCheatTick: number;
  lastCaughtTick: number;
}

const blank = (day: number): DayLedger => ({ day, in: {}, out: {}, sales: {}, volume: 0 });

export function eco(w: World): EconomyFlags {
  const f = (w.state.flags.economy ??= { today: blank(w.time.day), history: [], cheats: 0, caught: 0, lastCheatTick: -9999, lastCaughtTick: -9999 }) as EconomyFlags;
  if (f.today.day !== w.time.day) rollLedger(w, f);
  return f;
}

function rollLedger(w: World, f: EconomyFlags) {
  f.history.push(f.today);
  if (f.history.length > 30) f.history.shift();
  f.today = blank(w.time.day);
}

const add = (m: Record<string, number>, k: string, v: number) => (m[k] = (m[k] ?? 0) + v);

/** Coins into a pocket from outside the villager economy (wages, prizes, pension). */
export function earn(w: World, c: CharacterState, amount: number, source: string) {
  if (amount <= 0) return;
  c.coins += amount;
  add(eco(w).today.in, source, amount);
}

/** Coins out of a pocket to nowhere in particular (a bill, a fine). */
export function spendCoins(w: World, c: CharacterState, amount: number, sink: string): number {
  const a = Math.min(c.coins, Math.max(0, amount));
  c.coins -= a;
  add(eco(w).today.out, sink, a);
  return a;
}

/** Coins from one villager to another. */
export function transfer(w: World, from: CharacterState, to: CharacterState, amount: number): number {
  const a = Math.min(from.coins, Math.max(0, Math.round(amount)));
  if (a <= 0) return 0;
  from.coins -= a;
  to.coins += a;
  eco(w).today.volume += a;
  return a;
}

// ---------------------------------------------------------------------------- prices
export function shopkeeper(w: World, shop: string): CharacterState | undefined {
  return w.chars.find((o) => o.profile.job?.location === shop);
}

export function priceMult(w: World, shop: string): number {
  const base = (w.state.prices as Record<string, number>)[`${shop}:mult`] ?? 1;
  const marketDay = shop === 'market' && (w.state.flags.marketDayUntil as number | undefined) && (w.state.flags.marketDayUntil as number) > w.state.tick;
  return base * (marketDay ? 0.9 : 1);
}

export function priceOf(w: World, shop: 'cafe' | 'market', item: MenuItem): number {
  return Math.max(1, Math.round(item.price * priceMult(w, shop)));
}

export function menuFor(shop: string): MenuItem[] {
  return shop === 'cafe' ? CAFE_MENU : MARKET_MENU;
}

/** The customer buys the thing they most need/can afford. Returns the item with the price actually paid. */
export function sell(w: World, c: CharacterState, shop: 'cafe' | 'market'): (MenuItem & { paid: number }) | null {
  const menu = menuFor(shop);
  const seller = shopkeeper(w, shop);
  const priced = menu.map((m) => ({ m, p: priceOf(w, shop, m) }));
  const owner = !!seller && seller.id === c.id;
  const affordable = priced.filter((x) => owner || x.p <= c.coins);
  if (!affordable.length) return null;
  const hungry = c.needs.hunger < 55;
  const pick = hungry ? [...affordable].sort((a, b) => b.m.hunger - a.m.hunger)[0] : [...affordable].sort((a, b) => a.p - b.p)[0];
  let paid = owner ? 0 : pick.p;
  let cheated = 0;
  if (seller && !owner && shop === 'market') cheated = maybeCheat(w, seller, c, pick.p);
  paid += cheated;
  if (paid > c.coins) paid = c.coins;
  if (seller && !owner) {
    transfer(w, c, seller, paid);
    add(eco(w).today.sales, shop, 1);
    recordGoalEvent(w, 'sold', { who: seller.id, shop });
    // stock costs money: part of every sale goes straight back out to suppliers
    spendCoins(w, seller, Math.round(paid * 0.4), 'supplies');
  } else if (!owner) spendCoins(w, c, paid, shop);
  if (cheated && paid) afterCheat(w, seller!, c, cheated);
  return { ...pick.m, paid };
}

// ---------------------------------------------------------------------------- Fenn's scales
function maybeCheat(w: World, seller: CharacterState, buyer: CharacterState, price: number): number {
  if (!seller.profile.traits.includes('sly')) return 0;
  const f = eco(w);
  // lies low for a while after being caught
  if (w.state.tick - f.lastCaughtTick < 288 * 2) return 0;
  let p = 0.22 + (seller.coins < 25 ? 0.18 : 0) + (buyer.coins > 60 ? 0.1 : 0);
  if (w.time.hour >= 12 && w.time.hour < 14) p += 0.05;
  if (!w.rng.chance(p)) return 0;
  return price >= 4 ? 2 : 1;
}

function afterCheat(w: World, seller: CharacterState, buyer: CharacterState, extra: number) {
  const f = eco(w);
  f.cheats++;
  f.lastCheatTick = w.state.tick;
  const obs = buyer.profile.traits.includes('observant') || buyer.profile.traits.includes('precise');
  const bystanders = w.nearbyChars(seller, 5).filter((o) => o.id !== buyer.id && o.id !== seller.id && o.status !== 'sleeping');
  const sharp = bystanders.some((o) => o.profile.traits.includes('observant') || o.profile.traits.includes('precise'));
  const noticed = w.rng.chance(obs ? 0.55 : sharp ? 0.35 : 0.1);
  w.log('action', `${seller.profile.name}'s scales seem to read a touch heavy for ${buyer.profile.name}'s purchase (+${extra} coin${extra > 1 ? 's' : ''}).`, { actors: [seller.id, buyer.id], place: 'market', importance: 1.5 });
  if (!noticed) return;
  f.caught++;
  f.lastCaughtTick = w.state.tick;
  adjustRel(w.state.rels, buyer.id, seller.id, { affinity: -7, trust: -14, familiarity: 1 }, w.state.tick, 'overcharges at the stall');
  adjustRel(w.state.rels, seller.id, buyer.id, { affinity: -2, trust: -3 }, w.state.tick);
  seller.moodResidue = Math.max(-1, seller.moodResidue - 0.25);
  w.remember(buyer.id, `I'm fairly sure ${seller.profile.name} thumbed his scales and overcharged me by ${extra} coin${extra > 1 ? 's' : ''}.`, { importance: 6.5, people: [seller.id], place: 'market' });
  w.remember(seller.id, `${buyer.profile.name} gave my scales a long hard look. I think they know.`, { importance: 6, people: [buyer.id], place: 'market' });
  w.log('economy', `${buyer.profile.name} caught ${seller.profile.name} overcharging at the market.`, { actors: [buyer.id, seller.id], place: 'market', importance: 6 });
  const fact = createFact(w, 'gossip', `${seller.profile.name} has been rigging his scales and overcharging at the market.`, seller.id, buyer.id);
  learn(w, buyer.id, fact, null, { silent: true });
  w.addTimeline('economy', 'Caught red-handed', `${buyer.profile.name} caught ${seller.profile.name} overcharging at the market.`, [buyer.id, seller.id]);
  w.state.flags.lastCaught = { by: buyer.id, tick: w.state.tick };
}

// ---------------------------------------------------------------------------- the daily market
/** Run at midnight: prices drift with demand (and with how badly the shopkeeper needs coins). */
export function dailyEconomy(w: World, finishedDay: number) {
  const f = eco(w);
  // rent, and a little for groceries, leave the economy every day
  for (const c of w.chars) {
    spendCoins(w, c, RENT, 'rent');
    // upkeep, repairs and taxes grow with a fat purse, so wealth levels off instead of piling up forever
    spendCoins(w, c, Math.floor(Math.max(0, c.coins - 250) * 0.03), 'upkeep');
  }
  const ledger = f.history[f.history.length - 1]?.day === finishedDay ? f.history[f.history.length - 1] : f.today.day === finishedDay ? f.today : blank(finishedDay);
  for (const shop of ['cafe', 'market'] as const) {
    const key = `${shop}:mult`;
    const prices = w.state.prices as Record<string, number>;
    const old = prices[key] ?? 1;
    const sales = ledger.sales[shop] ?? 0;
    const emaKey = `${shop}:ema`;
    const ema = prices[emaKey] ?? 5;
    prices[emaKey] = Math.round((ema * 0.7 + sales * 0.3) * 100) / 100;
    const keeper = shopkeeper(w, shop);
    let drift = ((sales - ema) / Math.max(3, ema)) * 0.08;
    if (keeper && keeper.coins < 20) drift += 0.04;
    if (keeper && keeper.coins > 120) drift -= 0.04;
    drift += (w.rng.next() - 0.5) * 0.06;
    const next = Math.round(Math.min(1.45, Math.max(0.8, old + drift)) * 100) / 100;
    prices[key] = next;
    const lastReported = prices[`${shop}:reported`] ?? 1;
    if (keeper && Math.abs(next - lastReported) >= 0.1) {
      prices[`${shop}:reported`] = next;
      const up = next > lastReported;
      const item = menuFor(shop)[0];
      const text = `${keeper.profile.name} ${up ? 'raised' : 'lowered'} prices at the ${w.locName(shop)}: ${item.name.replace(/^an? /, '')} is now ${priceOf(w, shop, item)} coins.`;
      w.log('economy', text, { actors: [keeper.id], place: shop, importance: 4 });
      w.addTimeline('economy', up ? 'Prices up' : 'Prices down', text, [keeper.id]);
      for (const c of w.chars) w.remember(c.id, `${keeper.profile.name} ${up ? 'put up' : 'cut'} prices at the ${w.locName(shop)}.`, { importance: 3.5, people: [keeper.id] });
    }
  }
}

export function economyView(w: World) {
  const f = eco(w);
  const days = [...f.history, f.today].slice(-7);
  const sumIn = (d: DayLedger) => Object.values(d.in).reduce((a, b) => a + b, 0);
  const sumOut = (d: DayLedger) => Object.values(d.out).reduce((a, b) => a + b, 0);
  return {
    prices: {
      cafe: CAFE_MENU.map((m) => ({ id: m.id, name: m.name, price: priceOf(w, 'cafe', m) })),
      market: MARKET_MENU.map((m) => ({ id: m.id, name: m.name, price: priceOf(w, 'market', m) })),
    },
    basePrices: {
      cafe: Object.fromEntries(CAFE_MENU.map((m) => [m.id, m.price])),
      market: Object.fromEntries(MARKET_MENU.map((m) => [m.id, m.price])),
    },
    multipliers: { cafe: priceMult(w, 'cafe'), market: priceMult(w, 'market') },
    marketDay: ((w.state.flags.marketDayUntil as number | undefined) ?? 0) > w.state.tick,
    wealth: w.chars.map((c) => ({ id: c.id, name: c.profile.name, coins: c.coins })).sort((a, b) => b.coins - a.coins),
    total: w.chars.reduce((s, c) => s + c.coins, 0),
    days: days.map((d) => ({ day: d.day, in: sumIn(d), out: sumOut(d), volume: d.volume, sales: d.sales })),
    // the cheating count is only public once someone has caught him
    cheats: f.caught ? f.cheats : 0,
    caught: f.caught,
  };
}
