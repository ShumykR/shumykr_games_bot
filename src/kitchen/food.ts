/** What there is to cook of, and what the guests order. */
export const FOODS = ['beet', 'potato', 'cabbage', 'onion', 'apple', 'berry', 'egg', 'salo', 'meat', 'fish', 'pumpkin', 'flour', 'cheese', 'millet', 'milk'] as const
export type Food = (typeof FOODS)[number]
/** What an app of before the full menu knows: a room with such an app keeps to it (`KITCHEN_VERSION`). */
export const OLD_FOODS: readonly Food[] = FOODS.slice(0, 10)
/** On the board something can be wrapped in them. */
export const WRAPS: readonly Food[] = ['flour', 'cabbage']
export type Pot = 'pot' | 'pan'
export const POTS: readonly Pot[] = ['pot', 'pan']

export interface Dish {
  pot: Pot
  /** True: it is to be cut. */
  need: Partial<Record<Food, boolean>>
  water?: true
  salt?: true
  sugar?: true
  /** To be wrapped: the second food in the first. */
  roll?: readonly [Food, Food]
}
/** Alike on purpose, so that what the first cook has begun may become several things: potato and onion alone fit half of the menu. */
export const DISHES = {
  borsch: { pot: 'pot', need: { beet: true, potato: true, cabbage: true, onion: true }, water: true, salt: true },
  kapusnyak: { pot: 'pot', need: { cabbage: true, potato: true, salo: true }, water: true, salt: true },
  yushka: { pot: 'pot', need: { fish: true, potato: true, onion: true }, water: true, salt: true },
  uzvar: { pot: 'pot', need: { apple: true, berry: false }, water: true, sugar: true },
  kysil: { pot: 'pot', need: { berry: false }, water: true, sugar: true },
  kulish: { pot: 'pot', need: { millet: false, salo: true, onion: true }, water: true, salt: true },
  porridge: { pot: 'pot', need: { pumpkin: true, millet: false, milk: false }, sugar: true },
  milky: { pot: 'pot', need: { millet: false, milk: false }, sugar: true },
  varenyky: { pot: 'pot', need: { flour: false, berry: false }, roll: ['flour', 'berry'], water: true, sugar: true },
  cheesy: { pot: 'pot', need: { flour: false, cheese: false }, roll: ['flour', 'cheese'], water: true, sugar: true },
  eggs: { pot: 'pan', need: { egg: false, salo: true, onion: true }, salt: true },
  omelet: { pot: 'pan', need: { egg: false, potato: true, onion: true }, salt: true },
  roast: { pot: 'pan', need: { meat: true, potato: true, onion: true }, salt: true },
  patties: { pot: 'pan', need: { meat: true, egg: false, onion: true }, salt: true },
  fries: { pot: 'pan', need: { potato: true, salo: true, onion: true }, salt: true },
  bigos: { pot: 'pan', need: { cabbage: true, meat: true, onion: true }, salt: true },
  fishfry: { pot: 'pan', need: { fish: true, onion: true }, salt: true },
  deruny: { pot: 'pan', need: { potato: true, egg: false, flour: false }, salt: true },
  syrnyky: { pot: 'pan', need: { cheese: false, egg: false, flour: false }, sugar: true },
  oladky: { pot: 'pan', need: { pumpkin: true, egg: false, flour: false }, sugar: true },
  pancakes: { pot: 'pan', need: { milk: false, egg: false, flour: false }, sugar: true },
  holubtsi: { pot: 'pan', need: { cabbage: false, meat: false, onion: true }, roll: ['cabbage', 'meat'], salt: true },
} satisfies Record<string, Dish>
export type DishId = keyof typeof DISHES
export const DISH_IDS = Object.keys(DISHES) as DishId[]
const NEW: readonly DishId[] = ['kulish', 'porridge', 'milky', 'varenyky', 'cheesy', 'deruny', 'syrnyky', 'oladky', 'pancakes', 'holubtsi']
export const OLD_DISHES: readonly DishId[] = DISH_IDS.filter((id) => !NEW.includes(id))
export const dishOf = (id: DishId): Dish => DISHES[id]
