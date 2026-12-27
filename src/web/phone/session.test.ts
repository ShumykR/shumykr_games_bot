import { describe, expect, it } from 'vitest'
import type { PhoneSnapshot } from '../../shared/phoneProtocol'
import { FakePlatform } from '../session/testPlatform'
import { PhoneSession, type PhoneState } from './session'

const hello = { token: 'token-secret', profile: { nick: 'Анна', avatar: 1 } }
const room = (over: Partial<PhoneSnapshot> = {}): PhoneSnapshot => ({
  code: 'ABC234', phase: 'play', you: 0, host: 0, players: [], reveal: null, deadline: 50_000, now: 5_000,
  task: { step: 0, steps: 4, kind: 'write', chain: 0, prompt: null, draft: null },
  ...over,
})
const entry = (chain: number, index: number) => ({ t: 'entry', chain, index, entry: { by: 0, kind: 'write', value: `${chain}.${index}` } })

function start() {
  const platform = new FakePlatform()
  const session = new PhoneSession('ws://x', hello, platform)
  let state!: PhoneState
  session.watch((s) => (state = s))
  session.start()
  platform.socket.open()
  return { platform, session, state: () => state }
}
function reconnect(platform: FakePlatform) {
  platform.emit('offline')
  platform.emit('online')
  platform.socket.open()
}

describe('the session', () => {
  it('says hello and keeps the clock by the time of this device', () => {
    const { platform, state } = start()
    expect(platform.socket.sent).toEqual([{ t: 'hello', ...hello }])
    platform.clock = 1000
    platform.socket.receive({ t: 'room', room: room() })
    expect(state().endsAt).toBe(46_000)
    expect(state().connection).toBe('ok')
  })

  it('sends the last work again after a reconnect, for the same step only', () => {
    const { platform, session } = start()
    platform.socket.receive({ t: 'room', room: room() })
    session.put('раз', false)
    session.put('два', true)
    reconnect(platform)
    expect(platform.socket.sent).toHaveLength(1)
    platform.socket.receive({ t: 'room', room: room() })
    expect(platform.socket.sent[1]).toEqual({ t: 'put', step: 0, value: 'два', ready: true })
    platform.socket.receive({ t: 'room', room: room() })
    expect(platform.socket.sent).toHaveLength(2)
    reconnect(platform)
    platform.socket.receive({ t: 'room', room: room({ task: { step: 1, steps: 4, kind: 'draw', chain: 1, prompt: 'x', draft: null } }) })
    expect(platform.socket.sent).toHaveLength(1)
  })

  it('sends the work again after a look elsewhere replaced the socket', () => {
    const { platform, session } = start()
    platform.socket.receive({ t: 'room', room: room() })
    session.put('раз', true)
    platform.emit('hidden')
    platform.clock = 60_000
    platform.emit('visible')
    platform.socket.open()
    session.put('два', true)
    expect(platform.socket.sent).toHaveLength(1) // only «hello» until the server has answered
    platform.socket.receive({ t: 'room', room: room() })
    expect(platform.socket.sent[1]).toEqual({ t: 'put', step: 0, value: 'два', ready: true })
  })

  it('keeps the chains already shown, until the next match', () => {
    const { platform, state } = start()
    const reveal = room({ phase: 'reveal', task: null, deadline: null })
    platform.socket.receive({ t: 'room', room: reveal })
    platform.socket.receive(entry(0, 0))
    platform.socket.receive(entry(0, 1))
    platform.socket.receive(entry(1, 0))
    expect(state().album.map((c) => c.map((e) => e.value))).toEqual([['0.0', '0.1'], ['1.0']])
    platform.socket.receive({ t: 'room', room: room({ phase: 'lobby', task: null, deadline: null }) })
    expect(state().album).toEqual([])
  })

  it('collects the opened entries of the current chain', () => {
    const { platform, state } = start()
    platform.socket.receive(entry(0, 0))
    platform.socket.receive(entry(0, 1))
    expect(state().entries.map((e) => e.value)).toEqual(['0.0', '0.1'])
    platform.socket.receive(entry(1, 0))
    expect(state().entries.map((e) => e.value)).toEqual(['1.0'])
    platform.socket.receive({ t: 'room', room: room({ phase: 'lobby', task: null }) })
    expect(state().entries).toEqual([])
  })

  it('stops for good when there is no seat', () => {
    const { platform, state } = start()
    platform.socket.receive({ t: 'error', code: 'started' })
    expect(state().fatal).toBe('started')
    expect(platform.socket.closed).toBe(true)
  })
})
