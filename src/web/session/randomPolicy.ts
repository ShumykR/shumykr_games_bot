import { attackDice, attackTargets, autoPlacements, defenseDice, winChance } from '../../engine'
import type { Action, GameView, MapDef, Rng } from '../../engine/types'

const pick = <T>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)]

/** Placeholder opponent until the bot exists: random legal moves, skipping hopeless attacks. */
export function randomPolicy(map: MapDef, view: GameView, rng: Rng): Action {
  switch (view.phase) {
    case 'attack': {
      const attacks = Object.keys(view.cells)
        .filter((from) => view.cells[from].owner === view.you)
        .flatMap((from) =>
          attackTargets(map, view, from)
            .filter((to) => winChance(attackDice(view, from), defenseDice(view, to)) >= 0.4)
            .map((to): Action => ({ t: 'attack', from, to })),
        )
      return attacks.length && rng() > 0.15 ? pick(attacks, rng) : { t: 'endAttack' }
    }
    case 'maneuver':
      return { t: 'skipManeuver' }
    case 'reinforce':
      return { t: 'reinforce', placements: autoPlacements(map, view, view.you) }
    case 'draw':
      return { t: 'pickCard', index: Math.floor(rng() * (view.drawChoice?.length ?? 1)) }
    default:
      return { t: 'resign' }
  }
}
