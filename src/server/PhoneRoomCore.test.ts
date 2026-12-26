import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { STEP_MS } from '../phone/rules'
import type { Value } from '../phone/types'
import type { Profile } from '../shared/protocol'
import type { PhoneServerMsg, PhoneSnapshot } from '../shared/phoneProtocol'
import { attach, AWAY_MS, detach, EXPIRY_MS, GRACE_MS, PhoneRoomCore, TAKEOVER_MS, type PhoneOut } from './PhoneRoomCore'

const T0 = 1_000_000
const who = (i: number): Profile => ({ nick: `P${i}`, avatar: i % 12 })
const token = (i: number) => `token-secret-${i}`
const line = [{ t: 'stroke' as const, c: 0, w: 0, p: [1, 1] }]

function lobby(players: number) {
  const rng = seededRng(1)
  const core = PhoneRoomCore.create('ABC234', T0)
  for (let i = 0; i < players; i++) core.join(token(i), who(i), T0, 7000 + i)
  return { core, rng }
}
function started(players: number) {
  const { core, rng } = lobby(players)
  const out = core.handle(0, { t: 'start' }, T0, rng)
  return { core, rng, out }
}
const data = (core: PhoneRoomCore) => core.toJSON()
const messages = (out: PhoneOut[], seat: number) => out.filter((o) => o.to === seat).map((o) => o.msg)
const snapshot = (out: PhoneOut[], seat: number): PhoneSnapshot =>
  messages(out, seat).filter((m): m is Extract<PhoneServerMsg, { t: 'room' }> => m.t === 'room').at(-1)!.room
const entries = (out: PhoneOut[], seat: number) =>
  messages(out, seat).filter((m): m is Extract<PhoneServerMsg, { t: 'entry' }> => m.t === 'entry')
const errors = (out: PhoneOut[]) => out.flatMap((o) => (o.msg.t === 'error' ? [o.msg.code] : []))

/** The player's task done the honest way. */
function done(core: PhoneRoomCore, seat: number, ready = true, value?: Value) {
  const { match } = data(core)
  const kind = match!.players === 2 ? (match!.step % 2 ? 'guess' : 'draw') : match!.step === 0 ? 'write' : match!.step % 2 ? 'draw' : 'guess'
  return core.handle(seat, { t: 'put', step: match!.step, value: value ?? (kind === 'draw' ? line : `${kind} of ${seat}`), ready }, T0 + 1, seededRng(2))
}
/** «Next» as a client sends it: after the page it sees. */
const next = (core: PhoneRoomCore) => {
  const { chain, count } = data(core).reveal ?? { chain: 0, count: 0 }
  return { t: 'next' as const, chain, count }
}
function toReveal(core: PhoneRoomCore) {
  let out: PhoneOut[] = []
  while (data(core).phase === 'play') for (let i = 0; i < data(core).seats.length; i++) out = done(core, i)
  return out
}

describe('the lobby', () => {
  it('seats eight and refuses the ninth and latecomers', () => {
    const { core } = lobby(8)
    expect(core.join(token(8), who(8), T0)).toMatchObject({ seat: null, error: 'full' })
    expect(started(3).core.join(token(5), who(5), T0)).toMatchObject({ seat: null, error: 'started' })
  })

  it('keeps one seat for the same token or Telegram account', () => {
    const { core } = lobby(2)
    expect(core.join(token(0), who(0), T0)).toMatchObject({ seat: 0 })
    expect(core.join('another-device', who(1), T0, 7001)).toMatchObject({ seat: 1 })
    expect(data(core).seats).toHaveLength(2)
    expect(core.seatOf('another-device')).toBe(1)
    expect(core.seatOf(token(1))).toBeNull()
  })

  it('makes the first online player the host', () => {
    const { core } = lobby(3)
    expect(snapshot(core.disconnect(0, T0), 1).host).toBe(1)
    const back = core.join(token(0), who(0), T0)
    expect(snapshot(back.out, 1).host).toBe(0)
  })

  it('starts only for the host with two online, without the absent', () => {
    const { core, rng } = lobby(3)
    expect(core.handle(1, { t: 'start' }, T0, rng)).toEqual([])
    core.disconnect(1, T0)
    core.disconnect(2, T0)
    expect(errors(core.handle(0, { t: 'start' }, T0, rng))).toEqual(['alone'])
    core.join(token(2), who(2), T0)
    const later = T0 + AWAY_MS
    const out = core.handle(0, { t: 'start' }, later, rng)
    expect(data(core).seats.map((s) => s.profile.nick)).toEqual(['P0', 'P2'])
    expect(snapshot(out, 1)).toMatchObject({ phase: 'play', you: 1, deadline: later + STEP_MS.draw })
  })

  it('keeps the seat of a player who is away for a moment', () => {
    const { core, rng } = lobby(3)
    core.disconnect(0, T0)
    core.handle(1, { t: 'start' }, T0 + 5000, rng)
    expect(data(core).seats).toHaveLength(3)
    expect(data(core).match!.players).toBe(3)
  })

  it('forgets a refusal when that friend comes after all or is called again', () => {
    const { core } = lobby(1)
    core.setDeclined('P1', T0)
    core.setDeclined('Інший', T0)
    core.join(token(1), who(1), T0)
    expect(data(core).declined).toEqual(['Інший'])
    core.clearDeclined('Інший', T0)
    expect(data(core).declined).toEqual([])
  })

  it('lets a player leave before the start only', () => {
    const { core, rng } = lobby(3)
    core.handle(1, { t: 'leave' }, T0, rng)
    expect(data(core).seats).toHaveLength(2)
    const game = started(3)
    game.core.handle(1, { t: 'leave' }, T0, game.rng)
    expect(data(game.core).seats).toHaveLength(3)
  })
})

describe('playing', () => {
  it('moves on when all are ready, or when the time and grace are over', () => {
    const { core, rng } = started(3)
    done(core, 0)
    done(core, 1)
    expect(data(core).match!.step).toBe(0)
    const out = done(core, 2)
    expect(data(core).match!.step).toBe(1)
    expect(snapshot(out, 0).task).toMatchObject({ step: 1, kind: 'draw', steps: 4, draft: null })
    const end = data(core).deadline!
    expect(core.nextAlarm()).toBe(end + GRACE_MS)
    core.alarm(end, rng)
    expect(data(core).match!.step).toBe(1)
    core.alarm(end + GRACE_MS, rng)
    expect(data(core).match!.step).toBe(2)
  })

  it('tells who is ready, and lets them take it back', () => {
    const { core } = started(3)
    expect(snapshot(done(core, 0), 1).players.map((p) => p.ready)).toEqual([true, false, false])
    expect(snapshot(done(core, 0, false), 1).players[0].ready).toBe(false)
    expect(done(core, 0, false)).toEqual([]) // a draft is nobody else's business
  })

  it('gives back the draft after a reconnect', () => {
    const { core } = started(3)
    done(core, 0, false, 'пів фрази')
    core.disconnect(0, T0 + 2)
    const back = core.join(token(0), who(0), T0 + 3)
    expect(snapshot(back.out, 0).task!.draft).toBe('пів фрази')
  })

  it('sends a player only their own task and no Telegram id', () => {
    const { core } = started(3)
    const sent: PhoneOut[] = []
    for (let i = 0; i < 3; i++) sent.push(...done(core, i, true, `таємниця-${i}`))
    const seen = JSON.stringify(messages(sent, 0))
    expect(seen).toContain(`таємниця-${2}`)
    expect(seen).not.toContain('таємниця-1')
    expect(JSON.stringify(sent)).not.toMatch(/700\d|token-secret/)
  })
})

describe('the reveal', () => {
  it('shows one entry per «next», then the next chain, then nothing', () => {
    const { core, rng } = started(3)
    const out = toReveal(core)
    expect(snapshot(out, 2).reveal).toEqual({ chain: 0, chains: 3, count: 1, length: 4, takeoverIn: TAKEOVER_MS })
    expect(entries(out, 2).map((e) => [e.chain, e.index])).toEqual([[0, 0]])
    expect(core.handle(1, next(core), T0, rng)).toEqual([])
    const shown: [number, number][] = [[0, 0]]
    for (let i = 0; i < 20; i++) shown.push(...entries(core.handle(0, next(core), T0, rng), 1).map((e): [number, number] => [e.chain, e.index]))
    expect(shown).toHaveLength(12)
    expect(shown.at(-1)).toEqual([2, 3])
  })

  it('lets the others turn when the host does not', () => {
    const { core, rng } = started(3)
    toReveal(core)
    const at = data(core).reveal!.at
    expect(core.handle(1, next(core), at + TAKEOVER_MS - 1, rng)).toEqual([])
    expect(entries(core.handle(1, next(core), at + TAKEOVER_MS, rng), 0)).toHaveLength(1)
    // The turn starts the wait anew.
    expect(core.handle(2, next(core), at + TAKEOVER_MS + 1, rng)).toEqual([])
  })

  it('turns one page for two taps on the same one', () => {
    const { core, rng } = started(3)
    toReveal(core)
    const tap = next(core)
    core.handle(0, tap, T0, rng)
    expect(core.handle(0, tap, T0, rng)).toEqual([])
    expect(data(core).reveal!.count).toBe(2)
  })

  it('replays the current chain to someone who returns', () => {
    const { core, rng } = started(3)
    toReveal(core)
    core.handle(0, next(core), T0, rng)
    core.disconnect(1, T0)
    expect(entries(core.join(token(1), who(1), T0).out, 1).map((e) => e.index)).toEqual([0, 1])
  })

  it('is reached with one of two gone, and the other turns the pages', () => {
    const { core, rng } = started(2)
    core.disconnect(0, T0)
    while (data(core).phase === 'play') core.alarm(core.nextAlarm(), rng)
    expect(data(core).phase).toBe('reveal')
    expect(entries(core.handle(1, next(core), T0, rng), 1)).toHaveLength(1)
  })

  it('goes back to the lobby and does not repeat phrases', () => {
    const { core, rng } = started(2)
    toReveal(core)
    expect(core.handle(0, { t: 'again' }, T0, rng)).toEqual([])
    for (let i = 0; i < 20; i++) core.handle(0, next(core), T0, rng)
    const out = core.handle(0, { t: 'again' }, T0, rng)
    expect(snapshot(out, 1)).toMatchObject({ phase: 'lobby', task: null, reveal: null, deadline: null })
    core.handle(0, { t: 'start' }, T0, rng)
    expect(new Set(data(core).used).size).toBe(12)
  })
})

describe('the room', () => {
  it('lives an hour unstarted, finished or abandoned', () => {
    const fresh = PhoneRoomCore.create('ABC234', T0)
    expect(fresh.nextAlarm()).toBe(T0 + EXPIRY_MS)
    expect(fresh.expired(T0 + EXPIRY_MS)).toBe(true)
    const { core, rng } = started(2)
    expect(core.expired(T0 + 10 * EXPIRY_MS)).toBe(false)
    let now = T0
    while (data(core).phase === 'play') core.alarm((now = core.nextAlarm()), rng)
    expect(core.nextAlarm()).toBe(now + EXPIRY_MS)
  })

  it('reports to the hub who plays and whether there is room', () => {
    const { core } = lobby(2)
    expect(core.report()).toEqual({ code: 'ABC234', status: 'waiting', full: false, players: [{ id: 7000, ...who(0) }, { id: 7001, ...who(1) }] })
    expect(lobby(8).core.report().full).toBe(true)
    expect(started(2).core.report().status).toBe('playing')
  })

  it('remembers who declined while waiting', () => {
    const { core } = lobby(1)
    core.setDeclined('Богдан', T0)
    expect(snapshot(core.setDeclined('Богдан', T0), 0).declined).toEqual(['Богдан'])
  })

  it('splits drawings out of the stored data and puts them back', () => {
    const { core } = started(3)
    for (let i = 0; i < 3; i++) done(core, i)
    done(core, 0)
    done(core, 1)
    done(core, 2)
    done(core, 1, false, 'x')
    const whole = structuredClone(data(core))
    const parts = detach(whole)
    expect(parts.drawings.size).toBe(3)
    expect(JSON.stringify(parts.data)).not.toContain('stroke')
    expect(attach(parts.data, parts.drawings)).toEqual(whole)
    const drawing = started(2)
    done(drawing.core, 0, false)
    expect([...detach(data(drawing.core)).drawings.keys()]).toEqual(['d:p:0'])
  })
})
