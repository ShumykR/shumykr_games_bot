/** Cooks led by the computer: they hurry, forget and guess as people do. They get only what a person would see. */
import type { Rng } from '../engine/types'
import { DISH_IDS, dishOf, FOODS, type DishId, type Food } from './food'
import { apply, can, flares, foodsOf, isBurnt, isCut, isReady, wraps, pass, type Act, type Done, type Kitchen } from './stove'

/** The pictures for the note to the next cook. There is no food among them: a beetroot in the note would say it all. */
export const SIGNS = ['pot', 'pan', 'water', 'fire', 'salt', 'sugar', 'knife', 'hurry', 'dont', 'taste', 'ask', 'sorry', 'good'] as const
export type Sign = (typeof SIGNS)[number]
export const NOTE = 3

/** What anybody can see: salt and sugar are not to be seen. */
export function seen(k: Kitchen): Kitchen {
  const copy = structuredClone(k)
  for (const v of [copy.pot, copy.pan]) v.salt = v.sugar = 0
  return copy
}

/** How much each dish looks like what is in the kitchen and in the note. */
export function likeness(k: Kitchen, note: readonly Sign[], id: DishId): number {
  const d = dishOf(id)
  let sum = 0
  for (const pot of ['pot', 'pan'] as const)
    for (const food of new Set(k[pot].items.flatMap(foodsOf))) sum += food in d.need ? (pot === d.pot ? 1 : 0.1) : -0.8
  if (k.board) for (const food of foodsOf(k.board)) sum += food in d.need ? 0.5 : -0.4
  // What is wrapped, or cut though it should be wrapped, says a lot.
  for (const i of [...k.pot.items, ...k.pan.items, ...(k.board ? [k.board] : [])]) {
    if (i.fill) sum += d.roll?.[0] === i.food && d.roll[1] === i.fill ? 0.8 : -0.5
    else if (d.roll?.includes(i.food) && isCut(i)) sum -= 0.5
  }
  if (k[d.pot].water) sum += d.water ? 0.4 : -0.8
  for (const s of note) {
    if (s === 'pot' || s === 'pan') sum += s === d.pot ? 0.5 : -0.5
    if (s === 'water' || s === 'sugar' || s === 'salt') sum += d[s] ? 0.5 : -0.4
  }
  // Of two that fit alike the one with less still to do.
  return sum - Object.keys(d.need).length * 0.1
}

/** What the cook takes the dish for. */
export function suppose(k: Kitchen, note: readonly Sign[], rng: Rng, menu: readonly DishId[] = DISH_IDS, doubt = 3.6): DishId {
  const all = menu.map((id) => ({ id, fit: likeness(k, note, id) + rng() * doubt }))
  return all.sort((a, b) => b.fit - a.fit)[0].id
}

/** Six dishes to choose from: the right one and those most like what is in the kitchen, always in the order of the cookery book. */
export function choices(k: Kitchen, order: DishId, rng: Rng, menu: readonly DishId[] = DISH_IDS): DishId[] {
  const others = menu.filter((id) => id !== order).map((id) => ({ id, fit: likeness(k, [], id) + rng() })).sort((a, b) => b.fit - a.fit)
  const six = new Set([order, ...others.slice(0, 5).map((o) => o.id)])
  return DISH_IDS.filter((id) => six.has(id))
}

/** A shift of a cook who means to make `id`. */
export function cook(start: Kitchen, id: DishId, seconds: number, rng: Rng, shelf: readonly Food[] = FOODS): Done[] {
  const k = seen(start)
  const d = dishOf(id)
  const out: Done[] = []
  let now = 0.8 + rng() * 1.6
  const last = seconds - 0.6
  const pace = 1.15 + rng() * 0.6
  const act = (a: Act, takes: number): boolean => {
    if (a.k !== 'cover' && flares(k.pan) && rng() < 0.6) act({ k: 'cover' }, 0.6)
    if (now > last || !can(k, a)) return false
    out.push({ ...a, at: Math.round(now * 100) / 100 })
    apply(k, a)
    const next = now + takes * pace * (0.8 + rng() * 0.4)
    pass(k, now, next)
    now = next
    return true
  }
  const v = k[d.pot]
  const other = k[d.pot === 'pot' ? 'pan' : 'pot']
  if (flares(k.pan) && rng() < 0.85) act({ k: 'cover' }, 0.6)
  // Something burns already.
  if (v.items.some(isBurnt) && rng() < 0.6) {
    if (v.items.every(isBurnt) && rng() < 0.7) act({ k: 'bin', to: d.pot }, 1.6)
    else if (v.on) act({ k: 'fire', to: d.pot }, 0.8)
  }
  if (other.on && rng() < 0.6) act({ k: 'fire', to: d.pot === 'pot' ? 'pan' : 'pot' }, 0.8)
  if (d.water && !v.water) for (let n = rng() < 0.2 ? -1 : 0; n < 2; n++) act({ k: 'water', to: d.pot }, 0.7)
  if (!v.on && rng() < 0.85) act({ k: 'fire', to: d.pot }, 0.8)

  const needs = (Object.entries(d.need) as [Food, boolean][]).filter(([food]) => !d.roll?.includes(food) && !v.items.some((i) => i.food === food && !isBurnt(i)))
  // One forgets, another takes a wrong thing from the shelf.
  if (needs.length > 1 && rng() < 0.3) needs.splice(Math.floor(rng() * needs.length), 1)
  needs.sort(() => rng() - 0.5)
  if (rng() < 0.16) {
    const wrong = (['onion', 'berry', 'apple', 'fish', 'egg', 'cabbage', 'beet', 'pumpkin', 'cheese', 'millet'] as const).filter((f) => !(f in d.need) && shelf.includes(f))
    needs.splice(Math.floor(rng() * (needs.length + 1)), 0, [wrong[Math.floor(rng() * wrong.length)], rng() < 0.5])
  }
  const wrap = (): boolean => {
    const [base, fill] = d.roll!
    if (!k.board && !act({ k: 'put', food: base, to: 'board' }, 1.3)) return false
    if (!k.board!.fill) act({ k: 'put', food: fill, to: 'board' }, 1.3)
    while (k.board!.fill && !isCut(k.board!) && act({ k: 'cut' }, 0.45));
    return act({ k: 'pour', to: d.pot }, 1.3)
  }
  const rolled = () => v.items.some((i) => i.fill === d.roll?.[1] && !isBurnt(i))
  if (k.board) {
    const { food, fill } = k.board
    if (food === d.roll?.[0] && !rolled() && (fill ? fill === d.roll[1] : wraps(k.board))) wrap()
    else if (food in d.need && !v.items.some((i) => i.food === food)) {
      while (d.need[food] && !isCut(k.board) && act({ k: 'cut' }, 0.5));
      act({ k: 'pour', to: d.pot }, 1.3)
      const at = needs.findIndex(([f]) => f === food)
      if (at >= 0) needs.splice(at, 1)
    } else act({ k: 'bin', to: 'board' }, 1.2)
  }
  if (d.roll && !rolled() && rng() < 0.9) wrap()
  for (const [food, cut] of needs) {
    if (cut && !k.board && rng() < 0.92) {
      if (!act({ k: 'put', food, to: 'board' }, 1.4)) break
      while (k.board && !isCut(k.board) && act({ k: 'cut' }, 0.45));
      act({ k: 'pour', to: d.pot }, 1.4)
    } else act({ k: 'put', food, to: d.pot }, 1.4)
  }
  // Nobody knows whether it has been salted.
  const spice = d.sugar ? 'sugar' : 'salt'
  if (rng() < 0.75) for (let n = 0; n < 1 + +(rng() < 0.35); n++) act({ k: spice, to: d.pot }, 0.7)
  // Off in time, if the cook looks at all.
  if (d.pot === 'pan' && rng() < 0.7)
    while (now < last && v.on) {
      if (v.items.length && v.items.every(isReady)) act({ k: 'fire', to: 'pan' }, 0.6)
      else {
        pass(k, now, now + 0.5)
        now += 0.5
      }
    }
  return out
}

/** Up to three pictures: how it is made, and often a worry. */
export function noteFor(id: DishId, k: Kitchen, rng: Rng): Sign[] {
  const d = dishOf(id)
  const bag: Sign[] = [d.pot, ...(d.water ? (['water'] as const) : []), ...(d.sugar ? (['sugar'] as const) : (['salt'] as const))]
  const out: Sign[] = []
  while (out.length < 2 && bag.length) out.push(...bag.splice(Math.floor(rng() * bag.length), 1))
  const worries: Sign[] = k.pan.items.some(isBurnt) ? ['sorry'] : k.pan.on || k.pot.on ? ['fire', 'hurry'] : ['ask', 'good', 'knife']
  out.push(worries[Math.floor(rng() * worries.length)])
  return out
}
