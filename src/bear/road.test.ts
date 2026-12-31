import { describe, expect, it } from 'vitest'
import { BRIDGE, isAnimal, LENGTH, roadOf } from './road'

const roads = Array.from({ length: 200 }, (_, i) => roadOf(i * 7919))

describe('the road', () => {
  it('begins in the village, ends at the fair and has every place once', () => {
    for (const { sections } of roads) {
      expect([sections[0].place, sections[5].place]).toEqual(['village', 'fair'])
      expect(new Set(sections.map((s) => s.place)).size).toBe(6)
      expect(sections.every((s, i) => s.from === (i ? sections[i - 1].to : 0))).toBe(true)
      expect(sections[5].to).toBe(LENGTH)
    }
  })

  it('is the same for the same seed and differs for others', () => {
    const plain = (seed: number) => JSON.stringify(roadOf(seed))
    const before = plain(12345)
    for (let i = 0; i < 60; i++) roadOf(900_000 + i) // pushes it out of the memory
    expect(plain(12345)).toBe(before)
    expect(new Set(roads.map((r) => r.sections.map((s) => s.place).join())).size).toBe(24)
  })

  it('can always be passed', () => {
    for (const { things, surfaceAt, river } of roads) {
      expect(things[0].d).toBeGreaterThan(40)
      expect(things.at(-1)!.d).toBeLessThan(LENGTH - 20)
      things.forEach((t, i) => {
        if (i) expect(t.d - things[i - 1].d, 'time for the next one').toBeGreaterThan(5)
        expect(Math.abs(t.d - river), 'nothing on the bridge').toBeGreaterThan(BRIDGE + 8)
        if (!isAnimal(t.kind)) expect(Math.abs(t.off)).toBeLessThan(surfaceAt(t.d).half)
      })
    }
  })

  it('is straight and level over the bridge and at the fair, and nowhere breaks', () => {
    for (const { middle, height, river } of roads) {
      for (let d = river - BRIDGE; d <= river + BRIDGE; d += 5) expect([Math.abs(middle(d)), Math.abs(height(d))]).toEqual([0, 0])
      expect(Math.abs(middle(LENGTH))).toBe(0)
      for (let d = 0; d < LENGTH + 40; d++) {
        expect(Math.abs(middle(d + 1) - middle(d))).toBeLessThan(0.75)
        expect(Math.abs(height(d + 1) - height(d))).toBeLessThan(0.25)
      }
    }
  })

  it('has a surface that is really there: pits go down, bumps and stones up', () => {
    for (const { pits, stones, relief, wetAt, river } of roads.slice(0, 40)) {
      expect(new Set(pits.map((p) => p.kind))).toEqual(new Set(['hole', 'puddle', 'hump']))
      for (const p of pits) {
        const depth = relief(p.off, p.d, false) - relief(p.off + (p.kind === 'hump' ? 0 : p.wide + 0.1), p.d + (p.kind === 'hump' ? p.long + 0.1 : 0), false)
        p.kind === 'hump' ? expect(depth).toBeGreaterThan(0.04) : expect(relief(p.off, p.d, false), `${p.kind} at ${p.d}`).toBeLessThan(-0.03)
        expect(wetAt(p.off, p.d)).toBe(p.kind === 'puddle')
        expect(Math.abs(p.d - river)).toBeGreaterThan(BRIDGE + 3)
      }
      expect(stones.length).toBeGreaterThan(150)
      for (const s of stones) expect(relief(s.off, s.d)).toBeGreaterThan(relief(s.off, s.d, false))
    }
  })

  it('leaves a way past every pit and bale', () => {
    for (const { pits, things, surfaceAt } of roads)
      for (const p of pits) {
        if (p.kind === 'hump') continue
        const { half } = surfaceAt(p.d)
        const blocks = [[p.off - p.wide, p.off + p.wide], ...things.filter((t) => t.kind === 'bale' && Math.abs(t.d - p.d) < 3).map((t) => [t.off - 0.8, t.off + 0.8])]
        let free = 0
        for (let off = -half + 0.2, run = 0; off < half - 0.2; off += 0.05) free = Math.max(free, (run = blocks.some(([a, b]) => off > a && off < b) ? 0 : run + 0.05))
        expect(free).toBeGreaterThan(0.8)
      }
  })
})
