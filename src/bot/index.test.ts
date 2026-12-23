import { describe, expect, it } from 'vitest'
import { applyAction, createGame, viewFor, type GameState, type MapDef, type PlayerId } from '../engine'
import { testMap } from '../engine/testMap'
import { randomAction } from '../engine/testPlay'
import { seededRng } from '../engine/testRng'
import { getMap, MAP_IDS } from '../maps'
import { chooseAction } from './index'

const GAMES = 200
const maps: [string, MapDef][] = [['test grid', testMap], ...MAP_IDS.map((id): [string, MapDef] => [id, getMap(id)])]

/** Plays one game; applyAction throws on any illegal action, which fails the test. */
function play(map: MapDef, seed: number, bots: PlayerId[], onDecision?: (ms: number) => void): GameState {
  const rng = seededRng(seed)
  let s = createGame(map, rng)
  for (let step = 0; s.phase !== 'over'; step++) {
    if (step > 2000) throw new Error('game does not end')
    let action
    if (bots.includes(s.current)) {
      const view = viewFor(s, s.current)
      const start = performance.now()
      action = chooseAction(map, view, rng)
      onDecision?.(performance.now() - start)
    } else action = randomAction(map, s, rng)
    s = applyAction(map, s, s.current, action, rng).state
  }
  return s
}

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
  it(`plays only legal actions over ${GAMES} games against itself`, () => {
    for (let game = 0; game < GAMES; game++) expect(play(map, game + 1, [0, 1]).phase).toBe('over')
  }, 120_000)

  it(`beats the random policy in at least 90% of ${GAMES} games`, () => {
    let wins = 0
    for (let game = 0; game < GAMES; game++) {
      const seat = (game % 2) as PlayerId
      if (play(map, 1000 + game, [seat]).winner === seat) wins++
    }
    expect(wins / GAMES).toBeGreaterThanOrEqual(0.9)
  }, 120_000)
})

/** A 7x7 grid: more territories than the largest planned map. */
function bigMap(): MapDef {
  const size = 7
  const territories = Array.from({ length: size * size }, (_, i) => {
    const r = Math.floor(i / size)
    const c = i % size
    return {
      ...testMap.territories[0],
      id: `t${i}`,
      cap: 5,
      neighbors: [r > 0 && i - size, r < size - 1 && i + size, c > 0 && i - 1, c < size - 1 && i + 1]
        .filter((n): n is number => n !== false)
        .map((n) => `t${n}`),
      region: `g${r}`,
    }
  })
  const regions = Array.from({ length: size }, (_, i) => ({ id: `g${i}`, name: testMap.name, bonus: 2 }))
  return { ...testMap, territories, regions }
}

describe('speed', () => {
  it('decides in under 50 ms on a 49-territory map', () => {
    let slowest = 0
    const map = bigMap()
    for (let game = 0; game < 10; game++) play(map, game + 1, [0, 1], (ms) => (slowest = Math.max(slowest, ms)))
    expect(slowest).toBeLessThan(50)
  }, 120_000)
})
