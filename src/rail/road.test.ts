import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { key, WIDE, type Cell, type Thing } from './field'
import { help } from './helper'
import { medals } from './medals'
import { Pilot } from './pilot'
import { pointsOf } from './points'
import { goOn, newRide, tick, TICK, touch, wagon, type Ride, type RideEvent } from './ride'
import { DARK_S, ROWS, SWEEP_S, WARNS_S, type Plan } from './visits'

/** The whole road on an empty carpet, where only what the test plans happens. */
function bare(things: Record<string, Thing> = {}, plans: Plan['k'][] = []) {
  const rng = seededRng(3)
  const r = newRide(1, 0, rng, 1, 'rivne')
  Object.assign(r, { cells: things, pre: Array.from({ length: 6 }, (_, i) => [4, 30 + i]), waits: 1e9, catAt: 1e9, plans: plans.map((k) => ({ k, at: 0 })) })
  const heard: RideEvent[] = []
  const run = (seconds: number) => {
    for (let i = 0; i < seconds / TICK; i++) tick(r, rng, () => null)
    heard.push(...r.events.splice(0))
  }
  return { r, me: r.units[0], run, heard, rng }
}
const arrive = (r: Ride, rng = seededRng(1)) => {
  const [x, y] = r.track[r.track.length - 1]
  r.track.push(...Array.from({ length: r.pre[0][1] - y - 1 }, (_, i): Cell => [x, y + 1 + i]), ...r.pre)
  Object.assign(r, { linked: true, waits: 0, begun: true, s: r.track.length - 4 })
  for (let i = 0; i < 30 && r.phase === 'ride'; i++) tick(r, rng, () => null)
}

describe('the road to Kyiv', () => {
  it('goes by the towns that are chosen and is won in Kyiv', () => {
    const rng = seededRng(2)
    const r = newRide(1, 0, rng, 1, 'ternopil')
    arrive(r)
    expect(r).toMatchObject({ phase: 'station', roads: ['zhytomyr', 'vinnytsia'] })
    goOn(r, r.offer[0], rng, 'kyiv') // no such road from here
    expect(r.towns).toEqual(['ternopil', 'zhytomyr'])
    arrive(r)
    expect(r.roads).toEqual(['kyiv'])
    goOn(r, r.offer[0], rng)
    expect(r).toMatchObject({ phase: 'ride', leg: 2, towns: ['ternopil', 'zhytomyr', 'kyiv'] })
    expect(r.plans!.map((p) => p.k)).toContain('dark')
    arrive(r)
    expect(r.phase).toBe('won')
  })

  it('stays short, without parcels and visits, for apps that know no more', () => {
    const r = newRide(1, 0, seededRng(2))
    expect(Object.values(r.cells)).not.toContain('parcel')
    for (const k of ['full', 'plans', 'roads', 'parcels', 'vacuum', 'goat', 'dark']) expect(r).not.toHaveProperty(k)
    arrive(r)
    goOn(r, r.offer[0], seededRng(1))
    expect(r.catAt).toBeLessThan(1e9)
    arrive(r)
    expect(r.phase).toBe('won')
  })
})

describe('a parcel', () => {
  it('takes both hands, is worth more in the wagon and is lost with the train', () => {
    const { r, me, run, heard } = bare({ '6,6': 'parcel', '7,6': 'parcel', '6,5': 'wood' })
    touch(r, 0, 6, 6)
    touch(r, 0, 7, 6)
    run(4)
    expect([me.hand, me.n, r.cells['7,6']]).toEqual(['parcel', 1, 'parcel'])
    touch(r, 0, 6, 5)
    run(3)
    expect(me.hand).toBe('parcel')
    const before = pointsOf({ ...r, s: 24 })
    touch(r, 0, ...wagon(r))
    run(4)
    expect([me.hand, r.parcels, me.did?.parcel]).toEqual([null, 1, 1])
    expect(pointsOf({ ...r, s: 24 })).toBe(before * 1.25)
    Object.assign(r, { s: r.track.length - 0.6, waits: 0, begun: true })
    run(5)
    expect(r.crashes).toBe(1)
    expect(r.parcels).toBe(0)
    expect(heard.some((e) => e.k === 'lost' && e.n === 1)).toBe(true)
  })
})

describe('the vacuum cleaner', () => {
  it('warns, sweeps three rows and the rails there, but nothing under the train', () => {
    const things = Object.fromEntries(Array.from({ length: 25 }, (_, y) => [[key(0, y + 9), 'tree'], [key(8, y + 9), 'rock']]).flat()) as Record<string, Thing>
    const { r, me, run, heard } = bare(things, ['vacuum'])
    r.track.push(...Array.from({ length: 6 }, (_, i): Cell => [4, 9 + i]))
    r.laid = 6
    run(0.2)
    const y = r.vacuum!.y
    expect(heard[0].k).toBe('hum')
    Object.assign(me, { x: 4, y: y + 1, from: [4, y + 1] })
    run(WARNS_S - 1)
    expect(r.cells[key(0, y)]).toBe('tree')
    run(SWEEP_S + 2)
    expect(r.vacuum).toBeNull()
    for (let row = y; row < y + ROWS; row++) for (let x = 0; x < WIDE; x++) expect(r.cells[key(x, row)]).toBeUndefined()
    expect(r.cells[key(0, y + ROWS)]).toBe('tree')
    expect(me.y < y || me.y >= y + ROWS).toBe(true)
    expect(r.track.every(([, row]) => row < y)).toBe(true)
    expect(r.laid).toBe(r.track.length - 9)
  })

  it('never takes the rails the train is about to need', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { r, run } = bare({}, ['vacuum'])
      Object.assign(r, { waits: 0, begun: true })
      const rng = seededRng(seed)
      r.track.push(...Array.from({ length: Math.floor(rng() * 9) }, (_, i): Cell => [4, 9 + i]))
      for (let i = 0; i < 130 && r.down === null; i++) {
        const [at, length] = [Math.floor(r.s), r.track.length]
        run(TICK)
        if (r.track.length < length) expect(r.track.length).toBeGreaterThanOrEqual(at + 3)
      }
    }
  })
})

describe('the goat', () => {
  it('eats the logs of the wagon and gives one back when it is driven away', () => {
    const { r, me, run, heard } = bare({}, ['goat'])
    r.stock.wood = 5
    run(9)
    const { ate } = r.goat!
    expect(ate).toBeGreaterThan(0)
    expect(r.stock.wood).toBe(5 - ate)
    touch(r, 0, r.goat!.x, r.goat!.y)
    expect(me.jobs[0]).toMatchObject({ k: 'shoo', goat: true })
    run(3)
    expect(r.goat).toBeNull()
    expect(heard.some((e) => e.k === 'fled')).toBe(true)
    expect(me.did?.shoo).toBe(1)
  })

  it('goes by itself in the end', () => {
    const { r, run } = bare({}, ['goat'])
    run(40)
    expect(r.goat).toBeNull()
  })
})

it('turns the light off and on again', () => {
  const { r, run, heard } = bare({}, ['dark'])
  run(1)
  expect(r.dark!.from).toBeGreaterThan(r.t)
  run(WARNS_S + DARK_S)
  expect(r.dark).toBeNull()
  expect(heard.map((e) => e.k)).toEqual(['flick', 'light'])
})

it('has a kind word for everybody, all different', () => {
  const unit = (did: object) => ({ did }) as Ride['units'][number]
  expect(medals([unit({ tree: 20, lay: 10 }), unit({ tree: 14, rock: 3 }), unit({}), unit({ pet: 6 })])).toEqual(['tree', 'rock', 'friend', 'pet'])
})

it('is won by quick hands with a helper, with a few parcels', () => {
  let [won, parcels] = [0, 0]
  for (let seed = 1; seed <= 6; seed++) {
    const rng = seededRng(seed)
    const r = newRide(1, 1, rng, 1, seed % 2 ? 'rivne' : 'ternopil')
    const pilot = new Pilot(0, 0.8)
    while (r.phase !== 'won' && r.phase !== 'lost' && r.t < 900) {
      pilot.play(r, TICK, rng)
      tick(r, rng, help)
      r.events = []
    }
    won += +(r.phase === 'won')
    parcels += r.parcels!
    expect(new Set(r.track.map((c) => key(...c))).size).toBe(r.track.length)
  }
  expect(won).toBeGreaterThanOrEqual(5)
  expect(parcels).toBeGreaterThan(6)
})
