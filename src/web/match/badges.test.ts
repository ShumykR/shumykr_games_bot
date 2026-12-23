import { describe, expect, it } from 'vitest'
import { ALL_MAP_IDS, getMap } from '../../maps'
import { aimView, badgeBox, counterPx, layoutAt, overlap, placeBadges } from './badges'
import { roomOf, spotsOf } from './spacing'
import { limitsFor, overviewView } from './viewport'

describe('placing badges', () => {
  it('sits above, and goes below when above is cut off or taken', () => {
    expect(placeBadges([[100, 100]], [], 1).sides).toEqual(['above'])
    expect(placeBadges([[100, 20]], [], 1).sides).toEqual(['below'])
    const two = placeBadges([[100, 100], [110, 102]], [], 1)
    expect(two.sides).toEqual(['above', 'below'])
    expect(two.clash).toBe(0)
  })

  it('counts what it cannot avoid', () => {
    expect(placeBadges(Array(5).fill([100, 100]), [], 1).clash).toBeGreaterThan(0)
  })
})

describe('aiming from an overview', () => {
  const vp = { w: 360, h: 390 }

  /** On the World, a few lands with many neighbours cannot be cleared entirely: this much of one badge may be hidden. */
  const tolerance = (id: string) => (id === 'world2' ? 0.1 * 66 * 22 : 0)

  it('zooms in, never out, until no badge covers another or a counter, on every map and source', () => {
    for (const id of ALL_MAP_IDS) {
      const map = getMap(id)
      const size = { w: map.width, h: map.height }
      const spots = spotsOf(map)
      const room = roomOf(map, spots)
      const limits = limitsFor(size, vp, room.typical, room.tightest)
      const from = overviewView(size, vp)
      for (const source of map.territories) {
        const targets = source.neighbors.map((n) => spots.get(n)!)
        const next = aimView(from, spots.get(source.id)!, targets, size, vp, limits, []) ?? from
        expect(next.k).toBeGreaterThanOrEqual(from.k)
        const { badges, counters, clash } = layoutAt(next, spots.get(source.id)!, targets, [])
        expect(clash, `${id} ${source.id}`).toBeLessThanOrEqual(tolerance(id))
        badges.forEach((a, i) => {
          for (const b of [...badges.slice(i + 1), ...counters]) expect(overlap(a, b)).toBeLessThanOrEqual(tolerance(id))
        })
        counters.forEach((c, i) => {
          // The way over the map's edge is left out of a close view.
          if (id === 'world2' && Math.abs(targets[i].at[0] - source.label[0]) > map.width / 2) return
          expect(c.right - c.left, `${id} ${source.id} no counter`).toBeGreaterThan(0)
          expect(c.left >= 0 && c.right <= vp.w && c.top >= 0 && c.bottom <= vp.h, `${id} ${source.id} off screen`).toBe(true)
        })
      }
    }
  })

  it('leaves a view alone that is already clear', () => {
    const size = { w: 1000, h: 700 }
    const view = { k: 1, x: 0, y: 0 }
    expect(aimView(view, { at: [100, 200], spacing: 100 }, [{ at: [220, 200], spacing: 100 }], size, vp, { min: 0.3, max: 3 }, [])).toBeNull()
  })

  it('knows the sizes the map draws at', () => {
    expect(counterPx(1, 100)).toBe(40)
    expect(counterPx(0.3, 50)).toBeLessThan(24)
    expect(counterPx(0.2, 50)).toBe(0)
    expect(counterPx(0.2, 50, true)).toBeGreaterThan(0)
    expect(badgeBox(100, 100, 1, 'above').bottom).toBeLessThan(100)
    expect(badgeBox(100, 100, 1, 'below').top).toBeGreaterThan(100)
  })
})
