import { useCallback, useState } from 'react'
import { attackDice, attackTargets, autoPlacements, defenseDice, winChance } from '../../engine'
import type { Action, CardType, GameView, MapDef } from '../../engine/types'
import { cardStatus, isTargeted, pickableFor, type TargetedCard } from './cards'

/** What the player has picked on screen but not yet sent. */
export interface UiState {
  turn: string
  /** A targeted card waiting for its target. For airborne, `source` is where it starts. */
  card: TargetedCard | null
  source: string | null
  dest: string | null
  count: number
  placements: Record<string, number>
  /** The territory the reinforcement stepper acts on. */
  focus: string | null
}

export const EMPTY_UI: UiState = { turn: '', card: null, source: null, dest: null, count: 0, placements: {}, focus: null }

const myTurn = (view: GameView) => view.current === view.you && view.phase !== 'over'
const capOf = (map: MapDef, id: string) => map.territories.find((t) => t.id === id)?.cap ?? 0
const neighboursOf = (map: MapDef, id: string) => map.territories.find((t) => t.id === id)?.neighbors ?? []
const mine = (view: GameView, id: string) => view.cells[id]?.owner === view.you

export const canAttackFrom = (map: MapDef, view: GameView, id: string) => mine(view, id) && attackTargets(map, view, id).length > 0

export function destinationsFrom(map: MapDef, view: GameView, from: string): string[] {
  if (!mine(view, from) || view.cells[from].units < 2) return []
  return neighboursOf(map, from).filter((id) => mine(view, id) && view.cells[id].units < capOf(map, id))
}

export function maxMove(map: MapDef, view: GameView, from: string, to: string): number {
  return Math.min(view.cells[from].units - 1, capOf(map, to) - view.cells[to].units)
}

/** Drops whatever no longer fits the view: everything on a new turn or phase, a spent source after an attack. */
export function syncUi(ui: UiState, map: MapDef, view: GameView): UiState {
  const turn = `${view.round}:${view.current}:${view.phase}`
  if (turn !== ui.turn) return { ...EMPTY_UI, turn }
  if (ui.card) {
    // The card goes back to the hand once it can no longer be played.
    if (!view.hand.includes(ui.card) || cardStatus(map, view, ui.card)) return { ...ui, card: null, source: null }
    if (ui.source && !pickableFor(map, view, ui.card).includes(ui.source)) return { ...ui, source: null }
    return ui
  }
  if (ui.source && view.phase === 'attack' && !canAttackFrom(map, view, ui.source)) return { ...ui, source: null }
  return ui
}

export function targetsOf(ui: UiState, map: MapDef, view: GameView): { id: string; chance: number }[] {
  const from = ui.source
  if (!from || view.phase !== 'attack' || !myTurn(view) || (ui.card && ui.card !== 'airborne')) return []
  return attackTargets(map, view, from, ui.card === 'airborne').map((id) => ({ id, chance: winChance(attackDice(view, from), defenseDice(view, id)) }))
}

export function destinationsOf(ui: UiState, map: MapDef, view: GameView): string[] {
  return ui.source && view.phase === 'maneuver' && myTurn(view) ? destinationsFrom(map, view, ui.source) : []
}

const placed = (ui: UiState) => Object.values(ui.placements).reduce((a, b) => a + b, 0)

export const remaining = (ui: UiState, view: GameView) => view.reinforcements - placed(ui)

const roomIn = (ui: UiState, map: MapDef, view: GameView, id: string) => capOf(map, id) - view.cells[id].units - (ui.placements[id] ?? 0)

/** True once nothing is left to place, or nothing can take it. */
export function canFinish(ui: UiState, map: MapDef, view: GameView): boolean {
  return remaining(ui, view) <= 0 || !Object.keys(view.cells).some((id) => mine(view, id) && roomIn(ui, map, view, id) > 0)
}

export function placementStep(ui: UiState, map: MapDef, view: GameView, id: string, delta: 1 | -1): UiState {
  if (view.phase !== 'reinforce' || !myTurn(view) || !mine(view, id)) return ui
  const current = ui.placements[id] ?? 0
  const allowed = delta > 0 ? remaining(ui, view) > 0 && roomIn(ui, map, view, id) > 0 : current > 0
  if (!allowed) return { ...ui, focus: id }
  const placements = { ...ui.placements, [id]: current + delta }
  if (!placements[id]) delete placements[id]
  return { ...ui, placements, focus: id }
}

/** Spreads what is left on top of what was placed by hand. */
export function autoPlace(ui: UiState, map: MapDef, view: GameView): UiState {
  const cells = { ...view.cells }
  for (const [id, n] of Object.entries(ui.placements)) cells[id] = { ...cells[id], units: cells[id].units + n }
  const rest = autoPlacements(map, { ...view, cells, reinforcements: remaining(ui, view) }, view.you)
  const placements = { ...ui.placements }
  for (const [id, n] of Object.entries(rest)) placements[id] = (placements[id] ?? 0) + n
  return { ...ui, placements, focus: ui.focus ?? Object.keys(placements)[0] ?? null }
}

export function stepCount(ui: UiState, map: MapDef, view: GameView, delta: number): UiState {
  if (!ui.source || !ui.dest) return ui
  const count = Math.max(1, Math.min(maxMove(map, view, ui.source, ui.dest), ui.count + delta))
  return { ...ui, count }
}

/** Puts a targeted card into targeting mode; anything else leaves the screen as it was. */
export function startCard(ui: UiState, map: MapDef, view: GameView, card: CardType): UiState {
  if (!isTargeted(card) || cardStatus(map, view, card)) return ui
  return { ...ui, card, source: null, dest: null, count: 0 }
}

/** While a card is being aimed, only its targets react. */
function tapWithCard(ui: UiState, map: MapDef, view: GameView, card: TargetedCard, id: string | null): { ui: UiState; action?: Action } {
  if (!id) return { ui }
  const done = { ...ui, card: null, source: null }
  if (card === 'airborne') {
    if (ui.source && targetsOf(ui, map, view).some((t) => t.id === id)) {
      return { ui: done, action: { t: 'card', card, from: ui.source, target: id } }
    }
    return pickableFor(map, view, card).includes(id) ? { ui: { ...ui, source: id === ui.source ? null : id } } : { ui }
  }
  return pickableFor(map, view, card).includes(id) ? { ui: done, action: { t: 'card', card, target: id } } : { ui }
}

/** A tap on a territory, or on the sea when id is null. */
export function tapTerritory(ui: UiState, map: MapDef, view: GameView, id: string | null): { ui: UiState; action?: Action } {
  if (!myTurn(view)) return { ui }
  if (ui.card) return tapWithCard(ui, map, view, ui.card, id)
  const clear: UiState = { ...ui, source: null, dest: null, count: 0, focus: null }

  if (view.phase === 'attack') {
    if (id && ui.source && targetsOf(ui, map, view).some((t) => t.id === id)) return { ui, action: { t: 'attack', from: ui.source, to: id } }
    if (id && id !== ui.source && canAttackFrom(map, view, id)) return { ui: { ...clear, source: id } }
    return { ui: clear }
  }

  if (view.phase === 'maneuver') {
    if (id && ui.source && destinationsOf(ui, map, view).includes(id)) {
      return { ui: { ...ui, dest: id, count: maxMove(map, view, ui.source, id) } }
    }
    if (id && id !== ui.source && destinationsFrom(map, view, id).length > 0) return { ui: { ...clear, source: id } }
    return { ui: clear }
  }

  if (view.phase === 'reinforce' && id) return { ui: placementStep(ui, map, view, id, 1) }
  return { ui }
}

export function useMatchUi(map: MapDef, view: GameView) {
  const [stored, setStored] = useState<UiState>(EMPTY_UI)
  const ui = syncUi(stored, map, view)
  // Keep the stored copy in step, so a dropped selection cannot come back later.
  if (ui !== stored) setStored(ui)

  const tap = useCallback(
    (id: string | null): Action | undefined => {
      const result = tapTerritory(ui, map, view, id)
      setStored(result.ui)
      return result.action
    },
    [ui, map, view],
  )

  return {
    ui,
    tap,
    step: (delta: number) => setStored(stepCount(ui, map, view, delta)),
    place: (id: string, delta: 1 | -1) => setStored(placementStep(ui, map, view, id, delta)),
    auto: () => setStored(autoPlace(ui, map, view)),
    aim: (card: CardType) => setStored(startCard(ui, map, view, card)),
    cancelCard: () => setStored({ ...ui, card: null, source: null }),
    clear: () => setStored({ ...ui, source: null, dest: null, count: 0, focus: null }),
  }
}
