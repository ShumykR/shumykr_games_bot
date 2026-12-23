import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../engine/testRng'
import { getMap } from '../../maps'
import { LocalSession, type OpponentPolicy } from './local'
import { randomPolicy } from './randomPolicy'
import type { SessionUpdate } from './types'

const profile = { nick: 'Tester', avatar: 3 }

function start(options: { seed?: number; first?: 0 | 1; policy?: OpponentPolicy } = {}) {
  const session = new LocalSession('ukraine', profile, options.policy ?? randomPolicy, { seed: options.seed ?? 1, first: options.first ?? 0 })
  const updates: SessionUpdate[] = []
  session.subscribe((u) => updates.push(u))
  return { session, updates, last: () => updates[updates.length - 1] }
}

describe('LocalSession', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('publishes the current room to a new subscriber, seen from seat 0', () => {
    const { last } = start()
    const { room, events, connection } = last()
    expect(connection).toBe('ok')
    expect(events).toEqual([])
    expect(room.seat).toBe(0)
    expect(room.status).toBe('playing')
    expect(room.mapId).toBe('ukraine')
    expect(room.deadline).toBeNull()
    expect(room.players[0]).toEqual({ ...profile, online: true })
    expect(room.players[1]?.online).toBe(true)
    expect(room.view?.you).toBe(0)
    expect(room.view).not.toHaveProperty('hands')
  })

  it('is deterministic for a seed', () => {
    expect(start({ seed: 7 }).last().room.view).toEqual(start({ seed: 7 }).last().room.view)
    expect(start({ seed: 7 }).last().room.view).not.toEqual(start({ seed: 8 }).last().room.view)
  })

  it('applies a legal action and bumps the version', () => {
    const { session, last } = start()
    const before = last().room.version
    session.act({ t: 'endAttack' })
    expect(last().room.version).toBe(before + 1)
    expect(last().room.view?.phase).toBe('maneuver')
    expect(last().error).toBeUndefined()
  })

  it('reports an illegal action and leaves the state alone', () => {
    const { session, last } = start()
    const before = last().room
    session.act({ t: 'skipManeuver' })
    expect(last().error).toBe('illegal')
    expect(last().room.version).toBe(before.version)
    expect(last().room.view).toEqual(before.view)
  })

  it('paces the opponent at about 700 ms a move', () => {
    const { updates, last } = start({ first: 1, policy: () => ({ t: 'endAttack' }) })
    expect(updates).toHaveLength(1)
    vi.advanceTimersByTime(699)
    expect(updates).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(updates).toHaveLength(2)
    expect(last().room.view?.phase).toBe('maneuver')
  })

  it('ends the opponent turn when the policy makes an illegal move', () => {
    const { last } = start({ first: 1, policy: () => ({ t: 'pickCard', index: 9 }) })
    vi.advanceTimersByTime(700)
    expect(last().room.view?.current).toBe(0)
  })

  it('plays a whole match to the end', () => {
    const { session, last } = start({ seed: 3 })
    const rng = seededRng(99)
    for (let i = 0; i < 2000 && last().room.status !== 'over'; i++) {
      const view = last().room.view!
      if (view.current === 0) session.act(randomPolicy(getMap('ukraine'), view, rng))
      else vi.advanceTimersByTime(2000)
    }
    expect(last().room.status).toBe('over')
    expect(last().room.view?.winner).not.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('hides which card the opponent drew', () => {
    const { session, updates, last } = start({ seed: 3 })
    const rng = seededRng(5)
    for (let i = 0; i < 2000 && last().room.status !== 'over'; i++) {
      const view = last().room.view!
      if (view.current === 0) session.act(randomPolicy(getMap('ukraine'), view, rng))
      else vi.advanceTimersByTime(2000)
    }
    const draws = updates.flatMap((u) => u.events).filter((e) => e.t === 'draw' && e.player === 1)
    expect(draws.length).toBeGreaterThan(0)
    expect(draws.every((e) => e.t === 'draw' && e.card === null)).toBe(true)
  })

  it('starts a fresh match on rematch', () => {
    const { session, last } = start()
    session.act({ t: 'resign' })
    expect(last().room.status).toBe('over')
    const version = last().room.version
    session.rematch()
    expect(last().room.status).toBe('playing')
    expect(last().room.view?.round).toBe(1)
    expect(last().room.version).toBeGreaterThan(version)
  })

  it('stops after leave and resumes if subscribed again', () => {
    const { session, updates } = start({ first: 1 })
    session.leave()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(updates).toHaveLength(1)
    session.subscribe(() => {})
    expect(vi.getTimerCount()).toBe(1)
  })
})
