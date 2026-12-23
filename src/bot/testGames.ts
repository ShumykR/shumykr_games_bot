// Whole games of the bot, for tests. The World takes minutes, so it is spread over files that run side by side.
import { expect, it } from 'vitest'
import { applyAction, createGame, viewFor, type GameState, type MapDef, type PlayerId } from '../engine'
import { randomAction } from '../engine/testPlay'
import { seededRng } from '../engine/testRng'
import { chooseAction } from './index'

const GAMES = 200

/** Plays one game; applyAction throws on any illegal action, which fails the test. */
export function play(map: MapDef, seed: number, bots: PlayerId[], onDecision?: (ms: number) => void): GameState {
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

/** 200 games against itself in `parts` tests, or only some of those parts. */
export function testLegal(map: MapDef, parts = 1, only = Array.from({ length: parts }, (_, i) => i)) {
  const games = GAMES / parts
  it.each(only)(`plays only legal actions over ${games} games against itself (%i)`, (part) => {
    for (let game = 0; game < games; game++) expect(play(map, part * games + game + 1, [0, 1]).phase).toBe('over')
  }, 120_000)
}

/** 200 games against random moves, in `parts` tests. */
export function testStrength(map: MapDef, parts = 1) {
  const games = GAMES / parts
  it.each(Array.from({ length: parts }, (_, i) => i))(`beats the random policy in at least 90% of ${games} games (%i)`, (part) => {
    let wins = 0
    for (let game = 0; game < games; game++) {
      const seat = (game % 2) as PlayerId
      if (play(map, 1000 + part * games + game, [seat]).winner === seat) wins++
    }
    expect(wins / games).toBeGreaterThanOrEqual(0.9)
  }, 120_000)
}
