import { describe, expect, it } from 'vitest'
import { pointsOf } from './points'
import { LENGTH } from './road'

describe('points of a ride', () => {
  const home = { d: LENGTH + 0.1, t: 160.2, done: true }
  it('takes the way and the time as many times as there are things left', () => {
    expect(pointsOf({ ...home, cargo: 3 })).toEqual({ way: 750, time: 400, times: 3, total: 3450 })
    expect(pointsOf({ ...home, cargo: 1 }).total).toBe(1150)
    expect(pointsOf({ ...home, cargo: 0 }).total).toBe(0)
  })
  it('gives nothing for time to the slow and to those who did not arrive', () => {
    expect(pointsOf({ ...home, t: 300, cargo: 2 })).toMatchObject({ time: 0, total: 1500 })
    expect(pointsOf({ d: 312.9, t: 50, cargo: 0, done: true })).toEqual({ way: 312, time: 0, times: 0, total: 0 })
  })
})
