import { describe, expect, it } from 'vitest'
import type { MapDef, TerritoryDef } from '../../engine/types'
import { ALL_MAP_IDS, getMap } from '../../maps'
import { seaLinkSegments } from './seaLinks'

const square = (id: string, x: number, y: number, size = 20): TerritoryDef => ({
  id,
  name: { uk: id, en: id },
  path: `M${x} ${y}L${x + size / 2} ${y}L${x + size} ${y}L${x + size} ${y + size / 2}L${x + size} ${y + size}L${x + size / 2} ${y + size}L${x} ${y + size}L${x} ${y + size / 2}Z`,
  label: [x + size / 2, y + size / 2],
  cap: 3,
  neighbors: [],
  region: 'r',
})
const map = (...territories: TerritoryDef[]): MapDef => ({ id: 'world', name: { uk: '', en: '' }, width: 200, height: 100, territories, regions: [], seaLinks: [] })

describe('seaLinkSegments', () => {
  it('runs from coast to coast, not between the counters', () => {
    const [segment, ...rest] = seaLinkSegments(map(square('a', 10, 40), square('b', 60, 40)), 'a', 'b')
    expect(rest).toEqual([])
    expect(segment[0][0]).toBe(30)
    expect(segment[1][0]).toBe(60)
  })

  it('goes round the land in between when it can', () => {
    // A block sits between the lower halves; the upper corners see each other over open sea.
    const [[from, to]] = seaLinkSegments(map(square('a', 10, 40), square('b', 80, 40), square('wall', 45, 45)), 'a', 'b')
    expect([from[1], to[1]]).toEqual([40, 40])
  })

  it('leaves both edges of the map when the lands are more than half the map apart', () => {
    const [west, east] = seaLinkSegments(map(square('a', 2, 40), square('b', 170, 30)), 'a', 'b')
    expect(west[0][0]).toBe(2)
    expect(west[1][0]).toBeLessThan(0)
    expect(east[0][0]).toBe(190)
    expect(east[1][0]).toBeGreaterThan(200)
  })

  it('is quick on every map: a match cannot open before it is done', () => {
    for (const id of ALL_MAP_IDS) {
      const real = getMap(id)
      const start = performance.now()
      for (const [a, b] of real.seaLinks) seaLinkSegments(real, a, b)
      expect(performance.now() - start, id).toBeLessThan(500)
    }
  })
})
