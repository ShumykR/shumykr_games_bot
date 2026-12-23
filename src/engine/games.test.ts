import { describe, expect, it } from 'vitest'
import { applyAction, createGame, eventsFor, finishTurn, viewFor } from './index'
import { testMap } from './testMap'
import { randomAction } from './testPlay'
import { seededRng } from './testRng'
import type { GameState } from './types'

/** Broken invariants; plain conditions because expect() on every cell of every step is too slow. */
function violations(s: GameState): string[] {
  const bad: string[] = []
  if (Object.keys(s.cells).length !== testMap.territories.length) bad.push('cell count')
  for (const t of testMap.territories) {
    const { units } = s.cells[t.id]
    if (!Number.isInteger(units) || units < 1 || units > t.cap) bad.push(`units ${t.id}=${units}`)
  }
  if (s.hands.some((h) => h.length > 3)) bad.push('hand limit')
  if (s.round > 10) bad.push('round')
  if (s.phase !== 'reinforce' && s.reinforcements !== 0) bad.push('reinforcements')
  if ((s.drawChoice === null) !== (s.phase !== 'draw')) bad.push('draw choice')
  return bad
}

describe('random games', () => {
  it('200 games finish with all invariants holding', () => {
    const reasons = new Set<string>()
    const cards = new Set<string>()
    for (let game = 0; game < 200; game++) {
      const rng = seededRng(game + 1)
      let s = createGame(testMap, rng)
      for (let step = 0; s.phase !== 'over'; step++) {
        expect(step).toBeLessThan(2000)
        const { state, events } =
          rng() < 0.03 ? finishTurn(testMap, s, rng) : applyAction(testMap, s, s.current, randomAction(testMap, s, rng), rng)
        s = state
        expect(violations(s)).toEqual([])
        for (const e of events) if (e.t === 'card') cards.add(e.card)
        for (const p of [0, 1] as const) {
          expect(viewFor(s, p).hand).toEqual(s.hands[p])
          expect(eventsFor(events, p).every((e) => e.t !== 'draw' || e.player === p || e.card === null)).toBe(true)
        }
      }
      expect(s.winner).not.toBeNull()
      reasons.add(s.endReason!)
    }
    expect([...reasons].sort()).toEqual(['elimination', 'rounds'])
    expect(cards.size).toBe(6)
  })
})
