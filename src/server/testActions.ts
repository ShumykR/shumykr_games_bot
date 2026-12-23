// Test helper: a random legal-looking action for the player on turn, on any map.
import { attackTargets, autoPlacements, type Action, type GameState, type MapDef, type Rng } from '../engine'

const pick = <T>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)]

export function randomAction(map: MapDef, s: GameState, rng: Rng): Action {
  const me = s.current
  if (s.phase === 'draw') return { t: 'pickCard', index: Math.floor(rng() * s.drawChoice!.length) }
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
  }
  if (s.phase === 'attack') {
    const attacks = mine.flatMap((from) => attackTargets(map, s, from).map((to) => ({ from, to })))
    return attacks.length && rng() < 0.85 ? { t: 'attack', ...pick(rng, attacks) } : { t: 'endAttack' }
  }
  if (s.phase === 'maneuver') return { t: 'skipManeuver' }
  return { t: 'reinforce', placements: autoPlacements(map, s, me) }
}
