import { useEffect, useMemo, useState } from 'react'
import type { MapId } from '../engine/types'
import { MAP_IDS } from '../maps'

export type PickMode = 'friend' | 'quick' | 'bot'

export type Route =
  | { name: 'home' }
  | { name: 'new'; mode: PickMode }
  | { name: 'profile' }
  | { name: 'room'; code: string }
  | { name: 'queue'; map: MapId | 'any' }
  | { name: 'bot'; map: MapId; seed: number | null }

export function parseRoute(pathname: string, search: string): Route {
  const query = new URLSearchParams(search)
  const map = MAP_IDS.find((id) => id === query.get('map'))
  const room = /^\/r\/([A-Za-z0-9]{1,16})\/?$/.exec(pathname)
  if (room) return { name: 'room', code: room[1].toUpperCase() }
  switch (pathname) {
    case '/new': {
      const mode = query.get('mode')
      return { name: 'new', mode: mode === 'quick' || mode === 'bot' ? mode : 'friend' }
    }
    case '/profile':
      return { name: 'profile' }
    case '/queue':
      return { name: 'queue', map: map ?? 'any' }
    case '/bot': {
      const seed = query.get('seed')
      return { name: 'bot', map: map ?? MAP_IDS[0], seed: seed === null ? null : Number(seed) }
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
