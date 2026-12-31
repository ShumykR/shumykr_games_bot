import { useEffect, useMemo, useState } from 'react'
import { CARD_TYPES, CONFIG } from '../engine/config'
import type { CardType, MapId, PlayerId } from '../engine/types'
import { currentMapId, MAP_IDS } from '../maps'

export type PickMode = 'friend' | 'quick' | 'bot'

export type Route =
  | { name: 'home' }
  | { name: 'games' }
  | { name: 'new'; mode: PickMode }
  | { name: 'rules' }
  | { name: 'room'; code: string }
  | { name: 'play'; friend: string }
  | { name: 'phone'; code?: string; friend?: string }
  | { name: 'sub'; code?: string; friend?: string }
  | { name: 'bear'; code?: string; friend?: string }
  | { name: 'crowd'; code?: string; friend?: string; seed?: number; seconds?: number }
  | { name: 'rail'; code?: string; friend?: string; seed?: number }
  | { name: 'kitchen'; seed?: number }
  | { name: 'queue'; map: MapId | 'any' }
  | { name: 'bot'; map: MapId; seed: number | null; first?: PlayerId; hand?: CardType[] }

export function parseRoute(pathname: string, search: string): Route {
  const query = new URLSearchParams(search)
  const map = currentMapId(query.get('map'))
  const room = /^\/r\/([A-Za-z0-9]{1,16})\/?$/.exec(pathname)
  if (room) return { name: 'room', code: room[1].toUpperCase() }
  const friend = /^\/play\/([a-z0-9]{1,16})\/?$/.exec(pathname)
  if (friend) return { name: 'play', friend: friend[1] }
  // The games for a company: /phone, /sub, /bear, /crowd and /rail, their rooms and calls.
  const party = /^\/(phone|sub|bear|crowd|rail)(?:\/r\/([A-Za-z0-9]{1,16})|\/play\/([a-z0-9]{1,16}))?\/?$/.exec(pathname)
  if (party) {
    const name = party[1] as 'phone' | 'sub' | 'bear' | 'crowd' | 'rail'
    if (party[2]) return { name, code: party[2].toUpperCase() }
    if (party[3]) return { name, friend: party[3] }
    if (name !== 'crowd' && name !== 'rail') return { name }
    // A round against the computer, or a ride with its help, can be staged, to be shown again.
    const number = (key: string) => (/^\d{1,9}$/.test(query.get(key) ?? '') ? { [key]: Number(query.get(key)) } : {})
    return name === 'rail' ? { name, ...number('seed') } : { name, ...number('seed'), ...number('seconds') }
  }
  switch (pathname) {
    case '/kitchen': {
      const seed = query.get('seed') ?? ''
      return /^\d{1,9}$/.test(seed) ? { name: 'kitchen', seed: Number(seed) } : { name: 'kitchen' }
    }
    case '/new': {
      const mode = query.get('mode')
      return { name: 'new', mode: mode === 'quick' || mode === 'bot' ? mode : 'friend' }
    }
    case '/games':
      return { name: 'games' }
    case '/rules':
      return { name: 'rules' }
    case '/queue':
      return { name: 'queue', map: map ?? 'any' }
    case '/bot': {
      const seed = query.get('seed')
      const route = { name: 'bot' as const, map: map ?? MAP_IDS[0], seed: seed === null ? null : Number(seed) }
      if (seed === null) return route
      // A seeded match can be staged further, so that a given screen can be shown again.
      const first = query.get('first')
      const hand = query.get('hand')?.split(',').filter((c): c is CardType => CARD_TYPES.includes(c as CardType))
      return {
        ...route,
        ...(first === '0' || first === '1' ? { first: Number(first) as PlayerId } : {}),
        ...(hand?.length ? { hand: hand.slice(0, CONFIG.handLimit) } : {}),
      }
    }
    default:
      return { name: 'home' }
  }
}

const CHANGE = 'conquest:route'

/** `state` travels with the history entry, so it survives a reload of the page. */
export function navigate(path: string, { replace = false, state = null as unknown } = {}): void {
  if (replace) history.replaceState(state, '', path)
  else history.pushState(state, '', path)
  dispatchEvent(new Event(CHANGE))
}

export function useRoute(): { route: Route; key: string } {
  const current = () => location.pathname + location.search
  const [key, setKey] = useState(current)
  useEffect(() => {
    const update = () => setKey(current())
    addEventListener('popstate', update)
    addEventListener(CHANGE, update)
    return () => {
      removeEventListener('popstate', update)
      removeEventListener(CHANGE, update)
    }
  }, [])
  const route = useMemo(() => parseRoute(location.pathname, location.search), [key])
  return { route, key }
}
