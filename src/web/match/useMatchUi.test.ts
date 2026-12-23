import { describe, expect, it } from 'vitest'
import { testMap } from '../../engine/testMap'
import { seededRng } from '../../engine/testRng'
import type { GameView } from '../../engine/types'
import { createGame } from '../../engine/setup'
import { viewFor } from '../../engine/view'
import { autoPlace, canFinish, destinationsOf, EMPTY_UI, placementStep, remaining, stepCount, syncUi, tapTerritory, targetsOf, type UiState } from './useMatchUi'

/** A view where you own r0c0 (3/4), r0c1 (2/3) and r1c0 (1/2); the rest is neutral with 1 unit. */
function board(patch: Partial<GameView> = {}): GameView {
  const view = viewFor(createGame(testMap, seededRng(1), 0), 0)
  for (const id of Object.keys(view.cells)) view.cells[id] = { owner: null, units: 1 }
  view.cells.r0c0 = { owner: 0, units: 3 }
  view.cells.r0c1 = { owner: 0, units: 2 }
  view.cells.r1c0 = { owner: 0, units: 1 }
  view.cells.r3c3 = { owner: 1, units: 3 }
  view.capitals = ['r0c0', 'r3c3']
  return { ...view, ...patch }
}

const tap = (ui: UiState, view: GameView, id: string | null) => tapTerritory(ui, testMap, view, id)
const fresh = (view: GameView) => syncUi(EMPTY_UI, testMap, view)

describe('attack selection', () => {
  it('selects an own territory that can attack and lists targets with chances', () => {
    const view = board()
    const { ui, action } = tap(fresh(view), view, 'r0c1')
    expect(action).toBeUndefined()
    expect(ui.source).toBe('r0c1')
    const targets = targetsOf(ui, testMap, view)
    expect(targets.map((t) => t.id).sort()).toEqual(['r0c2', 'r1c1'])
    expect(targets[0].chance).toBeGreaterThan(0.5)
  })

  it('retargets to another own territory that can attack', () => {
    const view = board()
    view.cells.r1c0 = { owner: 0, units: 2 }
    const first = tap(fresh(view), view, 'r0c1').ui
    expect(tap(first, view, 'r1c0').ui.source).toBe('r1c0')
  })

  it('ignores territories that cannot attack', () => {
    const view = board()
    expect(tap(fresh(view), view, 'r1c0').ui.source).toBeNull()
    // r0c0 is surrounded by own land, so it has nothing to attack.
    expect(tap(fresh(view), view, 'r0c0').ui.source).toBeNull()
    expect(tap(fresh(view), view, 'r3c3').ui.source).toBeNull()
  })

  it('attacks when a target is tapped', () => {
    const view = board()
    const selected = tap(fresh(view), view, 'r0c1').ui
    expect(tap(selected, view, 'r1c1').action).toEqual({ t: 'attack', from: 'r0c1', to: 'r1c1' })
  })

  it('deselects on the same territory, a non-target or the sea', () => {
    const view = board()
    const selected = tap(fresh(view), view, 'r0c1').ui
    for (const id of ['r0c1', 'r2c2', null]) expect(tap(selected, view, id).ui.source).toBeNull()
  })

  it('keeps the selection while it can still attack and drops it when it cannot', () => {
    const view = board()
    const selected = tap(fresh(view), view, 'r0c1').ui
    expect(syncUi(selected, testMap, board()).source).toBe('r0c1')
    const spent = board()
    spent.cells.r0c1 = { owner: 0, units: 1 }
    expect(syncUi(selected, testMap, spent).source).toBeNull()
  })

  it('clears the selection when the phase changes or the turn passes', () => {
    const view = board()
    const selected = tap(fresh(view), view, 'r0c1').ui
    expect(syncUi(selected, testMap, board({ phase: 'maneuver' })).source).toBeNull()
    expect(syncUi(selected, testMap, board({ current: 1 })).source).toBeNull()
  })

  it('does nothing on the opponent turn', () => {
    const view = board({ current: 1 })
    expect(tap(fresh(view), view, 'r0c0').ui.source).toBeNull()
  })
})

describe('maneuver selection', () => {
  const view = board({ phase: 'maneuver' })

  it('picks a source, then a neighbouring own destination with room', () => {
    const source = tap(fresh(view), view, 'r0c0').ui
    expect(destinationsOf(source, testMap, view).sort()).toEqual(['r0c1', 'r1c0'])
    const dest = tap(source, view, 'r0c1').ui
    expect(dest).toMatchObject({ source: 'r0c0', dest: 'r0c1', count: 1 })
  })

  it('starts at the largest legal count and steps within it', () => {
    const roomy = board({ phase: 'maneuver' })
    roomy.cells.r0c1 = { owner: 0, units: 1 }
    let ui = tap(tap(fresh(roomy), roomy, 'r0c0').ui, roomy, 'r0c1').ui
    expect(ui.count).toBe(2)
    ui = stepCount(ui, testMap, roomy, 5)
    expect(ui.count).toBe(2)
    ui = stepCount(ui, testMap, roomy, -5)
    expect(ui.count).toBe(1)
  })

  it('changes the source when a non-destination own territory is tapped', () => {
    const source = tap(fresh(view), view, 'r0c0').ui
    expect(tap(source, view, 'r0c0').ui.source).toBeNull()
    expect(tap(source, view, 'r2c2').ui.source).toBeNull()
  })
})

describe('reinforcement', () => {
  const view = board({ phase: 'reinforce', reinforcements: 3 })

  it('adds a unit per tap up to the cap and the total', () => {
    let ui = fresh(view)
    ui = tap(ui, view, 'r0c0').ui
    ui = tap(ui, view, 'r0c0').ui
    expect(ui.placements).toEqual({ r0c0: 1 })
    expect(remaining(ui, view)).toBe(2)
    ui = tap(ui, view, 'r1c0').ui
    ui = tap(ui, view, 'r0c1').ui
    ui = tap(ui, view, 'r0c1').ui
    expect(ui.placements).toEqual({ r0c0: 1, r1c0: 1, r0c1: 1 })
    expect(remaining(ui, view)).toBe(0)
  })

  it('never places on foreign or neutral territory', () => {
    expect(tap(fresh(view), view, 'r3c3').ui.placements).toEqual({})
    expect(tap(fresh(view), view, 'r2c2').ui.placements).toEqual({})
  })

  it('removes a placed unit and never goes below zero', () => {
    let ui = tap(fresh(view), view, 'r1c0').ui
    ui = placementStep(ui, testMap, view, 'r1c0', -1)
    expect(ui.placements).toEqual({})
    ui = placementStep(ui, testMap, view, 'r1c0', -1)
    expect(remaining(ui, view)).toBe(3)
  })

  it('finishes only when everything is placed or there is no room', () => {
    let ui = fresh(view)
    expect(canFinish(ui, testMap, view)).toBe(false)
    ui = autoPlace(ui, testMap, view)
    expect(remaining(ui, view)).toBe(0)
    expect(canFinish(ui, testMap, view)).toBe(true)
  })

  it('auto keeps what was placed by hand', () => {
    let ui = tap(fresh(view), view, 'r1c0').ui
    ui = autoPlace(ui, testMap, view)
    expect(ui.placements.r1c0).toBeGreaterThanOrEqual(1)
    expect(remaining(ui, view)).toBe(0)
  })

  it('can finish when no own territory has room', () => {
    const full = board({ phase: 'reinforce', reinforcements: 5 })
    full.cells.r0c0 = { owner: 0, units: 4 }
    full.cells.r0c1 = { owner: 0, units: 3 }
    full.cells.r1c0 = { owner: 0, units: 2 }
    expect(canFinish(fresh(full), testMap, full)).toBe(true)
  })

  it('drops placements when the turn changes', () => {
    const ui = tap(fresh(view), view, 'r1c0').ui
    expect(syncUi(ui, testMap, board({ phase: 'attack', round: 2 })).placements).toEqual({})
  })
})
