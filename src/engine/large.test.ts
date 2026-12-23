import { describe, expect, it } from 'vitest'
import { ALL_MAP_IDS, getMap } from '../maps'
import { CONFIG, sizeRules } from './config'
import { finishTurn, scheduledAttacks } from './rules'
import { createGame } from './setup'
import { seededRng } from './testRng'

describe('rules by map size', () => {
  it('are the large ones only on the World', () => {
    const large = ALL_MAP_IDS.filter((id) => sizeRules(getMap(id).territories.length) === CONFIG.largeMap)
    expect(large).toEqual(['world2'])
  })

  it.each([
    ['ukraine', [6, 7], [2, 3, 4, 5]],
    ['world2', [16, 16], [2, 5, 6, 8]],
  ] as const)('%s: starting land and attacks', (id, land, [opening, ...later]) => {
    const map = getMap(id)
    const rng = seededRng(3)
    const s = createGame(map, rng, 0)
    const owned = (p: number) => Object.values(s.cells).filter((c) => c.owner === p).length
    expect([owned(0), owned(1)]).toEqual(land)
    expect(s.attacksLeft).toBe(opening)
    expect(finishTurn(map, s, rng).state.attacksLeft).toBe(later[0])
    expect([1, 5, 8].map((round) => scheduledAttacks(map, round))).toEqual(later)
  })
})
