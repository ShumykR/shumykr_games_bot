import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameEvent, GameView } from '../../engine/types'
import type { RoomSnapshot, ServerMsg } from '../../shared/protocol'
import { OnlineSession } from './online'
import { FakePlatform } from './testPlatform'
import type { SessionUpdate } from './types'

const view = { phase: 'attack' } as GameView
const snapshot = (over: Partial<RoomSnapshot> = {}): RoomSnapshot => ({
  code: 'ABC234',
  mapId: 'ukraine',
  status: 'playing',
  seat: 0,
  players: [null, null],
  rematch: [false, false],
  view,
  version: 1,
  deadline: 90_000,
  now: 5_000,
  ...over,
})
const room = (over: Partial<RoomSnapshot> = {}, events: GameEvent[] = []): ServerMsg => ({ t: 'room', room: snapshot(over), events })
const attack = (player: 0 | 1, success: boolean): GameEvent => ({ t: 'attack', player, from: 'a', to: 'b', attack: [6], defense: [1], success, moved: 1, airborne: false })

const hello = { token: 'token-123456', profile: { nick: 'Кіт', avatar: 0 } }

function start(platform = new FakePlatform()) {
  const session = new OnlineSession('ws://x/api/rooms/ABC234/ws', hello, platform)
  const updates: SessionUpdate[] = []
  session.subscribe((u) => updates.push(u))
  session.start()
  return { platform, session, updates, last: () => updates[updates.length - 1] }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('OnlineSession', () => {
  it('says hello on open and publishes the room with the server clock offset', () => {
    const { platform, last } = start()
    platform.socket.open()
    expect(platform.socket.sent).toEqual([{ t: 'hello', ...hello }])
    platform.clock = 1_000
    platform.socket.receive(room())
    expect(last().connection).toBe('ok')
    expect(last().clockOffset).toBe(4_000)
  })

  it('sends one action at a time, until the next version arrives', () => {
    const { platform, session, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    session.act({ t: 'endAttack' })
    session.act({ t: 'endAttack' })
    expect(platform.socket.sent.slice(1)).toEqual([{ t: 'action', version: 1, action: { t: 'endAttack' } }])
    expect(last().busy).toBe(true)
    platform.socket.receive(room()) // presence only: same version
    expect(last().busy).toBe(true)
    platform.socket.receive(room({ version: 2 }))
    expect(last().busy).toBe(false)
  })

  it.each(['stale', 'illegal'] as const)('keeps the snapshot and unlocks after %s', (code) => {
    const { platform, session, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    session.act({ t: 'endAttack' })
    platform.socket.receive({ t: 'error', code })
    expect(last().busy).toBe(false)
    expect(last().room.version).toBe(1)
    expect(last().error).toBe(code === 'illegal' ? 'illegal' : undefined)
  })

  it('sends a resignation again if the opponent moved in the meantime', () => {
    const { platform, session } = start()
    platform.socket.open()
    platform.socket.receive(room())
    session.act({ t: 'resign' })
    platform.socket.receive(room({ version: 2 }))
    platform.socket.receive({ t: 'error', code: 'stale' })
    expect(platform.socket.sent[platform.socket.sent.length - 1]).toEqual({ t: 'action', version: 2, action: { t: 'resign' } })
  })

  it('reconnects with backoff from 0.5 s up to 5 s', () => {
    const { platform, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    for (const delay of [500, 1000, 2000, 4000, 5000, 5000]) {
      const count = platform.sockets.length
      platform.socket.drop(1006)
      expect(last().connection).toBe('reconnecting')
      vi.advanceTimersByTime(delay - 1)
      expect(platform.sockets.length).toBe(count)
      vi.advanceTimersByTime(1)
      expect(platform.sockets.length).toBe(count + 1)
    }
  })

  it('reconnects at once when the network returns, and waits while there is none', () => {
    const { platform, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    platform.online = false
    platform.emit('offline')
    expect(last().connection).toBe('reconnecting')
    vi.advanceTimersByTime(30_000)
    expect(platform.sockets.length).toBe(1)
    platform.online = true
    platform.emit('online')
    expect(platform.sockets.length).toBe(2)
    platform.socket.open()
    platform.socket.receive(room({ version: 3 }))
    expect(last().connection).toBe('ok')
    expect(last().room.version).toBe(3)
  })

  it('takes a fresh socket after the phone has slept', () => {
    const { platform } = start()
    platform.socket.open()
    platform.socket.receive(room())
    platform.emit('hidden')
    platform.clock += 60_000
    platform.emit('visible')
    expect(platform.sockets.length).toBe(2)
  })

  it('takes actions again if the phone slept while one was unanswered', () => {
    const { platform, session, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    session.act({ t: 'endAttack' })
    platform.emit('hidden')
    platform.clock += 6_000
    platform.emit('visible')
    platform.socket.open()
    platform.socket.receive(room()) // the action never arrived: same version
    expect(last().busy).toBe(false)
    session.act({ t: 'endAttack' })
    expect(platform.socket.sent.at(-1)).toEqual({ t: 'action', version: 1, action: { t: 'endAttack' } })
  })

  it('takes a fresh socket when an action stays unanswered, and only then', () => {
    const { platform, session, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    session.act({ t: 'endAttack' })
    platform.socket.receive(room({ version: 2 }))
    const first = platform.socket
    vi.advanceTimersByTime(10_000)
    expect(platform.socket).toBe(first)

    session.act({ t: 'skipManeuver' })
    vi.advanceTimersByTime(4_000)
    expect(platform.socket).not.toBe(first)
    platform.socket.open()
    platform.socket.receive(room({ version: 2 }))
    expect(last().busy).toBe(false)
    session.act({ t: 'skipManeuver' })
    expect(platform.socket.sent.at(-1)).toEqual({ t: 'action', version: 2, action: { t: 'skipManeuver' } })

    const second = platform.socket
    session.leave()
    vi.advanceTimersByTime(10_000)
    expect(platform.socket).toBe(second)
  })

  it('keeps the socket after a brief switch away', () => {
    const { platform } = start()
    platform.socket.open()
    platform.socket.receive(room())
    platform.emit('hidden')
    platform.clock += 1_000
    platform.emit('visible')
    expect(platform.sockets.length).toBe(1)
  })

  it.each([
    [4000, 'replaced'],
    [4001, 'full'],
    [4004, 'not_found'],
  ] as const)('does not reconnect after close code %i', (code, fatal) => {
    const { platform, session } = start()
    platform.socket.open()
    platform.socket.drop(code)
    vi.advanceTimersByTime(60_000)
    platform.emit('online')
    platform.emit('visible')
    expect(platform.sockets.length).toBe(1)
    expect(session.state.fatal).toBe(fatal)
  })

  it('can take the seat back after being replaced', () => {
    const { platform, session } = start()
    platform.socket.open()
    platform.socket.receive({ t: 'error', code: 'replaced' })
    session.start()
    expect(session.state.fatal).toBeNull()
    expect(platform.sockets.length).toBe(2)
  })

  it('counts attacks, and remembers the count across a reload', () => {
    const first = start()
    first.platform.socket.open()
    first.platform.socket.receive(room())
    first.platform.socket.receive(room({ version: 2 }, [attack(0, true)]))
    first.platform.socket.receive(room({ version: 3 }, [attack(0, false)]))
    expect(first.last().tallies).toEqual([{ won: 1, total: 2 }, { won: 0, total: 0 }])
    expect(first.last().partial).toBe(false)

    const again = start(new FakePlatform(first.platform.stored))
    again.platform.socket.open()
    again.platform.socket.receive(room({ version: 3 }))
    expect(again.last().tallies[0]).toEqual({ won: 1, total: 2 })
    expect(again.last().partial).toBe(false)
    again.platform.socket.receive(room({ version: 6 }))
    expect(again.last().partial).toBe(true)
  })

  it('starts counting anew after a rematch', () => {
    const { platform, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    platform.socket.receive(room({ version: 2, status: 'over' }, [attack(1, true)]))
    platform.socket.receive(room({ version: 3 }))
    expect(last().tallies[1]).toEqual({ won: 0, total: 0 })
    expect(last().partial).toBe(false)
  })

  it('passes emotes on, and closes for good on leave', () => {
    const { platform, session, last } = start()
    platform.socket.open()
    platform.socket.receive(room())
    platform.socket.receive({ t: 'emote', from: 1, emote: 'wow' })
    expect(last().emote).toMatchObject({ from: 1, emote: 'wow' })
    session.leave()
    vi.advanceTimersByTime(60_000)
    expect(platform.sockets.length).toBe(1)
    expect(platform.socket.closed).toBe(true)
  })
})
