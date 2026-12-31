/** Runtime validation of what a player of the railway sends. Returns a clean copy, or null. */
import { ROADS, TOWNS, type TownId } from '../rail/field'
import { TOOLS } from '../rail/ride'
import type { RailClientMsg } from './railProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

const isCell = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000

export function parseRailMsg(raw: unknown): RailClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      const tg = typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg, ...(Number.isSafeInteger(msg.v) ? { v: msg.v as number } : {}) }
    }
    case 'touch':
    case 'draw':
      if (!Number.isSafeInteger(msg.n) || (msg.n as number) < 0 || !isCell(msg.x) || !isCell(msg.y)) return null
      return { t: msg.t, n: msg.n as number, x: msg.x, y: msg.y }
    case 'set':
      return { t: 'set', ...(typeof msg.helper === 'boolean' ? { helper: msg.helper } : {}), ...(typeof msg.fast === 'boolean' ? { fast: msg.fast } : {}), ...(ROADS.lviv.some((r) => r === msg.road) ? { road: msg.road as TownId } : {}) }
    case 'vote': {
      const tool = TOOLS.find((t) => t === msg.tool)
      const road = (Object.keys(TOWNS) as TownId[]).find((r) => r === msg.road)
      return tool || road ? { t: 'vote', ...(tool ? { tool } : {}), ...(road ? { road } : {}) } : null
    }
    case 'start':
    case 'leave':
    case 'again':
      return { t: msg.t }
    default:
      return null
  }
}
