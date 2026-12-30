/** Runtime validation of everything a client sends. Returns a clean copy, or null. */
import { CARD_TYPES, type Action, type CardType, type MapId } from '../engine'
import type { ClientMsg, Emote, OwnProfile, QueueHello } from './protocol'

export const MAX_MESSAGE_BYTES = 8192

const EMOTES: readonly Emote[] = ['hi', 'gg', 'wow', 'think', 'laugh', 'cry']
const NICK_MAX = 16
const AVATARS = 12
const TOKEN_MIN = 8
const TOKEN_MAX = 128
export const LAUNCH_DATA_MAX = 6000

type Json = Record<string, unknown>

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === 'string'
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
export const isToken = (v: unknown): v is string => isString(v) && v.length >= TOKEN_MIN && v.length <= TOKEN_MAX

export function parseObject(raw: unknown, limit = MAX_MESSAGE_BYTES): Json | null {
  if (!isString(raw) || raw.length > limit || new TextEncoder().encode(raw).length > limit) return null
  try {
    const value: unknown = JSON.parse(raw)
    return isObject(value) ? value : null
  } catch {
    return null
  }
}

/** A photo that comes from the player is not taken: only Telegram's signature says whose it is. */
export function profile(v: unknown): OwnProfile | null {
  if (!isObject(v) || !isString(v.nick) || !isCount(v.avatar) || v.avatar >= AVATARS) return null
  const nick = v.nick.trim()
  return nick.length >= 1 && nick.length <= NICK_MAX ? { nick, avatar: v.avatar, ...(v.drawn === true ? { drawn: true } : {}) } : null
}

function action(v: unknown): Action | null {
  if (!isObject(v)) return null
  const { t, from, to, target, count, index, card, placements } = v
  switch (t) {
    case 'endAttack':
    case 'skipManeuver':
    case 'resign':
      return { t }
    case 'attack':
      return isString(from) && isString(to) ? { t, from, to } : null
    case 'maneuver':
      return isString(from) && isString(to) && isCount(count) ? { t, from, to, count } : null
    case 'pickCard':
      return isCount(index) ? { t, index } : null
    case 'reinforce':
      if (!isObject(placements) || !Object.values(placements).every(isCount)) return null
      return { t, placements: Object.fromEntries(Object.entries(placements)) as Record<string, number> }
    case 'card':
      if (!CARD_TYPES.includes(card as CardType)) return null
      if ((target !== undefined && !isString(target)) || (from !== undefined && !isString(from))) return null
      return { t, card: card as CardType, ...(target === undefined ? {} : { target }), ...(from === undefined ? {} : { from }) }
    default:
      return null
  }
}

export function parseClientMsg(raw: unknown): ClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      // Launch data only adds to who the player is, so a strange one is dropped, not refused.
      const tg = isString(msg.tg) && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}
      return { t: 'hello', token: msg.token, profile: who, ...tg }
    }
    case 'action': {
      const a = action(msg.action)
      return isCount(msg.version) && a ? { t: 'action', version: msg.version, action: a } : null
    }
    case 'emote':
      return EMOTES.includes(msg.emote as Emote) ? { t: 'emote', emote: msg.emote as Emote } : null
    case 'rematch':
      return { t: 'rematch' }
    case 'leave':
      return { t: 'leave' }
    default:
      return null
  }
}

export function parseQueueHello(raw: unknown): QueueHello | null {
  const msg = parseObject(raw)
  return msg && isToken(msg.token) ? { token: msg.token } : null
}

export function parseCreateRoom(raw: unknown, mapIds: readonly MapId[]): { mapId: MapId } | null {
  const body = parseObject(raw)
  return body && mapIds.includes(body.mapId as MapId) ? { mapId: body.mapId as MapId } : null
}

const isLaunchData = (v: unknown): v is string => isString(v) && v.length > 0 && v.length <= LAUNCH_DATA_MAX

/** `canWrite`: the player has just let the bot write to them. */
export function parseFriends(raw: unknown): { tg: string; canWrite?: true } | null {
  const body = parseObject(raw)
  return body && isLaunchData(body.tg) ? { tg: body.tg, ...(body.canWrite === true ? { canWrite: true } : {}) } : null
}

/** `code`: the room to call the friend into; without it a new one is made. */
export function parseInvite(raw: unknown): { tg: string; friend: string; code?: string } | null {
  const body = parseObject(raw)
  if (!body || !isLaunchData(body.tg) || !isString(body.friend) || !/^[a-z0-9]{1,16}$/.test(body.friend)) return null
  if (body.code === undefined) return { tg: body.tg, friend: body.friend }
  return isString(body.code) && /^[A-Z0-9]{1,16}$/.test(body.code) ? { tg: body.tg, friend: body.friend, code: body.code } : null
}
