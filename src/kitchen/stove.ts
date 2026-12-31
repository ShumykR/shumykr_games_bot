/**
 * One kitchen. It is nothing but the list of what has been done in it and when, so the same list gives the same kitchen on every
 * device, and the show at the end is that list once more. No chance here.
 */
import type { Food, Pot } from './food'
import { POTS, WRAPS } from './food'

export interface Item {
  food: Food
  /** Strokes of the knife, or of the hands if something is wrapped in it. */
  cut: number
  fill?: Food
  /** Seconds on the fire, and how many of them without water. */
  heat: number
  dry: number
}
export interface Vessel {
  items: Item[]; water: number; salt: number; sugar: number; on: boolean
  /** Seconds that a full pot has boiled; seconds since something in the pan has begun to burn. */
  boil: number
  fat: number
}
export interface Kitchen { pot: Vessel; pan: Vessel; board: Item | null }

export type Spice = 'water' | 'salt' | 'sugar'
export type Act =
  | { k: 'put'; food: Food; to: Pot | 'board' }
  | { k: 'cut' }
  | { k: 'pour'; to: Pot } // from the board
  | { k: Spice; to: Pot }
  | { k: 'fire'; to: Pot }
  | { k: 'taste'; to: Pot }
  | { k: 'bin'; to: Pot | 'board' }
  | { k: 'cover' } // the burning pan
/** `at`: seconds since the beginning of the shift. */
export type Done = Act & { at: number }

export const CUTS = 3
/** What fits in. */
export const MOST = 8
export const FULL: Record<Spice, number> = { water: 3, salt: 5, sugar: 5 }
/** More than anybody does in a shift, and little enough for one message to the server. */
export const MOST_ACTS = 140
/** The fire stands still while the cook looks round. */
export const LOOK_S = 3

const empty = (): Vessel => ({ items: [], water: 0, salt: 0, sugar: 0, on: false, boil: 0, fat: 0 })
export const newKitchen = (): Kitchen => ({ pot: empty(), pan: empty(), board: null })
/** A full pot runs over after so long on the fire, and shows it `FOAM_S` before. */
export const BOIL_S = 20
export const FOAM_S = 7
/** The pan flares up so long after something in it has burnt, and at `ASHES_S` all is black. */
export const FLARE_S = 3
export const ASHES_S = 9

/** Cut or wrapped to the end. */
export const isCut = (i: Item) => i.cut >= CUTS
const isSmall = (i: Item) => isCut(i) && !i.fill
export const foodsOf = (i: Item): Food[] => (i.fill ? [i.food, i.fill] : [i.food])
/** What is cut is done sooner. */
export const isReady = (i: Item) => i.heat >= (isSmall(i) ? 8 : 14)
const charAt = (i: Item) => (isSmall(i) ? 27 : 34)
const EPS = 1e-6
export const isBurnt = (i: Item) => i.dry >= charAt(i) - EPS
/** How near it is to burning, 0 to 1. */
export const browned = (i: Item) => Math.min(1, i.dry / charAt(i))
/** Milk boils as water does, but with flour it is batter. */
export const isWet = (v: Vessel) => v.water > 0 || (v.items.some((i) => i.food === 'milk') && !v.items.some((i) => i.food === 'flour'))
export const isFull = (v: Vessel) => v.water >= FULL.water || (v.water === 2 && v.items.length >= 5)
export const flares = (v: Vessel) => v.fat >= FLARE_S - EPS
export const foams = (v: Vessel) => v.boil > BOIL_S - FOAM_S

function ashes(v: Vessel): void {
  for (const i of v.items) i.dry = Math.max(i.dry, charAt(i))
  Object.assign(v, { on: false, fat: 0 })
}

/** Time goes by. From one event to the next, so that it does not matter in what steps it is counted. */
export function wait(k: Kitchen, seconds: number): void {
  for (const id of POTS) {
    const v = k[id]
    let left = seconds
    while (left > 0 && (v.on || flares(v))) {
      const dries = v.on && !isWet(v)
      const burns = flares(v) || (id === 'pan' && dries && v.items.some(isBurnt))
      const boils = id === 'pot' && v.on && isFull(v) && v.items.length > 0
      const next = [left]
      if (dries) for (const i of v.items) if (!isBurnt(i)) next.push(charAt(i) - i.dry)
      if (burns) next.push(ASHES_S - v.fat)
      if (boils) next.push(BOIL_S - v.boil)
      const step = Math.min(...next)
      if (v.on)
        for (const i of v.items) {
          i.heat += step
          if (dries) i.dry += step
        }
      if (burns) v.fat += step
      if (boils) v.boil += step
      if (v.fat >= ASHES_S - EPS) ashes(v)
      // The water puts out the fire under it.
      if (v.boil >= BOIL_S - EPS) Object.assign(v, { on: false, boil: 0, water: v.water - 1 })
      left -= step
    }
  }
}

/** Something may still be laid on it. */
export const wraps = (i: Item) => WRAPS.includes(i.food) && !i.fill && !i.cut
/** False if it cannot be done. */
export function can(k: Kitchen, a: Act): boolean {
  switch (a.k) {
    case 'put':
      if (a.to !== 'board') return k[a.to].items.length < MOST
      // Milk would run off the board. On dough or a whole cabbage goes what is to be wrapped in it.
      return a.food !== 'milk' && (!k.board || (wraps(k.board) && k.board.food !== a.food))
    case 'cut':
      return !!k.board && k.board.cut < CUTS && (!!k.board.fill || !['egg', 'flour', 'millet'].includes(k.board.food))
    case 'pour':
      return !!k.board && k[a.to].items.length < MOST
    case 'water':
    case 'salt':
    case 'sugar':
      return k[a.to][a.k] < FULL[a.k]
    case 'fire':
      return true
    case 'taste':
      return k[a.to].items.length > 0 || k[a.to].water > 0
    case 'bin':
      return a.to === 'board' ? !!k.board : k[a.to].items.length + k[a.to].water + k[a.to].salt + k[a.to].sugar > 0
    case 'cover':
      return flares(k.pan)
    default:
      return false // from a newer app
  }
}
export function apply(k: Kitchen, a: Act): boolean {
  if (!can(k, a)) return false
  switch (a.k) {
    case 'put': {
      const item: Item = { food: a.food, cut: 0, heat: 0, dry: 0 }
      if (a.to !== 'board') k[a.to].items.push(item)
      else if (k.board) k.board.fill = a.food
      else k.board = item
      break
    }
    case 'cut':
      k.board!.cut++
      break
    case 'pour':
      k[a.to].items.push(k.board!)
      k.board = null
      break
    case 'water':
      // Water on burning fat: everybody has been told not to.
      if (flares(k[a.to])) ashes(k[a.to])
      k[a.to].fat = 0
      k[a.to].water++
      break
    case 'salt':
    case 'sugar':
      k[a.to][a.k]++
      break
    case 'fire':
      k[a.to].on = !k[a.to].on
      // Turned off in time; what burns already does not care.
      if (!k[a.to].on) {
        k[a.to].boil = 0
        if (!flares(k[a.to])) k[a.to].fat = 0
      }
      break
    case 'bin':
      if (a.to === 'board') k.board = null
      else Object.assign(k[a.to], { items: [], water: 0, salt: 0, sugar: 0, boil: 0, fat: 0 })
      break
    case 'cover':
      Object.assign(k.pan, { on: false, fat: 0 })
  }
  return true
}

/** From one moment of a shift to another: the fire goes only after the cook has looked round. */
export const pass = (k: Kitchen, from: number, to: number) => wait(k, Math.max(0, to - Math.max(from, LOOK_S)))
/** A whole shift, of `seconds`. What cannot be done is left out, whoever has sent it. */
export function shift(k: Kitchen, acts: readonly Done[], seconds: number): Kitchen {
  let now = 0
  for (const a of acts) {
    const at = Math.max(now, Math.min(seconds, a.at))
    pass(k, now, at)
    now = at
    apply(k, a)
  }
  pass(k, now, seconds)
  return k
}

export type Taste = 'nothing' | 'salty' | 'sea' | 'sweet' | 'both' | 'raw' | 'burnt'
/** What a spoon tells: only the strongest. */
export function taste(v: Vessel): Taste[] {
  const out: Taste[] = []
  if (v.items.some(isBurnt)) out.push('burnt')
  else if (v.items.some((i) => !isReady(i))) out.push('raw')
  if (v.salt && v.sugar) out.push('both')
  else if (v.salt) out.push(v.salt > 2 ? 'sea' : 'salty')
  else if (v.sugar) out.push('sweet')
  else out.push('nothing')
  return out
}
