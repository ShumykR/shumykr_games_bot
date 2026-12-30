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
})
