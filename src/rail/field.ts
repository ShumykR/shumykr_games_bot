/** The carpet: cells of a leg between two towns. x goes from 0 to WIDE - 1, y grows along the way of the train. */
import type { Rng } from '../engine/types'

export const WIDE = 9
/** `wood` and `iron` lie loose, for anybody to pick up. */
export type Thing = 'tree' | 'rock' | 'water' | 'bridge' | 'house' | 'bog' | 'wood' | 'iron'
export type Cell = readonly [x: number, y: number]
export type Cells = Record<string, Thing>
export const key = (x: number, y: number) => `${x},${y}`
export const cellOf = (k: string): Cell => k.split(',').map(Number) as [number, number]
export const SIDES: readonly Cell[] = [[0, 1], [1, 0], [-1, 0], [0, -1]]
export const steps = (a: Cell, b: Cell) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])

export type TownId = 'rivne' | 'zhytomyr'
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
  cat: boolean
}
export const TOWNS: Record<TownId, Town> = {
  rivne: { long: 20, speed: 0.155, trees: 0.66, rocks: 0.42, bog: 0.5, rivers: 0, cows: 0, cat: false },
  zhytomyr: { long: 24, speed: 0.2, trees: 0.5, rocks: 0.62, bog: 0, rivers: 2, cows: 2, cat: true },
}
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
export function newLeg(town: Town, [sx, sy]: Cell, rng: Rng): Leg {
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
  // Enough for the rails, and never far: some of both in every seven rows.
  const spot = (y0: number, y1: number): Cell | null => {
    for (let i = 0; i < 200; i++) {
      const [x, y] = [Math.floor(rng() * WIDE), y0 + Math.floor(rng() * (y1 - y0))]
      if (!cells[key(x, y)] && !free(x, y)) return [x, y]
    }
    return null
  }
  const count = (what: Thing, y0: number, y1: number) => Object.entries(cells).filter(([k, v]) => v === what && cellOf(k)[1] >= y0 && cellOf(k)[1] < y1).length
  for (const what of ['tree', 'rock'] as const)
    for (let y = from; y < gate; y += 7)
      for (let n = count(what, y, y + 7); n < BAND; n++) {
        const at = spot(y, Math.min(gate, y + 7))
        if (at) cells[key(...at)] = what
      }
  for (let i = 0; i < town.rivers; i++) {
    let y = from + 7 + i * 8 + Math.floor(rng() * 2)
    for (let x = 0; x < WIDE; x++) {
      cells[key(x, y)] = 'water'
      if (x < WIDE - 1 && rng() < 0.25) cells[key(x, ++y)] = 'water'
    }
  }
  const pre: Cell[] = Array.from({ length: PLATFORM }, (_, i) => [cx, gate + i])
  for (const [x, y] of pre) delete cells[key(x, y)]
  const side = cx < WIDE / 2 ? 1 : -1
  for (const y of [gate + 1, gate + 2]) cells[key(cx + side, y)] = 'house'
  const cows: Cell[] = []
  for (let i = 0; i < town.cows; i++) {
    const at = spot(from + 4, gate - 3)
    if (at) cows.push(at)
  }
  return { cells, pre, side, cows }
}
