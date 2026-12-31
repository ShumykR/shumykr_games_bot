import { describe, expect, it } from 'vitest'
import { whereIs, type Leg } from '../../crowd/field'
import { seededRng } from '../../engine/testRng'
import { LocalCrowd, ME, traceOf } from './session'

const play = (seed: number, seconds: number, each: (c: LocalCrowd) => void = () => {}) => {
  const c = new LocalCrowd(seededRng(seed))
  for (let i = 0; i < seconds * 60 && !c.view.over; i++) (c.advance(1 / 60), each(c))
  return c
}

describe('a round on this device', () => {
  it('ends for everybody, and gives points from the most to the least', () => {
    const c = play(3, 200)
    expect(c.view.over).toBe(true)
    const results = c.results()
    expect(results).toHaveLength(4)
    expect(results.map((r) => r.points)).toEqual(results.map((r) => r.points).sort((a, b) => b - a))
    expect(results.find((r) => r.seat === ME)!.errands).toBeGreaterThanOrEqual(0)
  })

  it('tells of every event once', () => {
    const told: string[] = []
    const c = play(5, 200, (c) => told.push(...c.heard().map((e) => JSON.stringify(e))))
    told.push(...c.heard().map((e) => JSON.stringify(e)))
    expect(told).toEqual(c.view.events.map((e) => JSON.stringify(e)))
  })

  it('does not run on while the page is hidden', () => {
    const c = new LocalCrowd(seededRng(1))
    c.advance(1000)
    expect(c.now).toBeLessThan(0.3)
  })

  it('draws a walk as far as it has gone', () => {
    const walks: Leg[] = [{ way: [[0, 0]], at: 0, speed: 4 }, { way: [[0, 0], [8, 0], [8, 8]], at: 1, speed: 4 }, { way: [[8, 4], [0, 4]], at: 4, speed: 4 }]
    expect(traceOf(walks, 0.5, whereIs)).toEqual([[0, 0]])
    expect(traceOf(walks, 2, whereIs).at(-1)).toEqual([4, 0])
    expect(traceOf(walks, 99, whereIs)).toEqual([[0, 0], [0, 0], [8, 0], [8, 4], [8, 4], [0, 4]])
  })
})
