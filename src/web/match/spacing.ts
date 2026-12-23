/** How much room each territory's counter has. */
import type { MapDef } from '../../engine/types'

/** A label point and the distance to the nearest other one, both in map units. */
export interface Spot {
  at: [number, number]
  spacing: number
}

/** Counters no wider than their own spacing never overlap, whatever the neighbour's size. */
export function spotsOf(map: MapDef): Map<string, Spot> {
  return new Map(
    map.territories.map((a) => {
      const others = map.territories.filter((b) => b !== a).map((b) => Math.hypot(a.label[0] - b.label[0], a.label[1] - b.label[1]))
      return [a.id, { at: a.label, spacing: Math.min(...others) }]
    }),
  )
}

export interface Room {
  /** The smallest spacing on the map: the camera must be able to come close enough for it. */
  tightest: number
  /** The spacing a match opens at. On a map with tiny countries it is larger, or it would open on a few of them. */
  typical: number
}

export function roomOf(map: MapDef, spots: Map<string, Spot>): Room {
  const tightest = Math.min(...[...spots.values()].map((s) => s.spacing))
  return { tightest, typical: Math.max(tightest, Math.max(map.width, map.height) / 30) }
}
