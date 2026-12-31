/** What there is to cook of, and what the guests order. */
export const FOODS = ['beet', 'potato', 'cabbage', 'onion', 'apple', 'berry', 'egg', 'salo', 'meat', 'fish'] as const
export type Food = (typeof FOODS)[number]
export type Pot = 'pot' | 'pan'
export const POTS: readonly Pot[] = ['pot', 'pan']

export interface Dish {
  pot: Pot
  /** True: it is to be cut. */
  need: Partial<Record<Food, boolean>>
  water?: true
  salt?: true
  sugar?: true
}
/** Alike on purpose, so that what the first cook has begun may become several things: potato and onion alone fit half of the menu. */
export const DISHES = {
  borsch: { pot: 'pot', need: { beet: true, potato: true, cabbage: true, onion: true }, water: true, salt: true },
  kapusnyak: { pot: 'pot', need: { cabbage: true, potato: true, salo: true }, water: true, salt: true },
  yushka: { pot: 'pot', need: { fish: true, potato: true, onion: true }, water: true, salt: true },
  uzvar: { pot: 'pot', need: { apple: true, berry: false }, water: true, sugar: true },
  kysil: { pot: 'pot', need: { berry: false }, water: true, sugar: true },
  eggs: { pot: 'pan', need: { egg: false, salo: true, onion: true }, salt: true },
  omelet: { pot: 'pan', need: { egg: false, potato: true, onion: true }, salt: true },
  roast: { pot: 'pan', need: { meat: true, potato: true, onion: true }, salt: true },
  patties: { pot: 'pan', need: { meat: true, egg: false, onion: true }, salt: true },
  fries: { pot: 'pan', need: { potato: true, salo: true, onion: true }, salt: true },
  bigos: { pot: 'pan', need: { cabbage: true, meat: true, onion: true }, salt: true },
  fishfry: { pot: 'pan', need: { fish: true, onion: true }, salt: true },
} satisfies Record<string, Dish>
export type DishId = keyof typeof DISHES
export const DISH_IDS = Object.keys(DISHES) as DishId[]
export const dishOf = (id: DishId): Dish => DISHES[id]
