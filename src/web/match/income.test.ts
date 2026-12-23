import { describe, expect, it } from 'vitest'
import { CONFIG, incomeFor } from '../../engine'
import { createGame } from '../../engine/setup'
import { testMap } from '../../engine/testMap'
import { seededRng } from '../../engine/testRng'
import { viewFor } from '../../engine/view'
import { incomeBreakdown } from './income'

describe('income breakdown', () => {
  it('adds up to what the engine pays, whatever the board', () => {
    const rng = seededRng(3)
    for (let i = 0; i < 200; i++) {
      const view = viewFor(createGame(testMap, rng, 0), 0)
      const skew = rng()
      for (const id of Object.keys(view.cells)) view.cells[id] = { owner: rng() < skew ? 0 : 1, units: 1 }
      for (const seat of [0, 1] as const) {
        const lines = incomeBreakdown(testMap, view, seat)
        expect(lines.total).toBe(incomeFor(testMap, view, seat))
        expect(lines.items.reduce((sum, x) => sum + x.value, 0)).toBe(lines.total)
      }
    }
  })

  it('lists regions, the help for being behind, the lost capital and mobilise', () => {
    const view = viewFor(createGame(testMap, seededRng(1), 0), 0)
    for (const id of Object.keys(view.cells)) view.cells[id] = { owner: 1, units: 1 }
    for (const t of testMap.territories.filter((x) => x.region === testMap.regions[0].id)) view.cells[t.id] = { owner: 0, units: 1 }
    view.capitals = ['r3c3', 'r0c0']
    view.mobilize = true
    const mine = incomeBreakdown(testMap, view, 0)
    expect(mine.items.map((x) => x.kind)).toEqual(expect.arrayContaining(['territories', 'region', 'catchUp', 'capital', 'mobilize']))
    expect(mine.total).toBe(incomeFor(testMap, view, 0) + 2)
    // Mobilise belongs to whoever is moving.
    expect(incomeBreakdown(testMap, view, 1).items.some((x) => x.kind === 'mobilize')).toBe(false)
  })

  it('stops helping the player behind in the last rounds', () => {
    const view = viewFor(createGame(testMap, seededRng(1), 0), 0)
    for (const id of Object.keys(view.cells)) view.cells[id] = { owner: 1, units: 1 }
    view.cells[view.capitals[0]] = { owner: 0, units: 1 }
    const helped = () => incomeBreakdown(testMap, view, 0).items.some((x) => x.kind === 'catchUp')
    view.round = CONFIG.catchUpLastRound
    expect(helped()).toBe(true)
    view.round++
    expect(helped()).toBe(false)
  })
})
