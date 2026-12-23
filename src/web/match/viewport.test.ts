import { describe, expect, it } from 'vitest'
import { getMap } from '../../maps'
import { landPoints } from './land'
import { clampView, counterSize, limitsFor, openingView, overviewView, zoomAt } from './viewport'

const map = { w: 1000, h: 679 }
const phone = { w: 390, h: 560 }
const spacing = 76

describe('viewport', () => {
  it('shows the whole map in the overview', () => {
    const v = overviewView(map, phone)
    expect(v.x).toBeGreaterThanOrEqual(0)
    expect(v.x + map.w * v.k).toBeLessThanOrEqual(phone.w)
    expect(v.y + map.h * v.k).toBeLessThanOrEqual(phone.h)
  })

  it('opens zoomed in, with the focus on screen and counters not overlapping', () => {
    for (const vp of [phone, { w: 360, h: 360 }, { w: 1280, h: 560 }]) {
      const v = openingView(map, vp, [925, 248], spacing)
      const sx = 925 * v.k + v.x
      const sy = 248 * v.k + v.y
      expect(sx).toBeGreaterThan(20)
      expect(sx).toBeLessThan(vp.w - 20)
      expect(sy).toBeGreaterThan(20)
      expect(sy).toBeLessThan(vp.h - 20)
      expect(counterSize(v.k, spacing)).toBeLessThanOrEqual(spacing * v.k)
      expect(counterSize(v.k, spacing)).toBeGreaterThanOrEqual(36)
    }
  })

  it('clamps counters between 24 and 40 px', () => {
    expect(counterSize(0.1, spacing)).toBe(24)
    expect(counterSize(3, spacing)).toBe(40)
  })

  it('does not let the map be panned away', () => {
    const k = openingView(map, phone, [500, 340], spacing).k
    for (const [x, y] of [[9999, 9999], [-9999, -9999]]) {
      const v = clampView({ k, x, y }, map, phone, limitsFor(map, phone, spacing))
      expect(v.x).toBeLessThan(phone.w / 2)
      expect(v.x + map.w * v.k).toBeGreaterThan(phone.w / 2)
    }
  })

  it('keeps the point under the fingers while zooming, within limits', () => {
    const limits = limitsFor(map, phone, spacing)
    const start = openingView(map, phone, [500, 340], spacing)
    const next = zoomAt(start, 1.5, 195, 280, map, phone, limits)
    expect((195 - next.x) / next.k).toBeCloseTo((195 - start.x) / start.k)
    expect(zoomAt(start, 100, 195, 280, map, phone, limits).k).toBe(limits.max)
    expect(zoomAt(start, 0.001, 195, 280, map, phone, limits).k).toBe(limits.min)
  })

  it('opens on as much land as it can while the capital stays in sight', () => {
    const ukraine = getMap('ukraine')
    const size = { w: ukraine.width, h: ukraine.height }
    const land = landPoints(ukraine)
    const onScreen = (v: { k: number; x: number; y: number }, vp: { w: number; h: number }) =>
      land.filter(([x, y]) => x * v.k + v.x >= 0 && x * v.k + v.x <= vp.w && y * v.k + v.y >= 0 && y * v.k + v.y <= vp.h).length
    for (const vp of [phone, { w: 360, h: 360 }]) {
      for (const { label } of ukraine.territories) {
        const plain = openingView(size, vp, label, spacing)
        const filled = openingView(size, vp, label, spacing, land)
        expect(filled.k).toBe(plain.k)
        expect(onScreen(filled, vp)).toBeGreaterThanOrEqual(onScreen(plain, vp))
        const x = label[0] * filled.k + filled.x
        const y = label[1] * filled.k + filled.y
        expect(Math.min(x, vp.w - x)).toBeGreaterThanOrEqual(30)
        expect(Math.min(y, vp.h - y)).toBeGreaterThanOrEqual(30)
      }
    }
    const east = [...ukraine.territories].sort((a, b) => b.label[0] - a.label[0])[0].label
    expect(onScreen(openingView(size, phone, east, spacing, land), phone)).toBeGreaterThan(1.1 * onScreen(openingView(size, phone, east, spacing), phone))
  })
})
