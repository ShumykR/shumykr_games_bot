import { describe, expect, it } from 'vitest'
import { applyAction, attackTargets, autoPlacements, createGame, eventsFor, finishTurn, viewFor } from './index'
import { testMap } from './testMap'
import { seededRng } from './testRng'
import type { Action, GameState, Rng } from './types'

const pick = <T>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)]

function randomAction(s: GameState, rng: Rng): Action {
  const me = s.current
  if (s.phase === 'draw') return { t: 'pickCard', index: Math.floor(rng() * 2) }
  const ids = Object.keys(s.cells)
  const mine = ids.filter((id) => s.cells[id].owner === me)
  const hand = s.hands[me]
  if (!s.cardPlayed && hand.length && rng() < 0.5) {
    const card = pick(rng, hand)
    if (card === 'mobilize') return { t: 'card', card }
    if (card === 'fortify') return { t: 'card', card, target: pick(rng, mine) }
    const enemy = ids.filter((id) => s.cells[id].owner === (me === 0 ? 1 : 0) && s.cells[id].units > 1)
    if (card === 'sabotage' && s.phase !== 'reinforce' && enemy.length) return { t: 'card', card, target: pick(rng, enemy) }
    if ((card === 'assault' || card === 'retreat') && s.phase === 'attack') return { t: 'card', card }
    const drops = mine.flatMap((from) => attackTargets(testMap, s, from, true).map((target) => ({ from, target })))
    if (card === 'airborne' && s.phase === 'attack' && drops.length) return { t: 'card', card, ...pick(rng, drops) }
  }
  if (s.phase === 'attack') {
    const attacks = mine.flatMap((from) => attackTargets(testMap, s, from).map((to) => ({ from, to })))
    return attacks.length && rng() < 0.85 ? { t: 'attack', ...pick(rng, attacks) } : { t: 'endAttack' }
  }
  if (s.phase === 'maneuver') {
    const cap = (id: string) => testMap.territories.find((t) => t.id === id)!.cap
    const moves = mine.flatMap((from) =>
      testMap.territories
        .find((t) => t.id === from)!
        .neighbors.filter((to) => s.cells[to].owner === me && s.cells[to].units < cap(to) && s.cells[from].units > 1)
        .map((to) => ({ from, to })),
    )
    return moves.length && rng() < 0.6 ? { t: 'maneuver', ...pick(rng, moves), count: 1 } : { t: 'skipManeuver' }
  }
  return { t: 'reinforce', placements: autoPlacements(testMap, s, me) }
}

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
          rng() < 0.03 ? finishTurn(testMap, s, rng) : applyAction(testMap, s, s.current, randomAction(s, rng), rng)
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
