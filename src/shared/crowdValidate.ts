/** Runtime validation of what a player of the crowd sends. Returns a clean copy, or null. */
import { GUESTS } from '../crowd/fair'
import { LONG, PLACES, WIDE } from '../crowd/field'
import { FILL, type CrowdClientMsg } from './crowdProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

const within = (v: unknown, most: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : null)
const count = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below

export function parseCrowdMsg(raw: unknown): CrowdClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      const tg = typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg }
    }
    case 'go': {
      if (!Array.isArray(msg.to) || typeof msg.run !== 'boolean') return null
      const [x, y] = [within(msg.to[0], WIDE), within(msg.to[1], LONG)]
      return x === null || y === null ? null : { t: 'go', to: [x, y], run: msg.run }
    }
    case 'expose':
      return count(msg.guest, GUESTS) ? { t: 'expose', guest: msg.guest } : null
    case 'ring': {
      const place = PLACES.find((p) => p.id === msg.place)
      return place ? { t: 'ring', place: place.id } : null
    }
    case 'bots':
      return count(msg.n, FILL) ? { t: 'bots', n: msg.n } : null
    case 'start':
    case 'leave':
    case 'again':
    case 'next':
      return { t: msg.t }
    default:
      return null
  }
}
