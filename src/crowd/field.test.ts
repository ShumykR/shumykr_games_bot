import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { apart, endOf, openSpot, placeAt, PLACES, spotAt, standable, wayTo, whereIs, type Leg, type Point } from './field'

const outside = (p: Point) => PLACES.every((q) => apart(p, [q.x, q.y]) >= q.r + 0.55)

describe('the fair', () => {
  it('leads everybody round the places, never through them', () => {
    const rng = seededRng(3)
    for (let i = 0; i < 300; i++) {
      const [from, to] = [openSpot(rng), openSpot(rng)]
      const leg: Leg = { way: wayTo(from, to), at: 5, speed: 4 }
      expect(whereIs(leg, 5).p).toEqual(from)
      expect(whereIs(leg, endOf(leg) + 1)).toMatchObject({ p: to, walks: false })
      for (let t = 5; t < endOf(leg); t += 0.1) expect(outside(whereIs(leg, t).p), `way ${i} at ${t}`).toBe(true)
      expect(endOf(leg) - 5, 'and not by a long way round').toBeLessThan((apart(from, to) * 1.6 + 8) / 4)
    }
  })

  it('finds a spot at every place, apart from the others', () => {
    const rng = seededRng(4)
    for (const place of PLACES) {
      const others: Point[] = []
      for (let i = 0; i < 6; i++) others.push(spotAt(place, others, rng))
      for (const p of others) {
        expect(placeAt(p)?.id).toBe(place.id)
        expect(outside(p)).toBe(true)
      }
    }
  })

  it('keeps everybody on the field, wherever a finger lands', () => {
    for (const p of [[999, -999], [0, -5], [-24, -31], [-80, 0]] as Point[]) {
      const [x, y] = standable(p)
      expect(outside([x, y])).toBe(true)
      expect(Math.abs(x)).toBeLessThanOrEqual(37)
      expect(Math.abs(y)).toBeLessThanOrEqual(46)
    }
  })
})
