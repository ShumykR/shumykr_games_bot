import { describe, expect, it } from 'vitest'
import { testMap } from '../../src/engine/testMap'
import { playGame, type GameRecord } from './game'
import { summarize } from './report'

const record = (patch: Partial<GameRecord>): GameRecord => ({
  first: 0,
  winner: 0,
  reason: 'rounds',
  turns: 20,
  gap: 3,
  capitals: ['a', 'b'],
  mid: { leader: 0, regions: {} },
  ...patch,
})

describe('playGame', () => {
  it('is reproducible from its seed', () => {
    expect(playGame(testMap, 5)).toEqual(playGame(testMap, 5))
  })

  it('reports capitals in first, second order', () => {
    const game = playGame(testMap, 2)
    expect(game.capitals[0]).not.toBe(game.capitals[1])
    expect(game.turns).toBeGreaterThan(0)
  })
})

describe('summarize', () => {
  const games = [
    record({ first: 0, winner: 0, mid: { leader: 0, regions: { west: 0 } } }),
    record({ first: 1, winner: 0, gap: 7, reason: 'elimination', turns: 8, mid: null }),
    record({ first: 1, winner: 'draw', gap: 0, mid: { leader: 0, regions: { west: 1 } } }),
    record({ first: 0, winner: 1, gap: 2, mid: { leader: null, regions: {} } }),
  ]
  const s = summarize(games)

  it('splits wins by turn order', () => {
    expect([s.firstWins, s.secondWins, s.draws]).toEqual([1, 2, 1])
  })

  it('counts the leader after round 5 only in games that had one', () => {
    expect(s.leader).toEqual({ games: 2, wins: 1 })
  })

  it('averages gap and turns, and counts eliminations', () => {
    expect([s.averageGap, s.averageTurns, s.eliminations]).toEqual([3, 17, 1])
  })

  it('tracks win rate by starting capital', () => {
    // a: first player's capital in every game
    expect(s.capitals.a).toEqual({ games: 4, wins: 1 })
    expect(s.capitals.b).toEqual({ games: 4, wins: 2 })
  })

  it('tracks win rate by region held after round 5', () => {
    expect(s.regions.west).toEqual({ games: 2, wins: 1 })
  })
})
