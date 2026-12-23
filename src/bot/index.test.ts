import { describe, expect, it } from 'vitest'
import { createGame, viewFor, type GameState, type MapDef, type PlayerId } from '../engine'
import { testMap } from '../engine/testMap'
import { seededRng } from '../engine/testRng'
import { getMap, MAP_IDS } from '../maps'
import { chooseAction } from './index'
import { play, testLegal, testStrength } from './testGames'

// The World is in world.legal1.test.ts, world.legal2.test.ts and world.strength.test.ts.
const maps: [string, MapDef][] = [['test grid', testMap], ...MAP_IDS.filter((id) => id !== 'world2').map((id): [string, MapDef] => [id, getMap(id)])]

/** A position on the test grid: everything neutral with 1 unit except what is listed. */
function position(cells: Record<string, [PlayerId, number]>, patch: Partial<GameState> = {}): GameState {
  const s = createGame(testMap, seededRng(1), 0)
  for (const id of Object.keys(s.cells)) s.cells[id] = { owner: null, units: 1 }
  for (const [id, [owner, units]] of Object.entries(cells)) s.cells[id] = { owner, units }
  return { ...s, ...patch }
}

const decide = (s: GameState) => chooseAction(testMap, viewFor(s, s.current), seededRng(7))

describe('chooseAction', () => {
  it('takes an almost certain neutral territory', () => {
    const s = position({ r0c0: [0, 4], r3c3: [1, 3] }, { capitals: ['r0c0', 'r3c3'] })
    expect(decide(s)).toMatchObject({ t: 'attack', from: 'r0c0' })
  })

  it('ends the attack phase when every attack is hopeless', () => {
    const s = position(
      { r0c0: [0, 2], r0c1: [1, 3], r1c0: [1, 2], r1c1: [1, 5], r3c3: [1, 3] },
      { capitals: ['r0c0', 'r1c1'] },
    )
    s.cells.r1c0.units = 5
    s.cells.r0c1.units = 5
    expect(decide(s)).toEqual({ t: 'endAttack' })
  })

  it('reinforces the front, not the rear', () => {
    const s = position(
      { r0c0: [0, 1], r0c1: [0, 1], r1c0: [0, 1], r1c1: [0, 1], r1c2: [1, 3] },
      { capitals: ['r0c0', 'r1c2'], phase: 'reinforce', reinforcements: 2 },
    )
    const action = decide(s)
    expect(action.t).toBe('reinforce')
    if (action.t !== 'reinforce') return
    expect(action.placements.r0c0 ?? 0).toBe(0)
  })

  it('plans the chain: how many attacks are left decides where the first one goes', () => {
    // r1c0 holds only 2 units, r0c1 holds 3 and so can carry an attack further
    const s = position({ r0c0: [0, 4], r2c0: [1, 1], r3c3: [1, 2] }, { capitals: ['r0c0', 'r3c3'], round: 2, capitalClaimed: [true, true] })
    expect(decide({ ...s, attacksLeft: 1 })).toEqual({ t: 'attack', from: 'r0c0', to: 'r1c0' })
    expect(decide({ ...s, attacksLeft: 2 })).toEqual({ t: 'attack', from: 'r0c0', to: 'r0c1' })
  })

  it('never asks the view for anything hidden', () => {
    const s = position({ r0c0: [0, 4], r0c1: [1, 3] }, { capitals: ['r0c0', 'r0c1'] })
    const view = viewFor(s, 0)
    for (const key of ['hands']) {
      Object.defineProperty(view, key, {
        get() {
          throw new Error(`bot read ${key}`)
        },
        enumerable: false,
      })
    }
    expect(() => chooseAction(testMap, view, seededRng(1))).not.toThrow()
  })

  it('does not change the view it is given', () => {
    const view = viewFor(createGame(testMap, seededRng(3)), 0)
    const copy = structuredClone(view)
    chooseAction(testMap, view, seededRng(1))
    expect(view).toEqual(copy)
  })
})

describe.each(maps)('bot on %s', (_, map) => {
  testLegal(map)
  testStrength(map)
})

describe('speed', () => {
  it('decides in under 50 ms on the largest map', () => {
    let slowest = 0
    const largest = MAP_IDS.map(getMap).reduce((a, b) => (b.territories.length > a.territories.length ? b : a))
    for (let game = 0; game < 10; game++) play(largest, game + 1, [0, 1], (ms) => (slowest = Math.max(slowest, ms)))
    expect(slowest).toBeLessThan(50)
  }, 120_000)
})
