import { describe, expect, it } from 'vitest'
import { makeState } from './fixtures'
import { applyAction, createGame, finishTurn, incomeFor, incomeParts, viewFor } from './index'
import { testMap } from './testMap'
import { diceRng, seededRng } from './testRng'
import type { Action, GameState, PlayerId, Rng } from './types'

const act = (s: GameState, a: Action, rng: Rng = seededRng(1), player: PlayerId = s.current) => applyAction(testMap, s, player, a, rng)

/** Ends the current turn without doing anything: the next player starts theirs. */
const pass = (s: GameState) => finishTurn(testMap, s, seededRng(1)).state

/** A failed attack: two dice of 1 against one die of 6. */
const lose = () => diceRng(1, 1, 6)

describe('attacks per turn', () => {
  it('gives the first player only 2 on the very first turn, then 3', () => {
    const start = createGame(testMap, seededRng(1), 1)
    expect(start.attacksLeft).toBe(2)
    const second = pass(start)
    expect(second.attacksLeft).toBe(3)
    expect(pass(second)).toMatchObject({ round: 2, current: 1, attacksLeft: 3 })
  })

  it('follows the schedule: 3 in rounds 1-4, 4 in rounds 5-7, 5 in rounds 8-10', () => {
    let s = createGame(testMap, seededRng(1), 0)
    s = pass(s)
    const seen: number[] = []
    while (s.phase !== 'over') {
      s = pass(s)
      if (s.phase !== 'over' && s.current === s.first) seen.push(s.attacksLeft)
    }
    expect(seen).toEqual([3, 3, 3, 4, 4, 4, 5, 5, 5]) // rounds 2..10
  })

  it('spends one on a success or a failure and then moves to maneuver by itself', () => {
    const s = makeState({ r0c0: [0, 2], r2c0: [0, 2] }, { attacksLeft: 2, assault: false })
    const first = act(s, { t: 'attack', from: 'r0c0', to: 'r0c1' }, diceRng(6, 6, 1)).state
    expect(first).toMatchObject({ phase: 'attack', attacksLeft: 1 })
    const last = act({ ...first, retreat: true }, { t: 'attack', from: 'r2c0', to: 'r2c1' }, lose()).state
    expect(last).toMatchObject({ phase: 'maneuver', attacksLeft: 0, assault: false, retreat: false })
    expect(() => act(last, { t: 'attack', from: 'r0c1', to: 'r0c2' })).toThrowError(expect.objectContaining({ code: 'wrong_phase' }))
  })

  it('counts an airborne attack', () => {
    const s = makeState({ r0c0: [0, 2] }, { attacksLeft: 1, hands: [['airborne'], []] })
    const { state } = act(s, { t: 'card', card: 'airborne', from: 'r0c0', target: 'r0c2' }, lose())
    expect(state).toMatchObject({ phase: 'maneuver', attacksLeft: 0 })
  })

  it('returns the attack spent on taking the enemy capital', () => {
    const s = makeState({ r0c1: [0, 4], r0c2: [1, 1] }, { attacksLeft: 1, capitals: ['r0c0', 'r0c2'] })
    const rng = diceRng(6, 6, 6, 6, 1, 1)
    const { state } = act(s, { t: 'attack', from: 'r0c1', to: 'r0c2' }, (() => {
      // after the dice, the card for the first capture of a capital
      let n = 0
      return () => (n++ < 6 ? rng() : 0)
    })())
    expect(state).toMatchObject({ phase: 'attack', attacksLeft: 1 })
  })

  it('gives no extra attack for a capital its owner has lost already', () => {
    const s = makeState({ r0c1: [0, 4] }, { attacksLeft: 1, capitals: ['r0c0', 'r0c2'], capitalClaimed: [false, true] })
    const { state } = act(s, { t: 'attack', from: 'r0c1', to: 'r0c2' }, diceRng(6, 6, 6, 6, 1))
    expect(state).toMatchObject({ phase: 'maneuver', attacksLeft: 0 })
  })

  it('has none outside the attack phase', () => {
    const s = makeState({}, { attacksLeft: 3 })
    expect(act(s, { t: 'endAttack' }).state.attacksLeft).toBe(0)
    expect(act(s, { t: 'resign' }).state.attacksLeft).toBe(0)
  })

  it('is shown to both players', () => {
    const s = makeState({}, { attacksLeft: 2 })
    expect(viewFor(s, 0).attacksLeft).toBe(2)
    expect(viewFor(s, 1).attacksLeft).toBe(2)
  })

  it('does not stop finishTurn', () => {
    const { state } = finishTurn(testMap, makeState({}, { attacksLeft: 3 }), seededRng(1))
    expect(state.current).toBe(1)
  })
})

describe('catch-up income', () => {
  /** Player 0 owns `mine` territories and player 1 `theirs`, capitals r0c0 and r3c3, no full region. */
  function board(mine: number, theirs: number, round = 1): GameState {
    const order = ['r0c0', 'r0c2', 'r2c0', 'r2c2', 'r0c1', 'r0c3']
    const back = ['r3c3', 'r3c1', 'r1c3', 'r1c1', 'r3c2', 'r3c0', 'r2c3', 'r2c1', 'r1c2', 'r1c0']
    const s = makeState({}, { round })
    for (const id of Object.keys(s.cells)) s.cells[id] = { owner: null, units: 1 }
    for (const id of order.slice(0, mine)) s.cells[id] = { owner: 0, units: 1 }
    for (const id of back.slice(0, theirs)) s.cells[id] = { owner: 1, units: 1 }
    return s
  }
  const help = (s: GameState, player: PlayerId = 0) => incomeParts(testMap, s, player).catchUp

  it('is 1 per 2 territories fewer, rounded up, at most 3', () => {
    expect([4, 5, 6, 7, 8, 9, 10].map((theirs) => help(board(4, theirs)))).toEqual([0, 1, 1, 2, 2, 3, 3])
    expect(help(board(2, 10))).toBe(3)
  })

  it('never goes to the player ahead', () => {
    expect(help(board(4, 7), 1)).toBe(0)
  })

  it('stops after round 7', () => {
    expect(help(board(4, 8, 7))).toBe(2)
    expect(help(board(4, 8, 8))).toBe(0)
  })

  it('is one of the parts that add up to the income', () => {
    const s = board(3, 6)
    s.cells.r0c0 = { owner: null, units: 1 }
    expect(incomeParts(testMap, s, 0)).toEqual({ territories: 1, regions: 0, catchUp: 2, capitalLoss: -2 })
    expect(incomeFor(testMap, s, 0)).toBe(1)
    expect(incomeFor(testMap, board(3, 6), 0)).toBe(4) // 2 + 2
  })

  it('is handed out as reinforcements', () => {
    const { state } = act({ ...board(3, 6), phase: 'maneuver' }, { t: 'skipManeuver' })
    expect(state.reinforcements).toBe(4)
  })
})
