import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { beliefs, decide, type Level } from './bot'
import { createGame, mayAct, mayMove, resolveTurn, valvesLeft, viewFor } from './rules'
import { col, row, SEA } from './sea'
import { fits, segment, traceAt } from './trace'
import type { Heard, SubState } from './types'

function match(seed: number, levels: [Level, Level], each: (state: SubState) => void = () => {}): SubState {
  const rng = seededRng(seed)
  const place = () => SEA[Math.floor(rng() * SEA.length)]
  let state = createGame([place(), place()])
  while (!state.over && state.turn < 300) {
    each(state)
    state = resolveTurn(state, [decide(viewFor(state, 0), levels[0], rng), decide(viewFor(state, 1), levels[1], rng)]).state
  }
  return state
}

describe('the computer', () => {
  it('always counts the true place among the possible ones, and so does the tracing paper', () => {
    for (let seed = 0; seed < 25; seed++) {
      match(seed, ['wolf', 'cadet'], (state) => {
        for (const boat of state.boats) {
          expect(beliefs(boat.heard).some((b) => b.cell === boat.cell)).toBe(true)
          expect(fits(boat.heard, [col(boat.cell), row(boat.cell)])).toBe(true)
        }
      })
    }
  })

  it('gives only orders that are allowed', () => {
    const rng = seededRng(5)
    for (let seed = 100; seed < 115; seed++) {
      match(seed, ['wolf', 'wolf'], (state) => {
        const view = viewFor(state, 0)
        const order = decide(view, 'wolf', rng)
        expect(mayMove(view.me, order.move!)).toBe(true)
        if (order.act) expect(mayAct(view.me, order.act)).toBe(true)
        if (view.me.owed !== null && valvesLeft(view.me).length) expect(valvesLeft(view.me)).toContain(order.valve)
      })
    }
  })

  it('finishes its games, and the wolf wins more of them', () => {
    let won = 0
    for (let seed = 0; seed < 60; seed++) {
      const { over } = match(1000 + seed, ['wolf', 'cadet'])
      expect(over).not.toBeNull()
      if (over!.winner === 0) won++
    }
    expect(won).toBeGreaterThan(32)
  })
})

describe('the tracing paper', () => {
  const east: Heard = { t: 'course', heading: 1 }

  it('draws the overheard courses back from the present place', () => {
    expect(traceAt([east, { t: 'course', heading: 2 }], [5, 8])).toEqual([[4, 7], [5, 7], [5, 8]])
  })

  it('starts anew after a silent run or a surfacing', () => {
    expect(segment([east, { t: 'silent' }, east])).toEqual([{ t: 'silent' }, east])
    expect(traceAt([east, east, { t: 'surface', district: 8 }], [9, 8])).toEqual([[9, 8]])
  })

  it('refuses land, the edge, a crossing and what the instruments deny', () => {
    expect(fits([east], [1, 0])).toBe(false)
    expect(fits([east], [0, 7])).toBe(false)
    expect(fits([east], [1, 7])).toBe(true)
    expect(fits([east, { t: 'course', heading: 3 }], [4, 7])).toBe(false)
    expect(fits([east, { t: 'sonar', axis: 'col', at: 5 }], [4, 7])).toBe(false)
    expect(fits([east, { t: 'sonar', axis: 'row', at: 7 }], [4, 7])).toBe(true)
    expect(fits([{ t: 'surface', district: 8 }, east], [9, 8])).toBe(true)
    expect(fits([{ t: 'surface', district: 8 }, east], [8, 8])).toBe(false)
  })

  it('knows that a blast is about the place before the move', () => {
    const missed: Heard = { t: 'blast', cell: 7 * 12 + 4, damage: 0, fired: false }
    expect(fits([missed, east], [5, 7])).toBe(false)
    expect(fits([missed, east], [7, 7])).toBe(true)
    // Whoever fired was within four steps, and did not fire at itself.
    expect(fits([{ ...missed, fired: true }], [9, 7])).toBe(false)
    expect(fits([{ ...missed, fired: true }], [8, 7])).toBe(true)
  })
})
