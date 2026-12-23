import { attackTargets, autoPlacements } from './index'
import type { Action, GameState, MapDef, Rng } from './types'

const pick = <T>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)]

/** A random legal action for the current player: drives whole games in tests. */
export function randomAction(map: MapDef, s: GameState, rng: Rng): Action {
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
    const drops = mine.flatMap((from) => attackTargets(map, s, from, true).map((target) => ({ from, target })))
    if (card === 'airborne' && s.phase === 'attack' && drops.length) return { t: 'card', card, ...pick(rng, drops) }
  }
  if (s.phase === 'attack') {
    const attacks = mine.flatMap((from) => attackTargets(map, s, from).map((to) => ({ from, to })))
    return attacks.length && rng() < 0.85 ? { t: 'attack', ...pick(rng, attacks) } : { t: 'endAttack' }
  }
  if (s.phase === 'maneuver') {
    const cap = (id: string) => map.territories.find((t) => t.id === id)!.cap
    const moves = mine.flatMap((from) =>
      map.territories
        .find((t) => t.id === from)!
        .neighbors.filter((to) => s.cells[to].owner === me && s.cells[to].units < cap(to) && s.cells[from].units > 1)
        .map((to) => ({ from, to })),
    )
    return moves.length && rng() < 0.6 ? { t: 'maneuver', ...pick(rng, moves), count: 1 } : { t: 'skipManeuver' }
  }
  return { t: 'reinforce', placements: autoPlacements(map, s, me) }
}
