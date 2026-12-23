/** Which cards can be played now, and on what. */
import { attackTargets } from '../../engine'
import { other } from '../../engine/rules'
import type { CardType, GameView, MapDef, Phase } from '../../engine/types'

export type CardBlock = 'notYourTurn' | 'alreadyPlayed' | 'phaseAttack' | 'phaseBeforeReinforce' | 'phaseBeforeDraw' | 'noTarget'

export type TargetedCard = 'airborne' | 'fortify' | 'sabotage'

export const isTargeted = (card: CardType): card is TargetedCard => card === 'airborne' || card === 'fortify' || card === 'sabotage'

const PHASES: Record<CardType, { allowed: Phase[]; block: CardBlock }> = {
  assault: { allowed: ['attack'], block: 'phaseAttack' },
  retreat: { allowed: ['attack'], block: 'phaseAttack' },
  airborne: { allowed: ['attack'], block: 'phaseAttack' },
  sabotage: { allowed: ['attack', 'maneuver'], block: 'phaseBeforeReinforce' },
  fortify: { allowed: ['attack', 'maneuver', 'reinforce'], block: 'phaseBeforeDraw' },
  mobilize: { allowed: ['attack', 'maneuver', 'reinforce'], block: 'phaseBeforeDraw' },
}

/** The territories a targeted card starts from: for airborne these are the sources. */
export function pickableFor(map: MapDef, view: GameView, card: TargetedCard): string[] {
  const ids = Object.keys(view.cells)
  if (card === 'fortify') return ids.filter((id) => view.cells[id].owner === view.you)
  if (card === 'sabotage') return ids.filter((id) => view.cells[id].owner === other(view.you) && view.cells[id].units > 1)
  return ids.filter((id) => view.cells[id].owner === view.you && attackTargets(map, view, id, true).length > 0)
}

/** Null when the card can be played, otherwise why not. */
export function cardStatus(map: MapDef, view: GameView, card: CardType): CardBlock | null {
  if (view.current !== view.you || view.phase === 'over') return 'notYourTurn'
  if (!PHASES[card].allowed.includes(view.phase)) return PHASES[card].block
  if (view.cardPlayed) return 'alreadyPlayed'
  if (isTargeted(card) && !pickableFor(map, view, card).length) return 'noTarget'
  return null
}
