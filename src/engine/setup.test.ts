import { describe, expect, it } from 'vitest'
import { createGame } from './index'
import { testMap } from './testMap'
import { seededRng } from './testRng'
import type { MapDef } from './types'

function distance(map: MapDef, a: string, b: string): number {
  let frontier = [a]
  const seen = new Set(frontier)
  for (let d = 0; frontier.length; d++) {
    if (frontier.includes(b)) return d
    frontier = frontier.flatMap((id) => map.territories.find((t) => t.id === id)!.neighbors).filter((id) => !seen.has(id) && !!seen.add(id))
  }
  return Infinity
}

const capOf = (id: string) => testMap.territories.find((t) => t.id === id)!.cap

describe('createGame', () => {
  it('deals a legal start for many seeds', () => {
    for (let seed = 0; seed < 300; seed++) {
      const s = createGame(testMap, seededRng(seed))
      const second = s.first === 0 ? 1 : 0
      const cells = Object.values(s.cells)
      expect(cells).toHaveLength(16)
      expect(cells.filter((c) => c.owner === s.first)).toHaveLength(6)
      expect(cells.filter((c) => c.owner === second)).toHaveLength(7)
      expect(distance(testMap, s.capitals[0], s.capitals[1])).toBeGreaterThanOrEqual(3)
      for (const p of [0, 1] as const) {
        expect(s.cells[s.capitals[p]]).toEqual({ owner: p, units: 3 })
        expect(capOf(s.capitals[p])).toBeGreaterThanOrEqual(4)
      }
      for (const [id, c] of Object.entries(s.cells)) {
        if (s.capitals.includes(id)) continue
        if (c.owner === null) expect([1, 2]).toContain(c.units)
        else expect(c.units).toBe(2)
      }
      expect(s).toMatchObject({ mapId: testMap.id, round: 1, current: s.first, phase: 'attack', reinforcements: 0, winner: null, hands: [[], []] })
    }
  })

  it('picks the first player at random unless given', () => {
    const firsts = new Set(Array.from({ length: 50 }, (_, i) => createGame(testMap, seededRng(i)).first))
    expect(firsts.size).toBe(2)
    expect(createGame(testMap, seededRng(1), 1).current).toBe(1)
  })

  it('terminates with a constant rng and on a map too small for the capital distance', () => {
    expect(createGame(testMap, () => 0).phase).toBe('attack')
    // every territory borders every other one
    const tight: MapDef = {
      ...testMap,
      territories: testMap.territories.map((t) => ({ ...t, neighbors: testMap.territories.map((n) => n.id).filter((id) => id !== t.id) })),
    }
    const s = createGame(tight, seededRng(3))
    expect(s.capitals[0]).not.toBe(s.capitals[1])
    expect(s.cells[s.capitals[0]].owner).toBe(0)
    expect(s.cells[s.capitals[1]].owner).toBe(1)
  })
})
