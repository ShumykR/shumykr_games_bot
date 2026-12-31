/** Runtime validation of what a rider sends. Returns a clean copy, or null. */
import type { Pull } from '../bear/ride'
import type { BearClientMsg } from './bearProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

const LIMIT = 1.2
/** Undefined if it is neither a number nor «let go». */
const pull = (v: unknown): Pull | undefined => (v === null ? null : typeof v === 'number' && Number.isFinite(v) ? Math.max(-LIMIT, Math.min(LIMIT, v)) : undefined)

export function parseBearMsg(raw: unknown): BearClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      const tg = typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg }
    }
    case 'pull': {
      const own = (typeof msg.pull === 'object' && msg.pull !== null ? msg.pull : {}) as Record<string, unknown>
      const [foot, hand, body] = [pull(own.foot), pull(own.hand), pull(own.body)]
      if (!Number.isSafeInteger(msg.n) || (msg.n as number) < 0 || foot === undefined || hand === undefined || body === undefined) return null
      return { t: 'pull', n: msg.n as number, pull: { foot, hand, body } }
    }
    case 'swap':
      return typeof msg.on === 'boolean' ? { t: 'swap', on: msg.on } : null
    case 'split':
      return msg.split === 'halves' || msg.split === 'roles' || msg.split === 'both' ? { t: 'split', split: msg.split } : null
    case 'start':
    case 'leave':
    case 'again':
    case 'bell':
      return { t: msg.t }
    default:
      return null
  }
}
