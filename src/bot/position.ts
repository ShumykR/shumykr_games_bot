import { CONFIG, winChance, type GameView, type MapDef, type PlayerId } from '../engine'

/** A map with territories as indices, prepared once. */
export interface Graph {
  ids: string[]
  index: Map<string, number>
  caps: number[]
  neighbors: number[][]
  region: number[]
  regionSize: number[]
  regionBonus: number[]
}

const graphs = new WeakMap<MapDef, Graph>()

export function graphOf(map: MapDef): Graph {
  let g = graphs.get(map)
  if (!g) {
    const ids = map.territories.map((t) => t.id)
    const index = new Map(ids.map((id, i) => [id, i]))
    const region = map.territories.map((t) => map.regions.findIndex((r) => r.id === t.region))
    g = {
      ids,
      index,
      caps: map.territories.map((t) => t.cap),
      neighbors: map.territories.map((t) => t.neighbors.map((n) => index.get(n)!)),
      region,
      regionSize: map.regions.map((_, r) => region.filter((x) => x === r).length),
      regionBonus: map.regions.map((r) => r.bonus),
    }
    graphs.set(map, g)
  }
  return g
}

export const NEUTRAL = -1

/** The part of the board the bot changes while looking ahead. Typed arrays: copying and scanning them is most of its work. */
export interface Board {
  owner: Int8Array
  units: Int8Array
  fortified: [number, number]
}

export function boardOf(g: Graph, view: GameView): Board {
  const fortified = (p: PlayerId) => g.index.get(view.fortified[p] ?? '') ?? -1
  return {
    owner: Int8Array.from(g.ids, (id) => view.cells[id].owner ?? NEUTRAL),
    units: Int8Array.from(g.ids, (id) => view.cells[id].units),
    fortified: [fortified(0), fortified(1)],
  }
}

export const copy = (b: Board): Board => ({ owner: b.owner.slice(), units: b.units.slice(), fortified: [b.fortified[0], b.fortified[1]] })

const odds: number[][] = []

/** Cached winChance. */
export function chance(attack: number, defense: number): number {
  const row = (odds[attack] ??= [])
  return (row[defense] ??= winChance(attack, defense))
}

export function defense(b: Board, capitals: [number, number], t: number): number {
  const owner = b.owner[t]
  if (owner === NEUTRAL) return b.units[t]
  return b.units[t] + (capitals[owner] === t ? CONFIG.capitalDefenseBonus : 0) + (b.fortified[owner] === t ? CONFIG.fortifyBonus : 0)
}
