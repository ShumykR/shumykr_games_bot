/** Runtime validation of what a player of the submarines sends. Returns a clean copy, or null. */
import { COLS, isSea, ROWS, col, row } from '../sub/sea'
import { SYSTEMS, type Act, type Cell, type Heading, type Move, type Order, type System } from '../sub/types'
import type { Signal, SubClientMsg } from './subProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

type Json = Record<string, unknown>
const SIGNALS: readonly Signal[] = ['fire', 'quiet', 'up', 'there']
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null
const below = (v: unknown, limit: number): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < limit
const isHeading = (v: unknown): v is Heading => below(v, 4)
const isTurn = (v: unknown): v is number => below(v, 1e6)
const isCell = (v: unknown): v is Cell => below(v, COLS * ROWS) && isSea(col(v), row(v))
const system = (v: unknown): System | null => (SYSTEMS.includes(v as System) ? (v as System) : null)

function move(v: unknown): Move | null {
  if (!isObject(v)) return null
  if (v.t === 'surface') return { t: 'surface' }
  return (v.t === 'course' || v.t === 'silent') && isHeading(v.heading) ? { t: v.t, heading: v.heading } : null
}

function act(v: unknown): Act | null {
  if (!isObject(v)) return null
  if (v.t === 'torpedo') return isCell(v.cell) ? { t: 'torpedo', cell: v.cell } : null
  return v.t === 'sonar' && (v.axis === 'row' || v.axis === 'col') ? { t: 'sonar', axis: v.axis } : null
}

/** A part that makes no sense counts as not chosen. */
const order = (v: Json): Order => ({ move: move(v.move), act: act(v.act), charge: system(v.charge), valve: system(v.valve) })

export function parseSubMsg(raw: unknown): SubClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      // Launch data only adds to who the player is, so a strange one is dropped, not refused.
      const tg = typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg }
    }
    case 'board':
      return msg.side === 0 || msg.side === 1 ? { t: 'board', side: msg.side } : null
    case 'swap':
      return below(msg.with, 8) ? { t: 'swap', with: msg.with } : null
    case 'place':
      return isCell(msg.cell) ? { t: 'place', cell: msg.cell } : null
    case 'put':
      return isTurn(msg.turn) && isObject(msg.order) && typeof msg.ready === 'boolean' ? { t: 'put', turn: msg.turn, order: order(msg.order), ready: msg.ready } : null
    case 'trace': {
      const [c, r] = Array.isArray(msg.at) && msg.at.length === 2 ? (msg.at as unknown[]) : []
      return isTurn(msg.turn) && below(c, COLS) && below(r, ROWS) ? { t: 'trace', turn: msg.turn, at: [c, r] } : null
    }
    case 'mark':
      return isTurn(msg.turn) && (msg.cell === null || isCell(msg.cell)) ? { t: 'mark', turn: msg.turn, cell: msg.cell } : null
    case 'signal': {
      const signal = msg.signal as Signal
      if (!SIGNALS.includes(signal)) return null
      if (signal !== 'there') return { t: 'signal', signal }
      return isHeading(msg.heading) ? { t: 'signal', signal, heading: msg.heading } : null
    }
    case 'start':
    case 'leave':
    case 'again':
      return { t: msg.t }
    default:
      return null
  }
}
