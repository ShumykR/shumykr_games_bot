import { describe, expect, it } from 'vitest'
import { createGame } from '../../engine/setup'
import { testMap } from '../../engine/testMap'
import { seededRng } from '../../engine/testRng'
import type { CardType, GameView } from '../../engine/types'
import { viewFor } from '../../engine/view'
import { cardStatus, pickableFor } from './cards'
import { EMPTY_UI, startCard, syncUi, tapTerritory, targetsOf, type UiState } from './useMatchUi'

function board(hand: CardType[], patch: Partial<GameView> = {}): GameView {
  const view = viewFor(createGame(testMap, seededRng(1), 0), 0)
  for (const id of Object.keys(view.cells)) view.cells[id] = { owner: null, units: 1 }
  view.cells.r0c0 = { owner: 0, units: 3 }
  view.cells.r0c1 = { owner: 0, units: 1 }
  view.cells.r3c3 = { owner: 1, units: 3 }
  view.cells.r3c2 = { owner: 1, units: 1 }
  view.capitals = ['r0c0', 'r3c3']
  return { ...view, hand, ...patch }
}

const start = (view: GameView, card: CardType) => startCard(syncUi(EMPTY_UI, testMap, view), testMap, view, card)
const tap = (ui: UiState, view: GameView, id: string | null) => tapTerritory(ui, testMap, view, id)

describe('card status', () => {
  const status = (card: CardType, patch: Partial<GameView> = {}) => cardStatus(testMap, board([card], patch), card)

  it('is playable in its phases only', () => {
    expect(status('assault')).toBeNull()
    expect(status('assault', { phase: 'maneuver' })).toBe('phaseAttack')
    expect(status('retreat', { phase: 'reinforce' })).toBe('phaseAttack')
    expect(status('airborne', { phase: 'maneuver' })).toBe('phaseAttack')
    expect(status('sabotage', { phase: 'maneuver' })).toBeNull()
    expect(status('sabotage', { phase: 'reinforce' })).toBe('phaseBeforeReinforce')
    expect(status('fortify', { phase: 'reinforce' })).toBeNull()
    expect(status('mobilize', { phase: 'draw' })).toBe('phaseBeforeDraw')
  })

  it('refuses out of turn, after another card and without a target', () => {
    expect(status('assault', { current: 1 })).toBe('notYourTurn')
    expect(status('assault', { cardPlayed: true })).toBe('alreadyPlayed')
    const weak = board(['sabotage'])
    weak.cells.r3c3 = { owner: 1, units: 1 }
    expect(cardStatus(testMap, weak, 'sabotage')).toBe('noTarget')
    const tired = board(['airborne'])
    tired.cells.r0c0 = { owner: 0, units: 1 }
    expect(cardStatus(testMap, tired, 'airborne')).toBe('noTarget')
  })
})

describe('targeting', () => {
  it('fortify picks one of your own territories', () => {
    const view = board(['fortify'])
    const ui = start(view, 'fortify')
    expect(pickableFor(testMap, view, 'fortify').sort()).toEqual(['r0c0', 'r0c1'])
    expect(tap(ui, view, 'r3c3')).toEqual({ ui })
    expect(tap(ui, view, null)).toEqual({ ui })
    const done = tap(ui, view, 'r0c1')
    expect(done.action).toEqual({ t: 'card', card: 'fortify', target: 'r0c1' })
    expect(done.ui.card).toBeNull()
  })

  it('sabotage picks an opponent territory with two or more units', () => {
    const view = board(['sabotage'])
    const ui = start(view, 'sabotage')
    expect(pickableFor(testMap, view, 'sabotage')).toEqual(['r3c3'])
    expect(tap(ui, view, 'r3c2').action).toBeUndefined()
    expect(tap(ui, view, 'r3c3').action).toEqual({ t: 'card', card: 'sabotage', target: 'r3c3' })
  })

  it('airborne picks a source, then a target exactly two steps away', () => {
    const view = board(['airborne'])
    let ui = start(view, 'airborne')
    expect(targetsOf(ui, testMap, view)).toEqual([])
    expect(tap(ui, view, 'r0c1').ui.source).toBeNull()
    ui = tap(ui, view, 'r0c0').ui
    expect(ui.source).toBe('r0c0')
    expect(targetsOf(ui, testMap, view).map((x) => x.id).sort()).toEqual(['r0c2', 'r1c1', 'r2c0'])
    expect(targetsOf(ui, testMap, view)[0].chance).toBeGreaterThan(0.5)
    // A neighbour is not a target of an airborne attack.
    expect(tap(ui, view, 'r1c0').action).toBeUndefined()
    expect(tap(ui, view, 'r1c1').action).toEqual({ t: 'card', card: 'airborne', from: 'r0c0', target: 'r1c1' })
  })

  it('untargeted and unusable cards do not enter targeting', () => {
    expect(start(board(['assault']), 'assault').card).toBeNull()
    expect(start(board(['fortify'], { cardPlayed: true }), 'fortify').card).toBeNull()
  })

  it('returns the card when it can no longer be played', () => {
    const view = board(['sabotage'])
    const ui = start(view, 'sabotage')
    expect(syncUi(ui, testMap, view).card).toBe('sabotage')
    expect(syncUi(ui, testMap, board(['sabotage'], { phase: 'maneuver' })).card).toBeNull()
    expect(syncUi(ui, testMap, board([])).card).toBeNull()
  })
})
