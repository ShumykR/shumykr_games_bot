import { describe, expect, it } from 'vitest'
import { seededRng } from '../../engine/testRng'
import { hint, lacks } from './hint'
import { LocalRail } from './session'
import { T } from './text'

describe('what the player is told', () => {
  it('leads from the first log to the first rail', () => {
    const g = new LocalRail(seededRng(3))
    const { ride: r } = g
    const me = r.units[0]
    expect([hint(r, 0), lacks(r)]).toEqual([T.hint.wood, 'both'])
    Object.assign(me, { hand: 'wood', n: 3 })
    expect(hint(r, 0)).toBe(T.hint.carry)
    Object.assign(me, { hand: null, n: 0 })
    r.stock.wood = 3
    expect([hint(r, 0), lacks(r)]).toEqual([T.hint.iron, 'iron'])
    r.stock.iron = 3
    expect([hint(r, 0), lacks(r)]).toEqual([T.hint.making, null])
    r.stock.rail = 2
    expect(hint(r, 0)).toBe(T.hint.take)
    Object.assign(me, { hand: 'rail', n: 2 })
    expect(hint(r, 0)).toBe(T.hint.lay)
  })

  it('does not ride on while the page is hidden', () => {
    const g = new LocalRail(seededRng(1))
    g.advance(1000)
    expect(g.now).toBeLessThan(1)
    expect(g.ride.t).toBeLessThan(0.5)
  })
})
