import { describe, expect, it } from 'vitest'
import { ALL_MAP_IDS, getMap } from '../../maps'
import { counterPx } from './badges'
import { roomOf, spotsOf } from './spacing'
import { limitsFor } from './viewport'

const phone = { w: 360, h: 390 }

describe.each(ALL_MAP_IDS)('counters on %s', (id) => {
  const map = getMap(id)
  const spots = spotsOf(map)
  const room = roomOf(map, spots)
  const limits = limitsFor({ w: map.width, h: map.height }, phone, room.typical, room.tightest)
  const all = [...spots.values()]

  it('never overlap by more than their rims, at any zoom', () => {
    for (let k = limits.min; k <= limits.max; k *= 1.15) {
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1)) {
          const distance = k * Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])
          expect((counterPx(k, a.spacing) + counterPx(k, b.spacing)) / 2).toBeLessThanOrEqual(1.11 * distance)
        }
      })
    }
  })

  it('are full size, 44 px apart, for every land at the closest zoom', () => {
    for (const { spacing } of all) {
      expect(counterPx(limits.max, spacing)).toBe(40)
      expect(limits.max * spacing).toBeGreaterThanOrEqual(44)
    }
  })
})
