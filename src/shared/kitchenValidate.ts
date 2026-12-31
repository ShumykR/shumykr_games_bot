/** Runtime validation of what a player of the broken kitchen sends. Returns a clean copy, or null. */
import { NOTE, SIGNS } from '../kitchen/cook'
import { DISH_IDS, FOODS, POTS } from '../kitchen/food'
import { SHIFT_S } from '../kitchen/party'
import { MOST_ACTS, type Act, type Done } from '../kitchen/stove'
import type { KitchenClientMsg } from './kitchenProtocol'
import { isToken, LAUNCH_DATA_MAX, parseObject, profile } from './validate'

const isSecond = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= SHIFT_S
const isStep = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100

function act(raw: unknown): Done | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { k, to, food, at } = raw as Record<string, unknown>
  if (!isSecond(at)) return null
  const pot = POTS.find((p) => p === to)
  const place = pot ?? (to === 'board' ? 'board' : null)
  let a: Act | null = null
  if (k === 'cut' || k === 'cover') a = { k }
  else if (k === 'put') {
    const what = FOODS.find((f) => f === food)
    if (what && place) a = { k, food: what, to: place }
  } else if (k === 'bin') {
    if (place) a = { k, to: place }
  } else if (k === 'pour' || k === 'water' || k === 'salt' || k === 'sugar' || k === 'fire' || k === 'taste') {
    if (pot) a = { k, to: pot }
  }
  return a && { ...a, at: Math.round(at * 1000) / 1000 }
}

export function parseKitchenMsg(raw: unknown): KitchenClientMsg | null {
  const msg = parseObject(raw)
  if (!msg) return null
  switch (msg.t) {
    case 'hello': {
      const who = profile(msg.profile)
      if (!isToken(msg.token) || !who) return null
      return { t: 'hello', token: msg.token, profile: who, ...(typeof msg.tg === 'string' && msg.tg.length <= LAUNCH_DATA_MAX ? { tg: msg.tg } : {}), ...(Number.isSafeInteger(msg.v) ? { v: msg.v as number } : {}) }
    }
    case 'set':
      return typeof msg.apprentice === 'boolean' ? { t: 'set', apprentice: msg.apprentice } : null
    case 'ready':
      return isStep(msg.n) ? { t: 'ready', n: msg.n } : null
    case 'acts': {
      if (!isStep(msg.n) || !Array.isArray(msg.acts) || msg.acts.length > MOST_ACTS) return null
      const acts = msg.acts.map(act)
      if (acts.includes(null) || (msg.seconds !== undefined && !isSecond(msg.seconds))) return null
      return { t: 'acts', n: msg.n, acts: acts as Done[], ...(msg.seconds === undefined ? {} : { seconds: msg.seconds as number }) }
    }
    case 'note': {
      if (!isStep(msg.n) || !Array.isArray(msg.note)) return null
      const note = SIGNS.filter((s) => (msg.note as unknown[]).includes(s))
      const guess = DISH_IDS.find((d) => d === msg.guess)
      return note.length > NOTE ? null : { t: 'note', n: msg.n, note, ...(guess ? { guess } : {}) }
    }
    case 'next':
      if (!isStep(msg.dish) || (msg.from !== 'lid' && msg.from !== 'verdict' && msg.from !== 'replay')) return null
      return { t: 'next', dish: msg.dish, from: msg.from, ...(msg.replay === true ? { replay: true } : {}) }
    case 'start':
    case 'leave':
    case 'again':
      return { t: msg.t }
    default:
      return null
  }
}
