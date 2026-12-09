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

export const MARKET_MENU: MenuItem[] = [
  { id: 'pie', name: 'a meat pie', price: 5, hunger: 38 },
  { id: 'bread', name: 'a crusty loaf', price: 3, hunger: 26 },
  { id: 'apple', name: 'an apple', price: 2, hunger: 14, fun: 1 },
];
