/** The carpet: cells of a leg between two towns. x goes from 0 to WIDE - 1, y grows along the way of the train. */
import type { Rng } from '../engine/types'

export const WIDE = 9
/** `wood`, `iron` and parcels lie loose, for anybody to pick up. */
export type Thing = 'tree' | 'rock' | 'water' | 'bridge' | 'house' | 'bog' | 'wood' | 'iron' | 'parcel'
export type Cell = readonly [x: number, y: number]
export type Cells = Record<string, Thing>
export const key = (x: number, y: number) => `${x},${y}`
export const cellOf = (k: string): Cell => k.split(',').map(Number) as [number, number]
export const SIDES: readonly Cell[] = [[0, 1], [1, 0], [-1, 0], [0, -1]]
export const steps = (a: Cell, b: Cell) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])

export type TownId = 'rivne' | 'ternopil' | 'zhytomyr' | 'vinnytsia' | 'kyiv'
/** Where one can go from each town; the last has nowhere to go. */
export const ROADS: Record<TownId | 'lviv', readonly TownId[]> = {
  lviv: ['rivne', 'ternopil'], rivne: ['zhytomyr', 'vinnytsia'], ternopil: ['zhytomyr', 'vinnytsia'], zhytomyr: ['kyiv'], vinnytsia: ['kyiv'], kyiv: [],
}
/** What may happen on the way. `dark`: somebody turns off the light. */
export type Visit = 'cat' | 'vacuum' | 'goat' | 'dark'
export interface Town {
  /** From the last rail of the station before to the first rail of this one. */
  long: number
  /** Cells a second. */
  speed: number
  /** The share of cells in a wood, and in a field of stones. */
  trees: number
  rocks: number
  bog: number
  rivers: number
  cows: number
  /** On the short road, which has no other visits. */
  cat: boolean
  /** So many rows of water in a river. */
  wide?: number
  /** Cliffs across the whole carpet, with one gap at an edge. */
  walls?: number
  /** Trees in every seven rows, if there are fewer than elsewhere. */
  few?: number
  /** What always comes, and how many of the others. */
  always?: Visit
  visits?: number
}
export const TOWNS: Record<TownId, Town> = {
  rivne: { long: 20, speed: 0.155, trees: 0.66, rocks: 0.42, bog: 0.5, rivers: 0, cows: 0, cat: false },
  ternopil: { long: 20, speed: 0.155, trees: 0.42, rocks: 0.5, bog: 0, rivers: 0, cows: 0, cat: false, walls: 2 },
  zhytomyr: { long: 24, speed: 0.18, trees: 0.5, rocks: 0.62, bog: 0, rivers: 2, cows: 2, cat: true, visits: 2 },
  vinnytsia: { long: 24, speed: 0.165, trees: 0.12, rocks: 0.5, bog: 0, rivers: 1, wide: 3, cows: 4, cat: false, few: 4, visits: 2 },
  kyiv: { long: 26, speed: 0.185, trees: 0.52, rocks: 0.55, bog: 0, rivers: 1, wide: 2, cows: 0, cat: false, always: 'dark', visits: 1 },
}
/** So many parcels lie aside of the way of a leg. */
export const PARCELS = 3
/** So many trees, and so many stones, there are at least in seven rows. */
const BAND = 8
/** Behind the first rail of a station, up to the last. */
export const PLATFORM = 6

export interface Leg {
  cells: Cells
  /** The rails that already lie at the station, from the near one. */
  pre: Cell[]
  /** The side of the house. */
  side: 1 | -1
  cows: Cell[]
}

/** A new leg that begins behind the last rail. Whatever is on the way can be cut, dug or bridged, so there is always a way through. */
export function newLeg(town: Town, [sx, sy]: Cell, rng: Rng, parcels = 0): Leg {
  const cells: Cells = {}
  const from = sy + 1
  const gate = sy + town.long
  let cx: number
  do cx = 1 + Math.floor(rng() * (WIDE - 2))
  while (Math.abs(cx - sx) < 2)
  const free = (x: number, y: number) => (Math.abs(x - sx) < 2 && y < from + 4) || (Math.abs(x - cx) < 2 && y >= gate - 2)
  const [a, b] = [rng() * 9, rng() * 9]
  for (let y = from; y < gate + PLATFORM; y++)
    for (let x = 0; x < WIDE; x++) {
      const wave = Math.sin(x * 1.1 + a) + Math.sin(y * 0.8 + b) + Math.sin((x + y) * 0.7 + a)
      const lot = rng()
      if (free(x, y)) continue
      if (wave > 0.3 && lot < town.trees) cells[key(x, y)] = 'tree'
      else if (wave < -0.5 && lot < town.rocks) cells[key(x, y)] = 'rock'
      else if (Math.abs(wave) < 0.3 && lot < town.bog) cells[key(x, y)] = 'bog'
      else if (lot < 0.07) cells[key(x, y)] = 'tree'
      else if (lot > 0.94) cells[key(x, y)] = 'rock'
    }
  for (let i = 0; i < town.rivers; i++) {
    let y = from + 7 + i * 8 + Math.floor(rng() * 2)
    for (let x = 0; x < WIDE; x++) {
      for (let row = 0; row < (town.wide ?? 1); row++) cells[key(x, y + row)] = 'water'
      if (x < WIDE - 1 && rng() < 0.25) cells[key(x, ++y + (town.wide ?? 1) - 1)] = 'water'
    }
  }
  const gaps = new Set<string>()
  for (let i = 0; i < (town.walls ?? 0); i++) {
    const y = from + 6 + i * 6
    const gap = rng() < 0.5 ? 0 : WIDE - 1
    for (let x = 0; x < WIDE; x++)
      for (const row of [y, y + 1]) {
        if (x === gap) {
          delete cells[key(x, row)]
          gaps.add(key(x, row))
        } else cells[key(x, row)] = 'rock'
      }
  }
  // Enough for the rails, and never far: some of both in every seven rows.
  const spot = (y0: number, y1: number): Cell | null => {
    for (let i = 0; i < 200; i++) {
      const [x, y] = [Math.floor(rng() * WIDE), y0 + Math.floor(rng() * (y1 - y0))]
      if (!cells[key(x, y)] && !free(x, y) && !gaps.has(key(x, y))) return [x, y]
    }
    return null
  }
  const count = (what: Thing, y0: number, y1: number) => Object.entries(cells).filter(([k, v]) => v === what && cellOf(k)[1] >= y0 && cellOf(k)[1] < y1).length
  for (const what of ['tree', 'rock'] as const)
    for (let y = from; y < gate; y += 7)
      for (let n = count(what, y, y + 7); n < ((what === 'tree' && town.few) || BAND); n++) {
        const at = spot(y, Math.min(gate, y + 7))
        if (at) cells[key(...at)] = what
      }
  const pre: Cell[] = Array.from({ length: PLATFORM }, (_, i) => [cx, gate + i])
  for (const [x, y] of pre) delete cells[key(x, y)]
  const side = cx < WIDE / 2 ? 1 : -1
  for (const y of [gate + 1, gate + 2]) cells[key(cx + side, y)] = 'house'
  // Aside of the straight way, one in every part of the leg: whoever fetches it leaves the rails for a while.
  for (let i = 0; i < parcels; i++) {
    const part = (gate - from - 5) / parcels
    const good: Cell[] = []
    for (let y = Math.ceil(from + 3 + i * part); y < from + 3 + (i + 1) * part; y++)
      for (let x = 0; x < WIDE; x++) if (Math.abs(x - (sx + ((cx - sx) * (y - sy)) / town.long)) >= 3 && cells[key(x, y)] !== 'water') good.push([x, y])
    if (good.length) cells[key(...good[Math.floor(rng() * good.length)])] = 'parcel'
  }
  const cows: Cell[] = []
  for (let i = 0; i < town.cows; i++) {
    const at = spot(from + 4, gate - 3)
    if (at) cows.push(at)
  }
  return { cells, pre, side, cows }
}
