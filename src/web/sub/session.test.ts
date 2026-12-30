import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../engine/testRng'
import { NO_ORDER, SHOW_MS, TURN_MS } from '../../sub/rules'
import { SEA } from '../../sub/sea'
import { LocalSub, savedMatch, type SubUpdate } from './session'

describe('a match against the computer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const begin = (timer: boolean) => {
    const session = new LocalSub({ level: 'cadet', timer }, null, seededRng(3))
    let last: SubUpdate | null = null
    session.watch((u) => (last = u))
    return { session, last: () => last! }
  }

  it('waits for a place, then plays a turn on «ready» only', () => {
    const { session, last } = begin(false)
    expect(last().view).toBeNull()
    session.place(SEA[40])
    expect(last().view!.turn).toBe(1)
    session.put(NO_ORDER, false)
    expect(last().view!.turn).toBe(1)
    session.put(NO_ORDER, true)
    expect(last().view!.turn).toBe(2)
    expect(last().events.some((e) => e.t === 'moved')).toBe(true)
    vi.advanceTimersByTime(10 * TURN_MS)
    expect(last().view!.turn).toBe(2)
  })

  it('with the clock plays what was chosen when the time is up, and stops when left', () => {
    const { session, last } = begin(true)
    session.place(SEA[40])
    session.put({ ...NO_ORDER, move: { t: 'surface' } }, false)
    vi.advanceTimersByTime(TURN_MS)
    expect(last().view!.turn).toBe(2)
    expect(last().view!.me.heard.at(-1)!.t).toBe('surface')
    vi.advanceTimersByTime(TURN_MS + SHOW_MS)
    expect(last().view!.turn).toBe(3)
    session.stop()
    vi.advanceTimersByTime(5 * TURN_MS)
    expect(last().view!.turn).toBe(3)
  })

  it('can be taken up again after a reload', () => {
    const { session } = begin(false)
    session.place(SEA[40])
    session.put(NO_ORDER, true)
    const saved = savedMatch()!
    expect(saved).toMatchObject({ level: 'cadet', timer: false })
    const again = new LocalSub(saved, saved.state, seededRng(4))
    let view = null as SubUpdate['view']
    again.watch((u) => (view = u.view))
    expect(view!.turn).toBe(2)
    for (let i = 0; i < 300 && !view!.over; i++) again.put(NO_ORDER, true)
    expect(view!.over).not.toBeNull()
    expect(savedMatch()).toBeNull()
  })
})
