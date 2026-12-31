import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { cellOf, key, newLeg, PARCELS, TOWNS, WIDE, type Cell, type Thing, type TownId } from './field'
import { help, wayAhead } from './helper'
import { Pilot } from './pilot'
import { CAT_COMES_S, draw, endOf, goOn, JOBS, missing, newRide, openEnds, plannedEnd, tick, TICK, touch, wagon, type Ride, type RideEvent } from './ride'

const nobody = () => null
/** An empty carpet with one player beside the end of the track, but for what the test puts there. */
function bare(things: Record<string, Thing> = {}, bots = 0) {
  const rng = seededRng(1)
  const r = newRide(1, bots, rng)
  Object.assign(r, { cells: things, pre: Array.from({ length: 6 }, (_, i) => [4, 30 + i]), waits: 1e9, catAt: 1e9 })
  const heard: RideEvent[] = []
  const run = (seconds: number, think = nobody as typeof help) => {
    for (let i = 0; i < seconds / TICK; i++) tick(r, rng, think)
    heard.push(...r.events.splice(0))
  }
  return { r, me: r.units[0], run, heard, rng }
}
const has = (list: readonly Cell[], x: number, y: number) => list.some((c) => c[0] === x && c[1] === y)

describe('the work', () => {
  it('fills the hands, the wagon makes a rail of a log and an ingot, and the rail is laid', () => {
    const { r, me, run, heard } = bare({ '6,7': 'tree', '7,6': 'rock' })
    touch(r, 0, 6, 7)
    run(3)
    expect([me.hand, me.n]).toEqual(['wood', 1])
    touch(r, 0, ...wagon(r))
    run(3)
    expect(r.stock.wood).toBe(1)
    expect(heard).toContainEqual({ k: 'drop', x: 4, y: 2, load: 'wood', n: 1 })
    touch(r, 0, ...wagon(r))
    run(1)
    expect(heard).toContainEqual({ k: 'no', x: 4, y: 2, seat: 0, why: 'nothing' })
    touch(r, 0, 7, 6)
    touch(r, 0, ...wagon(r))
    run(6)
    expect(r.stock).toEqual({ wood: 0, iron: 0, rail: 1 })
    touch(r, 0, ...wagon(r))
    // Planned before the rails are in the hands.
    expect(openEnds(r, 0)).toContainEqual([4, 9])
    touch(r, 0, 4, 9)
    run(4)
    expect(endOf(r)).toEqual([4, 9])
    expect(me.n).toBe(0)
    // The first rail lets the train go.
    expect(r.waits).toBeLessThan(r.t)
  })

  it('leaves on the ground what the hands cannot take, for anybody', () => {
    const { r, me, run, heard } = bare({ '6,7': 'tree', '7,7': 'rock' })
    touch(r, 0, 6, 7)
    touch(r, 0, 7, 7)
    run(4)
    expect(me.hand).toBe('wood')
    expect(r.cells['7,7']).toBe('iron')
    expect(heard).toContainEqual({ k: 'no', x: 7, y: 7, seat: 0, why: 'hands' })
    touch(r, 0, ...wagon(r))
    touch(r, 0, 7, 7)
    run(5)
    expect(me.hand).toBe('iron')
  })

  it('takes back a job touched once more, with the rails that were to follow', () => {
    const { r, me } = bare({ '6,7': 'tree' })
    touch(r, 0, 6, 7)
    touch(r, 0, 6, 7)
    expect(me.jobs).toEqual([])
    Object.assign(me, { hand: 'rail', n: 3 })
    for (const y of [9, 10, 11]) expect(draw(r, 0, 4, y)).toBe(true)
    expect(plannedEnd(r, 0)).toEqual([4, 11])
    expect(draw(r, 0, 4, 12)).toBe(false) // there are only three
    touch(r, 0, 4, 10)
    expect(me.jobs.map((j) => j.y)).toEqual([9])
  })

  it('keeps no more plans than the marks show, and an empty cell drops them', () => {
    const { r, me } = bare(Object.fromEntries(Array.from({ length: 9 }, (_, x) => [key(x, 12), 'tree' as const])))
    for (let x = 0; x < 9; x++) touch(r, 0, x, 12)
    expect(me.jobs).toHaveLength(JOBS)
    touch(r, 0, 8, 5)
    expect(me.jobs).toEqual([{ k: 'go', x: 8, y: 5 }])
  })

  it('takes a finger a little off for the thing beside it', () => {
    const { r, me } = bare({ '6,7': 'tree' })
    touch(r, 0, 5.4, 7)
    expect(me.jobs).toEqual([{ k: 'cut', x: 6, y: 7, what: 'tree' }])
  })

  it('bridges water with a log, fetched from the wagon if the hands have none', () => {
    const { r, run } = bare(Object.fromEntries(Array.from({ length: 9 }, (_, x) => [key(x, 10), 'water' as const])))
    r.stock.wood = 2
    touch(r, 0, 5, 10)
    run(6)
    expect(r.cells['5,10']).toBe('bridge')
    expect(r.stock.wood).toBe(1)
  })

  it('gives a log for a rail left behind, but never for one near the train', () => {
    const { r, me, run } = bare()
    r.track.push(...Array.from({ length: 12 }, (_, i): Cell => [4, 9 + i]))
    r.s = 15
    touch(r, 0, 4, 12)
    expect(me.jobs[0]?.k).not.toBe('take')
    me.jobs = []
    touch(r, 0, 4, 8)
    run(5)
    expect(me.hand).toBe('wood')
    expect(r.taken).toEqual([8])
  })

  it('lifts the last rail, to lay it another way', () => {
    const { r, me, run } = bare()
    Object.assign(me, { hand: 'rail', n: 2 })
    touch(r, 0, 5, 8)
    run(2)
    touch(r, 0, 5, 8)
    run(2)
    expect(endOf(r)).toEqual([4, 8])
    expect(me.n).toBe(2)
  })
})

describe('a company', () => {
  const two = (things: Record<string, Thing>) => {
    const t = bare(things)
    t.r.units.push({ ...structuredClone(t.me), x: 7, from: [7, 6] })
    return t
  }
  it('sends whoever comes second to the next tree', () => {
    const { r, run } = two({ '6,8': 'tree', '6,9': 'tree', '0,12': 'tree' })
    touch(r, 0, 6, 8)
    touch(r, 1, 6, 8)
    run(5)
    expect(r.units.map((u) => u.n)).toEqual([1, 1])
    expect(r.cells).toEqual({ '0,12': 'tree' })
    // Nothing of the kind is near: the job is gone, and nobody runs across the carpet.
    expect(r.units.map((u) => u.jobs)).toEqual([[], []])
  })

  it('leaves the rail in the hands of whoever comes second to a place', () => {
    const { r, run } = two({})
    for (const u of r.units) Object.assign(u, { hand: 'rail', n: 1 })
    touch(r, 0, 4, 9)
    touch(r, 1, 4, 9)
    run(4)
    expect(r.track).toHaveLength(10)
    expect(r.units.map((u) => u.n).sort()).toEqual([0, 1])
  })

  it('brings one without work after the train', () => {
    const { r, me, run } = bare()
    r.track.push(...Array.from({ length: 12 }, (_, i): Cell => [4, 9 + i]))
    r.s = 16
    run(6)
    expect(me.y).toBeGreaterThan(12)
    expect(r.cells).toEqual({})
  })
})

describe('the train', () => {
  it('is put back after the first fall, and stays down after the second', () => {
    const { r, run } = bare()
    r.waits = 0
    r.s = 8
    run(6)
    expect(r.down).toBe(0)
    touch(r, 0, ...wagon(r))
    run(5)
    expect([r.down, r.stock.rail, r.crashes]).toEqual([null, 3, 1])
    run(60)
    expect(r.phase).toBe('lost')
  })

  it('hurries to the station once the track is joined, and goes on with a tool', () => {
    const { r, me, run, rng } = bare()
    r.pre = Array.from({ length: 6 }, (_, i) => [4, 10 + i])
    Object.assign(me, { hand: 'rail', n: 1 })
    expect(missing(r)).toBe(1)
    touch(r, 0, 4, 9)
    run(8)
    expect(r.phase).toBe('station')
    expect(r.offer).toHaveLength(3)
    goOn(r, r.offer[0], rng)
    expect([r.phase, r.leg, r.linked]).toEqual(['ride', 1, false])
  })

  it('cuts nobody off: one climbs over it', () => {
    // The train stands on the only bridge.
    const river = Object.fromEntries(Array.from({ length: 9 }, (_, x) => [key(x, 3), x === 4 ? 'bridge' : 'water'] as const))
    const { r, me, run } = bare(river)
    expect(wagon(r)).toEqual([4, 2])
    touch(r, 0, 4, 0)
    touch(r, 0, 2, 1)
    run(6)
    expect([me.x, me.y]).toEqual([2, 1])
  })
})

describe('the cat', () => {
  const withCat = () => {
    const t = bare({}, 1)
    t.r.catAt = 0
    t.run(CAT_COMES_S + 0.5)
    return t
  }
  it('lies across the way, and goes sooner if two pet it', () => {
    const seconds = [nobody, help].map((think) => {
      const { r, run } = withCat()
      const { x, y } = r.cat!
      expect(y).toBeGreaterThan(8)
      Object.assign(r.units[1], { x: x + 2, y: y - 1, from: [x + 2, y - 1] })
      touch(r, 0, x + 1, y)
      const from = r.t
      while (r.cat && r.t < 60) run(TICK, think as typeof help)
      return r.t - from
    })
    expect(seconds[0]).toBeLessThan(10)
    expect(seconds[1]).toBeLessThan(seconds[0] - 1)
  })

  it('never lies down on rails, though they were laid while it was coming', () => {
    const { r, run } = bare()
    r.catAt = 0
    run(1)
    const y = r.cat!.y
    r.track.push(...Array.from({ length: y - 8 }, (_, i): Cell => [4, 9 + i]))
    run(CAT_COMES_S)
    expect(r.cat!.y).toBeGreaterThan(y)
  })
})

describe('the carpet', () => {
  it('always has a way through, and trees and stones all along', () => {
    for (let seed = 1; seed <= 150; seed++)
      for (const id of Object.keys(TOWNS) as TownId[]) {
        const rng = seededRng(seed)
        const r = newRide(1, 0, rng, 1, id)
        expect(wayAhead(r).length, `${id} ${seed}`).toBeGreaterThan(0)
        const { cells } = newLeg(TOWNS[id], [4, 0], rng, PARCELS)
        const parcels = Object.keys(cells).filter((k) => cells[k] === 'parcel')
        expect(parcels.length, `${id} ${seed}`).toBeGreaterThan(0)
        for (const what of ['tree', 'rock'])
          for (let y = 1; y + 7 <= TOWNS[id].long; y += 7) {
            // The rivers may have taken a few.
            const n = Object.entries(cells).filter(([k, v]) => v === what && cellOf(k)[1] >= y && cellOf(k)[1] < y + 7).length
            // Around Vinnytsia there are few trees: there the old track is taken up.
            expect(n, `${id} ${seed} ${what} ${y}`).toBeGreaterThan(2)
          }
      }
  })
})

describe('a whole ride', () => {
  it('is won by one who thinks a second and a half before each plan, with a helper', () => {
    let won = 0
    for (let seed = 1; seed <= 8; seed++) {
      const rng = seededRng(seed)
      const r = newRide(1, 1, rng)
      const pilot = new Pilot(0, 1.5)
      while (r.phase !== 'won' && r.phase !== 'lost' && r.t < 900) {
        pilot.play(r, TICK, rng)
        tick(r, rng, help)
        for (const u of r.units) expect(u.x >= 0 && u.x < WIDE && u.n >= 0 && u.n <= 5).toBe(true)
        r.events = []
      }
      won += +(r.phase === 'won')
      const rails = r.track.map((c) => key(...c))
      expect(new Set(rails).size).toBe(rails.length)
    }
    expect(won).toBeGreaterThanOrEqual(7)
  })

  it('is lost without anybody to work', () => {
    const rng = seededRng(4)
    const r: Ride = newRide(1, 1, rng)
    while (r.phase === 'ride' && r.t < 400) tick(r, rng, help)
    expect(r.phase).toBe('lost')
    // The helper never lays rails.
    expect(r.laid).toBe(0)
    expect(has(r.track, 4, 9)).toBe(false)
  })
})
