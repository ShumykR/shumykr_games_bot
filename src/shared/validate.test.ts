import { describe, expect, it } from 'vitest'
import { MAX_MESSAGE_BYTES, parseClientMsg, parseCreateRoom, parseQueueHello } from './validate'

const profile = { nick: 'Ann', avatar: 0 }
const parse = (value: unknown) => parseClientMsg(JSON.stringify(value))
const action = (a: unknown) => parse({ t: 'action', version: 1, action: a })

describe('client messages', () => {
  it('accepts every well-formed message and drops unknown fields', () => {
    expect(parse({ t: 'hello', token: 'abcdefgh', profile: { nick: '  Ann ', avatar: 11 }, extra: 1 })).toEqual({
      t: 'hello',
      token: 'abcdefgh',
      profile: { nick: 'Ann', avatar: 11 },
    })
    for (const a of [
      { t: 'attack', from: 'a', to: 'b' },
      { t: 'card', card: 'mobilize' },
      { t: 'card', card: 'airborne', from: 'a', target: 'b' },
      { t: 'endAttack' },
      { t: 'maneuver', from: 'a', to: 'b', count: 2 },
      { t: 'skipManeuver' },
      { t: 'reinforce', placements: { a: 2, b: 0 } },
      { t: 'pickCard', index: 1 },
      { t: 'resign' },
    ]) {
      expect(action(a)).toEqual({ t: 'action', version: 1, action: a })
    }
    expect(parse({ t: 'emote', emote: 'gg' })).toEqual({ t: 'emote', emote: 'gg' })
    expect(parse({ t: 'rematch' })).toEqual({ t: 'rematch' })
  })

  it('rejects malformed input without throwing', () => {
    const bad: unknown[] = [
      null,
      1,
      'x',
      [],
      {},
      { t: 'nope' },
      { t: 'hello' },
      { t: 'hello', token: 'short', profile },
      { t: 'hello', token: 'x'.repeat(129), profile },
      { t: 'hello', token: 'abcdefgh', profile: { nick: '   ', avatar: 0 } },
      { t: 'hello', token: 'abcdefgh', profile: { nick: 'x'.repeat(17), avatar: 0 } },
      { t: 'hello', token: 'abcdefgh', profile: { nick: 'a', avatar: 12 } },
      { t: 'hello', token: 'abcdefgh', profile: { nick: 'a', avatar: 1.5 } },
      { t: 'action', action: { t: 'endAttack' } },
      { t: 'action', version: '1', action: { t: 'endAttack' } },
      { t: 'action', version: 1 },
      { t: 'action', version: 1, action: { t: 'fly' } },
      { t: 'action', version: 1, action: { t: 'attack', from: 'a' } },
      { t: 'action', version: 1, action: { t: 'card', card: 'nuke' } },
      { t: 'action', version: 1, action: { t: 'card', card: 'fortify', target: 5 } },
      { t: 'action', version: 1, action: { t: 'maneuver', from: 'a', to: 'b', count: '2' } },
      { t: 'action', version: 1, action: { t: 'reinforce', placements: [1] } },
      { t: 'action', version: 1, action: { t: 'reinforce', placements: { a: -1 } } },
      { t: 'action', version: 1, action: { t: 'reinforce', placements: { a: null } } },
      { t: 'action', version: 1, action: { t: 'pickCard', index: 0.5 } },
      { t: 'emote', emote: 'rude' },
    ]
    for (const value of bad) expect(parse(value), JSON.stringify(value)).toBeNull()
    for (const raw of ['', '{', 'undefined', new ArrayBuffer(4), undefined]) expect(parseClientMsg(raw)).toBeNull()
  })

  it('limits messages to 4 KB, counted in bytes', () => {
    const rematch = (pad: string) => JSON.stringify({ t: 'rematch', pad })
    const room = MAX_MESSAGE_BYTES - rematch('').length
    expect(MAX_MESSAGE_BYTES).toBe(4096)
    expect(parseClientMsg(rematch('x'.repeat(room)))).not.toBeNull()
    expect(parseClientMsg(rematch('x'.repeat(room + 1)))).toBeNull()
    expect(parseClientMsg(rematch('ї'.repeat(room / 2 + 1)))).toBeNull()
  })

  it('parses the queue hello and the create-room body', () => {
    expect(parseQueueHello(JSON.stringify({ token: 'abcdefgh' }))).toEqual({ token: 'abcdefgh' })
    expect(parseQueueHello('{}')).toBeNull()
    expect(parseCreateRoom(JSON.stringify({ mapId: 'ukraine' }), ['ukraine'])).toEqual({ mapId: 'ukraine' })
    expect(parseCreateRoom(JSON.stringify({ mapId: 'mars' }), ['ukraine'])).toBeNull()
    expect(parseCreateRoom('nope', ['ukraine'])).toBeNull()
  })
})
