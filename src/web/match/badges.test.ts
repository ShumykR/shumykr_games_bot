import { describe, expect, it } from 'vitest'
import { getMap, MAP_IDS } from '../../maps'
import { aimView, badgeBox, counterPx, layoutAt, overlap, placeBadges } from './badges'
import { limitsFor, overviewView } from './viewport'

const spacingOf = (points: [number, number][]) =>
  Math.min(...points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))))

describe('placing badges', () => {
  it('sits above, and goes below when above is cut off or taken', () => {
    expect(placeBadges([[100, 100]], [], 1).below).toEqual([false])
    expect(placeBadges([[100, 20]], [], 1).below).toEqual([true])
    const two = placeBadges([[100, 100], [110, 102]], [], 1)
    expect(two.below).toEqual([false, true])
    expect(two.clash).toBe(0)
  })

  it('counts what it cannot avoid', () => {
    expect(placeBadges([[100, 100], [100, 100], [100, 100]], [], 1).clash).toBeGreaterThan(0)
  })
})

describe('aiming from an overview', () => {
  const vp = { w: 360, h: 390 }

  it('zooms in, never out, until no badge covers another or a counter, on every map and source', () => {
    for (const id of MAP_IDS) {
      const map = getMap(id)
      const size = { w: map.width, h: map.height }
      const spacing = spacingOf(map.territories.map((t) => t.label))
      const limits = limitsFor(size, vp, spacing)
      const from = overviewView(size, vp)
      for (const source of map.territories) {
        const targets = source.neighbors.map((n) => map.territories.find((t) => t.id === n)!.label)
        const next = aimView(from, source.label, targets, size, vp, spacing, limits, []) ?? from
        expect(next.k).toBeGreaterThanOrEqual(from.k)
        const { badges, counters, clash } = layoutAt(next, source.label, targets, spacing, [])
        expect(clash, `${id} ${source.id}`).toBe(0)
        badges.forEach((a, i) => {
          for (const b of [...badges.slice(i + 1), ...counters]) expect(overlap(a, b)).toBe(0)
        })
        for (const c of counters) {
          expect(c.left >= 0 && c.right <= vp.w && c.top >= 0 && c.bottom <= vp.h, `${id} ${source.id} off screen`).toBe(true)
        }
      }
    }
  })

  it('leaves a view alone that is already clear', () => {
    const size = { w: 1000, h: 700 }
    const view = { k: 1, x: 0, y: 0 }
    expect(aimView(view, [100, 200], [[220, 200]], size, vp, 100, { min: 0.3, max: 3 }, [])).toBeNull()
  })

  it('knows the sizes the map draws at', () => {
    expect(counterPx(1, 100)).toBe(40)
    expect(counterPx(0.2, 50)).toBeLessThan(24)
    expect(badgeBox(100, 100, 1, false).bottom).toBeLessThan(100)
    expect(badgeBox(100, 100, 1, true).top).toBeGreaterThan(100)
  })
})
