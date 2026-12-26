/** Runtime validation of what a player of the broken phone sends. Returns a clean copy, or null. */
import { parseDrawing } from '../phone/draw'
import { TEXT_MAX, type Value } from '../phone/types'
import { MAX_PHONE_MESSAGE_BYTES, type PhoneClientMsg } from './phoneProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

const value = (v: unknown): Value | null => (typeof v === 'string' ? v.trim().slice(0, TEXT_MAX).trim() : parseDrawing(v))

export function parsePhoneMsg(raw: unknown): PhoneClientMsg | null {
  const msg = parseObject(raw, MAX_PHONE_MESSAGE_BYTES)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      // Launch data only adds to who the player is, so a strange one is dropped, not refused.
      const tg = typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg }
    }
    case 'put': {
      const made = value(msg.value)
      const { step, ready } = msg
      if (made === null || !Number.isSafeInteger(step) || (step as number) < 0 || typeof ready !== 'boolean') return null
      return { t: 'put', step: step as number, value: made, ready }
    }
    case 'next': {
      const { chain, count } = msg
      if (![chain, count].every((n) => Number.isSafeInteger(n) && (n as number) >= 0)) return null
      return { t: 'next', chain: chain as number, count: count as number }
    }
    case 'start':
    case 'leave':
    case 'again':
      return { t: msg.t }
    default:
      return null
  }
}
