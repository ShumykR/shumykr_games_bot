import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { autopilot, wouldRing } from './autopilot'
import { PARTS, seatsFor, type Part } from './parts'
import { DT, EASE_S, newRide, ringBell, roadFor, step, STEADY_V, thingX, tipping, type Pull, type Pulls, type Ride } from './ride'
import { LENGTH, roadOf, type ThingKind } from './road'

type Rider = (s: Ride, part: Part) => Pull
/** Every part is a person: late by a fifth of a second and not quite sure. */
function people(over: Partial<Record<Part, Pull | Rider>> = {}, seed = 1, delay = 12) {
  const rng = seededRng(seed)
  const late: Partial<Record<Part, number[]>> = {}
  return (s: Ride): Pulls =>
    Object.fromEntries(
      PARTS.map((part) => {
        const own = over[part]
        if (own === null || typeof own === 'number') return [part, own]
        const queue = (late[part] ??= [])
        queue.push((own ? own(s, part)! : autopilot(s, part)) + (rng() - 0.5) * 0.3)
        return [part, queue.length > delay ? queue.shift()! : 0]
      }),
    ) as Pulls
}
function ride(pulls: (s: Ride) => Pulls, until: (s: Ride) => boolean = (s) => s.falls > 0, seconds = 260, seed = 0): Ride {
  let s = newRide(seed)
  for (let i = 0; i < seconds / DT && !s.done && !until(s); i++) {
    if (wouldRing(s)) s = ringBell(s)
    s = step(s, pulls(s))
  }
  return s
}
const seeds = [1, 2, 3, 4, 5, 6]

describe('the ride', () => {
  it('takes a team that works together to the fair', () => {
    // Twelve roads of their own; a fall on one of them is bad luck.
    const all = Array.from({ length: 12 }, (_, seed) => ride(people({}, seed + 1), () => false, 260, seed + 1))
    expect(all.every((s) => s.done)).toBe(true)
    expect(all.filter((s) => s.falls === 0).length).toBeGreaterThanOrEqual(9)
    expect(Math.max(...all.map((s) => s.falls))).toBeLessThanOrEqual(2)
  })

  it('needs both feet, both hands and the body', () => {
    for (const seed of seeds) {
      expect(ride(people({ rightFoot: null }, seed)).d, 'one foot').toBeLessThan(40)
      expect(ride(people({ rightHand: null }, seed)).done, 'one hand').toBe(false)
      expect(ride(people({ body: 0 }, seed)).d, 'a stiff body').toBeLessThan(200)
      expect(ride(people({ rightHand: (s, part) => -autopilot(s, part) }, seed)).d, 'hands apart').toBeLessThan(150)
    }
  })

  it('counts the same from the same pulls', () => {
    expect(ride(people({}, 3))).toEqual(ride(people({}, 3)))
  })

  it('holds a fast bicycle and tips a slow one', () => {
    expect(tipping(6, 99)).toBeLessThan(tipping(4.5, 99))
    expect(tipping(4.5, 99)).toBeLessThan(0)
    expect(tipping(STEADY_V, 99)).toBe(0)
    expect(tipping(1, 99)).toBeGreaterThan(tipping(2.5, 99))
  })

  it('gives time to gather speed after a start', () => {
    expect(tipping(0, 1)).toBe(0)
    expect(tipping(0, EASE_S / 2)).toBeLessThan(tipping(0, EASE_S))
    const still: Pulls = { leftFoot: null, rightFoot: null, leftHand: null, rightHand: null, body: null }
    let s = newRide()
    while (s.t < 5) s = step(s, still)
    expect(s.falls, 'nobody has touched anything for five seconds').toBe(0)
    while (s.t < 25) s = step(s, still)
    expect(s.falls, 'but a bicycle does not stand by itself').toBeGreaterThan(0)
  })

  it('gets up where it fell, with one thing less, and can go on', () => {
    const fallen = ride(people({ body: 0 }))
    let s = fallen
    while (s.down > 0) s = step(s, people()(s))
    expect(s).toMatchObject({ falls: 1, cargo: fallen.cargo, fell: null, w: 0, v: 0, since: 0 })
    expect(s.d).toBeGreaterThanOrEqual(fallen.d)
    expect(s.x).toBeCloseTo(roadFor(s).middle(s.d))
    const pulls = people()
    for (let i = 0; i < 300 / DT && !s.done; i++) s = step(wouldRing(s) ? ringBell(s) : s, pulls(s))
    expect(s.d).toBeGreaterThan(LENGTH)
  })

  it('has animals that take the bell each in its own way', () => {
    const { things: THINGS, middle } = roadOf(0)
    const first = (kind: ThingKind) => THINGS.findIndex((t) => t.kind === kind)
    const at = (kind: ThingKind, ahead: number, after: number) => {
      const i = first(kind)
      const before = { ...newRide(), t: 3, d: THINGS[i].d - ahead }
      const s = ringBell(before)
      expect(thingX(s, i), `${kind} does not leap`).toBeCloseTo(thingX(before, i))
      const off = (r: Ride) => Math.abs(thingX(r, i) - middle(THINGS[i].d))
      return { heard: !!s.heard[i], was: off(before), now: off({ ...s, t: 3 + after }) }
    }
    expect(at('goose', 10, 1.5).now, 'a goose runs').toBeGreaterThan(3)
    expect(at('goose', 25, 1).heard, 'too far').toBe(false)
    expect(at('cow', 25, 1).now, 'a cow thinks').toBeLessThan(1.2)
    expect(at('cow', 25, 4).now, 'and leaves').toBeGreaterThan(3)
    const hedgehog = at('hedgehog', 10, 9)
    expect(hedgehog.now, 'a hedgehog stays').toBeCloseTo(hedgehog.was)
    expect(at('dog', 15, 2).now, 'a dog comes out').toBeLessThan(0.3)
    expect(at('dog', 15, 7).now, 'and goes back').toBeCloseTo(at('dog', 15, 0).was)
  })

  it('drops into the river beside the planks', () => {
    const { river, middle } = roadOf(0)
    const pulls: Pulls = { leftFoot: null, rightFoot: null, leftHand: null, rightHand: null, body: null }
    expect(step({ ...newRide(), d: river, x: middle(river) + 1.5, v: 5 }, pulls).fell).toBe(null)
    expect(step({ ...newRide(), d: river, x: middle(river) + 1.8, v: 5 }, pulls)).toMatchObject({ fell: 'river', falls: 1 })
  })

  it('goes on with a ride stored before the roads differed', () => {
    const { seed: _, ...old } = newRide()
    expect(step(old, people()(old)).t).toBeGreaterThan(0)
  })

  it('never breaks its numbers, whatever is pulled', () => {
    const rng = seededRng(9)
    let s = newRide()
    for (let i = 0; i < 20_000; i++) {
      if (i % 20 === 0) s = ringBell(s)
      const any = () => (rng() < 0.2 ? null : rng() * 2.2 - 1.1)
      s = step(s, { leftFoot: any(), rightFoot: any(), leftHand: any(), rightHand: any(), body: any() })
    }
    for (const v of Object.values(s)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true)
  })
})

describe('the parts', () => {
  it('gives every part to one rider at most, and the feet and hands always', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const all = seatsFor(n).flat()
      expect(seatsFor(n)).toHaveLength(n)
      expect(new Set(all).size).toBe(all.length)
      expect(all).toEqual(expect.arrayContaining(['leftFoot', 'rightFoot', 'leftHand', 'rightHand']))
    }
  })
})
