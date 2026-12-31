/** Who cooks where. Every cook begins a dish and goes on to the next kitchen; all cook at the same time. */
import type { Rng } from '../engine/types'
import { cook, noteFor, seen, suppose, type Sign } from './cook'
import { DISH_IDS, FOODS, OLD_DISHES, OLD_FOODS, type DishId } from './food'
import { judge, slips, type Slip, type Verdict } from './judge'
import { newKitchen, shift, type Done, type Kitchen } from './stove'

/** The first one knows what to do and has time only to begin: with more nobody would ever mistake the dish (`npm run simulate:kitchen`). */
export const FIRST_S = 15
export const SHIFT_S = 35
export const MOST_COOKS = 8
const MOST_SHIFTS = 4
/** The computer's cook between two friends. */
export const APPRENTICE = -1

/** `auto`: done by the computer in place of a player who was not there. */
export interface Shift { cook: number; acts: Done[]; note: Sign[]; seconds: number; guess?: DishId; auto?: true }
export interface Party {
  cooks: number
  /** How many each cook has. */
  shifts: number
  orders: DishId[]
  /** By the dish: what each of its cooks has done, so far. */
  done: Shift[][]
  /**
   * Two friends: a dish would come back to the one who has begun it. So there are two rounds, each begins one and ends the other,
   * and between them may work an apprentice of the computer.
   */
  pair?: { apprentice: boolean }
  /** Not if somebody's app knows only the old menu; nor in a party begun before there was another. */
  full?: true
}
export const menuOf = (p: Pick<Party, 'full'>) => (p.full ? DISH_IDS : OLD_DISHES)
export const shelfOf = (p: Pick<Party, 'full'>) => (p.full ? FOODS : OLD_FOODS)

export function newParty(cooks: number, rng: Rng, apprentice = true, full = true): Party {
  const dishes = cooks === 2 ? 4 : cooks
  const orders: DishId[] = []
  const bag = [...(full ? DISH_IDS : OLD_DISHES)]
  while (orders.length < dishes) orders.push(...bag.splice(Math.floor(rng() * bag.length), 1))
  return { cooks, shifts: cooks === 2 ? 4 : Math.min(MOST_SHIFTS, cooks), orders, done: orders.map(() => []), ...(cooks === 2 ? { pair: { apprentice } } : {}), ...(full ? { full } : {}) }
}
/** The dish a cook works at in a shift: each time that of the next neighbour. */
export const dishAt = (p: Party, cook: number, n: number) => (p.pair ? (n >> 1) * 2 + (n & 1 ? 1 - cook : cook) : (cook + n) % p.cooks)
export const isFirst = (p: Party, n: number) => (p.pair ? !(n & 1) : n === 0)
/** After it the dish is served. */
export const isLast = (p: Party, n: number) => (p.pair ? !!(n & 1) : n === p.shifts - 1)
export const secondsAt = (p: Party, n: number) => (isFirst(p, n) ? FIRST_S : SHIFT_S)

/** The kitchen as it is left after the first `n` shifts of a dish. */
export function kitchenOf(p: Party, dish: number, n = p.done[dish].length): Kitchen {
  const k = newKitchen()
  for (const s of p.done[dish].slice(0, n)) shift(k, s.acts, s.seconds)
  return k
}
/** The computer does the next shift of a dish: it knows no more than a player would. */
export function computerShift(p: Party, dish: number, who: number, seconds: number, rng: Rng): Shift {
  const shifts = p.done[dish]
  const k = kitchenOf(p, dish)
  const before = shifts[shifts.length - 1]
  const id = before ? suppose(seen(k), before.note, rng, menuOf(p)) : p.orders[dish]
  const acts = cook(k, id, seconds, rng, shelfOf(p))
  return { cook: who, acts, seconds, note: noteFor(id, seen(shift(k, acts, seconds)), rng), ...(before ? { guess: id } : {}) }
}
/** All have gone out of the kitchens after shift `n`: the apprentice comes in. */
export function between(p: Party, n: number, rng: Rng): void {
  if (!p.pair?.apprentice || !isFirst(p, n)) return
  for (const c of [0, 1]) p.done[dishAt(p, c, n)].push(computerShift(p, dishAt(p, c, n), APPRENTICE, SHIFT_S, rng))
}

export interface Result extends Verdict { order: DishId; slips: Slip[]; kitchen: Kitchen; shifts: Shift[] }
export function resultFrom(order: DishId, shifts: Shift[]): Result {
  const kitchen = newKitchen()
  for (const s of shifts) shift(kitchen, s.acts, s.seconds)
  return { ...judge(kitchen, order), order, kitchen, shifts, slips: slips(newKitchen(), order, shifts) }
}
export const resultOf = (p: Party, dish: number) => resultFrom(p.orders[dish], p.done[dish])
/** The idea has come to the last cook. */
export const isThrough = (r: { order: DishId; shifts: Shift[] }) => r.shifts[r.shifts.length - 1]?.guess === r.order
/** Of all the stars there could be, 0 to 1. */
export const fame = (results: readonly { stars: number }[]) => results.reduce((sum, r) => sum + r.stars, 0) / (5 * results.length)
