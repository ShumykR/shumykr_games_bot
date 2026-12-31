/**
 * One kitchen. It is nothing but the list of what has been done in it and when, so the same list gives the same kitchen on every
 * device, and the show at the end is that list once more. No chance here.
 */
import type { Food, Pot } from './food'
import { POTS } from './food'

export interface Item {
  food: Food
  cut: number
  /** Seconds on the fire, and how many of them without water. */
  heat: number
  dry: number
}
export interface Vessel { items: Item[]; water: number; salt: number; sugar: number; on: boolean }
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

const empty = (): Vessel => ({ items: [], water: 0, salt: 0, sugar: 0, on: false })
export const newKitchen = (): Kitchen => ({ pot: empty(), pan: empty(), board: null })
export const isCut = (i: Item) => i.cut >= CUTS
/** What is cut is done sooner. */
export const isReady = (i: Item) => i.heat >= (isCut(i) ? 8 : 14)
export const isBurnt = (i: Item) => i.dry >= (isCut(i) ? 27 : 34)
/** How near it is to burning, 0 to 1. */
export const browned = (i: Item) => Math.min(1, i.dry / (isCut(i) ? 27 : 34))

/** Time goes by. */
export function wait(k: Kitchen, seconds: number): void {
  for (const id of POTS) {
    const v = k[id]
    if (!v.on) continue
    for (const i of v.items) {
      i.heat += seconds
      if (!v.water) i.dry += seconds
    }
  }
}

/** False if it cannot be done. */
export function can(k: Kitchen, a: Act): boolean {
  switch (a.k) {
    case 'put':
      return a.to === 'board' ? !k.board : k[a.to].items.length < MOST
    case 'cut':
      // An egg is broken, not cut.
      return !!k.board && k.board.cut < CUTS && k.board.food !== 'egg'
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
  }
}
export function apply(k: Kitchen, a: Act): boolean {
  if (!can(k, a)) return false
  switch (a.k) {
    case 'put': {
      const item: Item = { food: a.food, cut: 0, heat: 0, dry: 0 }
      if (a.to === 'board') k.board = item
      else k[a.to].items.push(item)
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
    case 'salt':
    case 'sugar':
      k[a.to][a.k]++
      break
    case 'fire':
      k[a.to].on = !k[a.to].on
      break
    case 'bin':
      if (a.to === 'board') k.board = null
      else Object.assign(k[a.to], { items: [], water: 0, salt: 0, sugar: 0 })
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
