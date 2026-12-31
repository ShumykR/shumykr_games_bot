/** Who cooks where. Every cook begins a dish and goes on to the next kitchen; all cook at the same time. */
import type { Rng } from '../engine/types'
import type { Sign } from './cook'
import { DISH_IDS, type DishId } from './food'
import { judge, slips, type Slip, type Verdict } from './judge'
import { newKitchen, shift, type Done, type Kitchen } from './stove'

/** The first one knows what to do and has time only to begin: with more nobody would ever mistake the dish (`npm run simulate:kitchen`). */
export const FIRST_S = 15
export const SHIFT_S = 35
export const MOST_SHIFTS = 4

export interface Shift { cook: number; acts: Done[]; note: Sign[]; seconds: number; guess?: DishId }
export interface Party {
  cooks: number
  shifts: number
  orders: DishId[]
  /** By the dish: what each of its cooks has done, so far. */
  done: Shift[][]
}
export const secondsOf = (n: number) => (n ? SHIFT_S : FIRST_S)
export function newParty(cooks: number, rng: Rng): Party {
  const orders: DishId[] = []
  while (orders.length < cooks) {
    const bag = [...DISH_IDS]
    while (bag.length && orders.length < cooks) orders.push(...bag.splice(Math.floor(rng() * bag.length), 1))
  }
  return { cooks, shifts: Math.min(MOST_SHIFTS, cooks), orders, done: orders.map(() => []) }
}
/** The dish a cook works at in a shift: each time that of the next neighbour. */
export const dishAt = (p: Party, cook: number, n: number) => (cook + n) % p.cooks
/** The kitchen as it is left after the first `n` shifts of a dish. */
export function kitchenOf(p: Party, dish: number, n = p.done[dish].length): Kitchen {
  const k = newKitchen()
  for (const s of p.done[dish].slice(0, n)) shift(k, s.acts, s.seconds)
  return k
}

export interface Result extends Verdict { order: DishId; slips: Slip[]; kitchen: Kitchen; shifts: Shift[] }
export function resultOf(p: Party, dish: number): Result {
  const [order, shifts] = [p.orders[dish], p.done[dish]]
  const kitchen = kitchenOf(p, dish)
  return { ...judge(kitchen, order), order, kitchen, shifts, slips: slips(newKitchen(), order, shifts) }
}
/** Of all the stars there could be, 0 to 1. */
export const fame = (results: readonly Result[]) => results.reduce((sum, r) => sum + r.stars, 0) / (5 * results.length)
