/** Calls to the Bot API of Head Bash (docs/integration in its repository). */
import type { ArenaEvent } from './ArenaCore'
import type { Env } from './env'

const API = 'https://head-bash.headbash.workers.dev'
const TIMEOUT_MS = 5000
/** The longest the API allows, and as long as an invitation lives. */
const LOBBY_S = 3600

/** A page of events is full at this size: there may be more. */
export const EVENTS_PAGE = 100

/** Never throws: null if Head Bash does not answer, or there is no key. */
async function call(env: Env, path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<any> {
  if (!env.HBA_API_KEY) return null
  try {
    const response = await fetch(`${env.HBA_URL ?? API}/api/v1${path}`, {
      ...init,
      headers: { authorization: `Bearer ${env.HBA_API_KEY}`, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.ok) return await response.json()
    console.warn(`head bash ${path.split('?')[0]}: ${response.status}`)
  } catch {
    console.warn(`head bash ${path.split('?')[0]}: no answer`)
  }
  return null
}

export const arenaApi = (env: Env) => ({
  /** The code of a new lobby. The same `key` gives the same lobby. */
  async createLobby(key: string): Promise<string | null> {
    const lobby = await call(env, '/lobbies', { method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify({ ttlSec: LOBBY_S }) })
    return typeof lobby?.code === 'string' && /^[A-Z0-9]{1,16}$/.test(lobby.code) ? lobby.code : null
  },

  async cancelLobby(code: string): Promise<void> {
    await call(env, `/lobbies/${code}/cancel`, { method: 'POST' })
  },

  async events(after: string): Promise<{ events: ArenaEvent[]; cursor: string } | null> {
    const page = await call(env, `/events?after=${after}&limit=${EVENTS_PAGE}`)
    return Array.isArray(page?.events) && /^\d+$/.test(page.cursor) ? page : null
  },
})
