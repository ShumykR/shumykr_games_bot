import { describe, expect, it } from 'vitest'
import { MAX_PHONE_MESSAGE_BYTES } from './phoneProtocol'
import { parsePhoneMsg } from './phoneValidate'

const parse = (msg: unknown) => parsePhoneMsg(JSON.stringify(msg))
const hello = { t: 'hello', token: 'abcdefgh', profile: { nick: 'Анна', avatar: 1 } }

describe('messages of the broken phone', () => {
  it('round-trip', () => {
    for (const msg of [hello, { ...hello, tg: 'x=1' }, { t: 'start' }, { t: 'leave' }, { t: 'next', chain: 1, count: 2 }, { t: 'again' }]) expect(parse(msg)).toEqual(msg)
    const put = { t: 'put', step: 2, value: [{ t: 'clear' }], ready: true }
    expect(parse(put)).toEqual(put)
  })

  it('trim and cut a phrase', () => {
    expect(parse({ t: 'put', step: 0, value: `  ${'я'.repeat(120)} `, ready: false })).toEqual({ t: 'put', step: 0, value: 'я'.repeat(100), ready: false })
  })

  it('carry a large drawing but not a huge one', () => {
    const value = Array.from({ length: 25 }, () => ({ t: 'stroke', c: 0, w: 0, p: Array(1000).fill(800) }))
    expect(parse({ t: 'put', step: 1, value, ready: true })).not.toBeNull()
    expect(parsePhoneMsg(' '.repeat(MAX_PHONE_MESSAGE_BYTES + 1))).toBeNull()
  })

  it('are refused when bad', () => {
    for (const msg of [
      { t: 'put', step: -1, value: 'x', ready: true },
      { t: 'put', step: 0, value: 'x', ready: 1 },
      { t: 'put', step: 0, value: 5, ready: true },
      { t: 'put', step: 0, value: [{ t: 'spray' }], ready: true },
      { ...hello, token: 'short' },
      { t: 'action' },
      { t: 'next' },
      { t: 'next', chain: -1, count: 1 },
    ])
      expect(parse(msg)).toBeNull()
    expect(parsePhoneMsg('nonsense')).toBeNull()
  })
})
