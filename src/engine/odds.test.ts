import { describe, expect, it } from 'vitest'
import { winChance } from './index'

describe('winChance', () => {
  it.each([
    [2, 1, 0.838],
    [3, 2, 0.779],
    [3, 3, 0.454],
    [4, 4, 0.46],
  ])('%iv%i is %f', (a, d, p) => {
    expect(Math.abs(winChance(a, d) - p)).toBeLessThan(0.001)
  })

  it('counts ties as a loss', () => {
    expect(winChance(1, 1)).toBeCloseTo(15 / 36, 10)
  })
})
