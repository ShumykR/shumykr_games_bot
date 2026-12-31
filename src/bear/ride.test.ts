import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { autopilot, wouldRing } from './autopilot'
import { PARTS, partsOn, seatsFor, type Part } from './parts'
import { DT, EASE_S, GEAR, knock, newRide, ringBell, roadFor, step, STEADY_V, thingX, tipping, type Pull, type Pulls, type Ride } from './ride'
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
    // Twelve roads of their own. The owner wants the ride hard: of a kilometre with holes that throw the wheel aside, a good team falls on every second one or so.
    const all = Array.from({ length: 12 }, (_, seed) => ride(people({}, seed + 1), () => false, 260, seed + 1))
    expect(all.every((s) => s.done)).toBe(true)
    expect(all.filter((s) => s.falls === 0).length).toBeGreaterThanOrEqual(6)
    expect(Math.max(...all.map((s) => s.falls))).toBeLessThanOrEqual(3)
  })

  it('needs both feet, both hands and the body', () => {
    for (const seed of seeds) {
      expect(ride(people({ rightFoot: null }, seed)).d, 'one foot').toBeLessThan(40)
      expect(ride(people({ rightHand: null }, seed)).d, 'one hand').toBeLessThan(LENGTH)
      expect(ride(people({ body: 0 }, seed)).d, 'a stiff body').toBeLessThan(200)
      // Nobody steers, and the faster bicycle gets further before it leaves the road: a third of the way at most.
      expect(ride(people({ rightHand: (s, part) => -autopilot(s, part) }, seed)).d, 'hands apart').toBeLessThan(LENGTH / 3)
    }
  })

  it('does not get far on one foot, on any road', () => {
    for (let seed = 1; seed <= 60; seed++)
      for (const foot of [0.5, 1.1]) {
        const pulls: Pulls = { leftFoot: foot, rightFoot: null, leftHand: null, rightHand: null, body: 'auto' }
        expect(ride(() => pulls, (s) => s.t > 3.4, 260, seed).d, 'soon after the start').toBeLessThan(foot === 0.5 ? 6 : 6.6)
        expect(ride(() => pulls, undefined, 60, seed).d, 'until it falls').toBeLessThan(16)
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

  it('feels the road: a hole brakes and shakes, a puddle slips, a stone throws the wheel aside', () => {
    const road = roadOf(3)
    const idle: Pulls = { leftFoot: null, rightFoot: null, leftHand: 0.4, rightHand: 0.4, body: 'auto' }
    const over = (d: number, off: number, bars = false, metres = 2) => {
      const from = d - 1.5
      let s: Ride = { ...newRide(3), since: 20, v: 5, d: from, x: road.middle(from) + off, dir: Math.atan(road.middle(d + 0.5) - road.middle(d - 0.5)) }
      const { dir } = s
      let [hardest, sway] = [0, 0]
      while (s.d < from + metres && !s.down) {
        s = step(s, bars ? idle : { ...idle, leftHand: 0, rightHand: 0 })
        hardest = Math.max(hardest, knock(s))
        sway = Math.max(sway, Math.abs(s.sway))
      }
      return { v: s.v, hardest, sway, turned: Math.abs(s.dir - dir), wet: s.wet }
    }
    const pit = (kind: string) => road.pits.find((p) => p.kind === kind && road.surfaceAt(p.d).kind !== 'gravel')!
    const [hole, puddle] = [pit('hole'), pit('puddle')]
    const past = over(hole.d, hole.off > 0 ? hole.off - 1.3 : hole.off + 1.3)
    const through = over(hole.d, hole.off, false, 3)
    expect(through.v).toBeLessThan(past.v - 0.2)
    expect(through.hardest).toBeGreaterThan(1.7)
    expect(over(puddle.d, puddle.off).wet).toBeGreaterThan(0)
    expect(over(puddle.d, puddle.off, true).turned, 'the wheel turns in vain').toBeLessThan(over(puddle.d, puddle.off > 0 ? puddle.off - 2 : puddle.off + 2, true).turned)
    const stone = road.stones.find((s) => !s.loose && road.surfaceAt(s.d).kind === 'dirt')!
    expect(over(stone.d, stone.off - 0.08).hardest).toBeGreaterThan(over(stone.d, stone.off - 0.8).hardest + 0.5)
  })

  it('rolls the wheel down the side of a hole, turns the bars there and jerks the pedals', () => {
    const past = (side: number, held: Pull) => {
      const all = seeds.flatMap((seed) => {
        const road = roadOf(seed)
        return road.pits.filter((p) => p.kind === 'hole' && p.deep > 0.15).map((p) => {
          const d = p.d - 1.2
          const heading = Math.atan(road.middle(p.d + 0.5) - road.middle(p.d - 0.5))
          let s: Ride = { ...newRide(seed), since: 20, v: 5, d, x: road.middle(d) + p.off + side * p.wide * 0.65, dir: heading }
          let [bars, jerk] = [0, 0]
          while (s.d < p.d + 0.3) {
            const n = step(s, { leftFoot: 0, rightFoot: 0, leftHand: held, rightHand: held, body: 'auto' })
            jerk = Math.max(jerk, Math.abs((n.crank - s.crank) / DT - n.v * GEAR))
            s = n
            if (Math.abs(s.bars) > Math.abs(bars)) bars = s.bars
          }
          return { moved: (s.x - road.middle(s.d) - p.off) * side - p.wide * 0.65, bars: bars * side, jerk }
        })
      })
      const mean = (of: (a: (typeof all)[number]) => number) => all.reduce((sum, a) => sum + of(a), 0) / all.length
      return { moved: mean((a) => a.moved), bars: mean((a) => a.bars), jerk: mean((a) => a.jerk) }
    }
    for (const side of [-1, 1]) {
      const firm = past(side, 0)
      expect(firm.moved, 'towards the bottom').toBeLessThan(-0.08)
      expect(firm.bars, 'and the bars turn there').toBeLessThan(-0.1)
      expect(firm.jerk).toBeGreaterThan(1)
      expect(past(side, null).bars, 'more when nobody holds them').toBeLessThan(firm.bars * 1.3)
    }
  })

  it('lets quick feet go fast on the flat, and makes the pedals heavy uphill and in the mud', () => {
    /** The speed and the turns of the pedals a second that full pedals settle at, at one place of the road. */
    const at = (d: number, off = 0, seed = 3) => {
      const { middle } = roadOf(seed)
      let s: Ride = { ...newRide(seed), since: 20, v: 5, d }
      const pulls: Pulls = { leftFoot: 1.1, rightFoot: 1.1, leftHand: 0, rightHand: 0, body: null }
      let turned = 0
      for (let i = 0; i < 6 / DT; i++) {
        const n = step({ ...s, d, x: middle(d) + off, dir: 0, w: 0, dw: 0, wet: 0 }, pulls)
        turned = (n.crank - s.crank) / DT / (2 * Math.PI)
        s = n
      }
      return { v: s.v, turned }
    }
    const mean = (all: { v: number; turned: number }[]) => ({ v: all.reduce((sum, a) => sum + a.v, 0) / all.length, turned: all.reduce((sum, a) => sum + a.turned, 0) / all.length })
    const flat = at(30)
    // The road also waves by itself, so the hill is taken on several roads.
    const steep = mean(seeds.flatMap((seed) => Array.from({ length: 5 }, (_, i) => at(roadOf(seed).top - 51 + 2 * i, 0, seed))))
    const muddy = (beside: number) =>
      mean(
        seeds.flatMap((seed) => {
          const { sections, trailAt } = roadOf(seed)
          const { from } = sections.find((s) => s.place === 'swamp')!
          return Array.from({ length: 11 }, (_, i) => from + 5 + i * 16).map((d) => at(d, trailAt(d) + (trailAt(d) > 0 ? -beside : beside), seed))
        }),
      )
    const [trail, bog] = [muddy(0), muddy(2)]
    expect(flat.v).toBeGreaterThan(9)
    expect(flat.turned).toBeGreaterThan(2.3)
    expect(steep.v).toBeLessThan(flat.v * 0.65)
    expect(steep.turned).toBeLessThan(flat.turned * 0.65)
    expect(trail.v).toBeLessThan(flat.v * 0.75)
    expect(bog.v).toBeLessThan(trail.v * 0.75)
    expect(bog.turned).toBeLessThan(trail.turned * 0.75)
    expect(bog.v, 'but nobody is stuck').toBeGreaterThan(2)
  })

  it('is over after a fall with an empty rack', () => {
    const stiff = people({ body: 0 })
    let s: Ride = { ...newRide(), cargo: 1 }
    while (!s.falls) s = step(s, stiff(s))
    expect(s).toMatchObject({ cargo: 0, done: false })
    while (s.down > 0) s = step(s, stiff(s))
    expect(s.done, 'the last thing is lost, and the bear rides on').toBe(false)
    while (!s.done && s.t < 100) s = step(s, stiff(s))
    expect(s).toMatchObject({ falls: 2, done: true, cargo: 0 })
    expect(s.d).toBeLessThan(LENGTH)
    expect(step(s, stiff(s))).toEqual(s)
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

  it('changes hands so that everybody gets something new and nothing is left', () => {
    for (const n of [2, 3, 4, 5])
      for (let turn = 0; turn < 9; turn++) {
        const [now, next] = [partsOn(n, turn), partsOn(n, turn + 1)]
        expect(new Set(now.flat()).size).toBe(now.flat().length)
        expect([...now.flat()].sort()).toEqual([...seatsFor(n).flat()].sort())
        now.forEach((parts, i) => expect(next[i]).not.toEqual(parts))
      }
    expect(partsOn(1, 3)).toEqual(seatsFor(1))
    for (const n of [1, 2, 3, 4, 5]) expect(partsOn(n, 0)).toEqual(seatsFor(n))
  })
})
