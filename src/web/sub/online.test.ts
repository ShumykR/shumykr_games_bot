import { describe, expect, it } from 'vitest'
import type { SubSnapshot } from '../../shared/subProtocol'
import { createGame, NO_ORDER, viewFor } from '../../sub/rules'
import { cellAt } from '../../sub/sea'
import type { SubEvent, SubView } from '../../sub/types'
import { FakePlatform } from '../session/testPlatform'
import { OnlineSub, type OnlineState } from './online'

const hello = { token: 'token-secret', profile: { nick: 'Анна', avatar: 1 } }
const view = (over: Partial<SubView> = {}): SubView => ({ ...viewFor(createGame([cellAt(5, 7), cellAt(1, 8)]), 0), ...over })
const crew = (turn: number) => ({ turn, order: NO_ORDER, duty: { helm: 0, torpedo: 0, charge: 0, sonar: 0, trace: 0, valve: 0 }, ready: [], trace: [6, 7] as [number, number], marks: [] })
const room = (phase: SubSnapshot['phase'], turn = 1, over: Partial<SubSnapshot> = {}): SubSnapshot => ({
  code: 'ABC234', phase, you: 0, host: 0, players: [], start: null, view: phase === 'play' ? view({ turn }) : null, crew: phase === 'play' ? crew(turn) : null, deadline: phase === 'lobby' ? null : 50_000, now: 5_000,
  ...over,
})
const events: SubEvent[] = [{ t: 'moved', by: 1, heard: { t: 'silent' } }]

function start() {
  const platform = new FakePlatform()
  const session = new OnlineSub('ws://x', hello, platform)
  let state!: OnlineState
  session.watch((s) => (state = s))
  session.start()
  platform.socket.open()
  const get = (r: SubSnapshot, e?: SubEvent[]) => platform.socket.receive({ t: 'room', room: r, ...(e ? { events: e } : {}) })
  return { platform, session, get, state: () => state }
}

describe('a room of the submarines on the phone', () => {
  it('keeps the events of a turn until the next one', () => {
    const t = start()
    t.platform.clock = 1000
    t.get(room('play', 1))
    expect(t.state()).toMatchObject({ endsAt: 46_000, round: 1, watched: true, match: { events: [] } })
    t.get(room('play', 2), events)
    t.get(room('play', 2)) // Somebody came or went.
    expect(t.state().match!.events).toEqual(events)
    t.get(room('play', 3)) // The turn passed while the phone was away.
    expect(t.state().match!.events).toEqual([])
  })

  it('takes the news of the crew for the present turn only', () => {
    const t = start()
    t.get(room('play', 2))
    t.platform.socket.receive({ t: 'crew', crew: { ...crew(2), ready: [0] } })
    t.platform.socket.receive({ t: 'crew', crew: { ...crew(1), ready: [] } })
    expect(t.state().room!.crew!.ready).toEqual([0])
  })

  it('keeps the finished match when the lobby opens again, until the next one', () => {
    const t = start()
    t.get(room('play', 1))
    t.get(room('over', 1, { view: view({ over: { winner: 0 } }) }), events)
    expect(t.state().match!.events).toEqual(events)
    t.get(room('lobby'))
    expect(t.state()).toMatchObject({ round: 1, match: { view: { over: { winner: 0 } } } })
    t.get(room('place'))
    expect(t.state()).toMatchObject({ round: 2, match: null })
  })

  it('knows a match that was over before the player came', () => {
    const t = start()
    t.get(room('over', 9, { view: view({ over: { winner: 1 } }) }))
    expect(t.state()).toMatchObject({ watched: false, match: { view: { over: { winner: 1 } } } })
  })

  it('sends the last decision again after a reconnect, for the same turn only', () => {
    const t = start()
    t.get(room('play', 1))
    const put = { t: 'put' as const, turn: 1, order: NO_ORDER, ready: true }
    t.session.send(put)
    const again = () => {
      t.platform.emit('offline')
      t.platform.emit('online')
      t.platform.socket.open()
    }
    again()
    expect(t.platform.socket.sent).toHaveLength(1)
    t.get(room('play', 1))
    expect(t.platform.socket.sent[1]).toEqual(put)
    again()
    t.get(room('play', 2))
    expect(t.platform.socket.sent).toHaveLength(1)
  })

  it('says when the crews are uneven, and stops for good without a seat', () => {
    const t = start()
    t.get(room('lobby'))
    t.platform.socket.receive({ t: 'error', code: 'crews' })
    expect(t.state()).toMatchObject({ uneven: true, fatal: null })
    t.platform.socket.receive({ t: 'error', code: 'started' })
    expect(t.state().fatal).toBe('started')
    expect(t.platform.socket.closed).toBe(true)
  })
})
