/**
 * Whether the server itself is in trouble. A spent limit of the hosting looks to the browser like a lost network:
 * asked plainly, the server answers with an error, while a lost network does not answer at all.
 */
import { useSyncExternalStore } from 'react'

export type Trouble = 'busy' | 'tooMany' | null

const ASK_EVERY_MS = 15_000
let trouble: Trouble = null
let askedAt = -Infinity
const watchers = new Set<() => void>()

function set(next: Trouble): void {
  if (next === trouble) return
  trouble = next
  for (const fn of watchers) fn()
}

export { current as trouble }
const current = (): Trouble => trouble

/** The server has answered as it should. */
export const reached = () => set(null)

/** Several connections have failed: finds out whose fault it is. */
export async function unreachable(): Promise<void> {
  if (Date.now() - askedAt < ASK_EVERY_MS) return
  askedAt = Date.now()
  try {
    set((await fetch('/api/status', { cache: 'no-store' })).ok ? null : 'busy')
  } catch {
    set(null) // No network: the screens say so themselves.
  }
}

/** Makes a room of a game and returns its code. */
export async function makeRoom(path: string, body?: object): Promise<string> {
  const response = await fetch(path, { method: 'POST', body: body && JSON.stringify(body) })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    set(text === 'too many rooms' ? 'tooMany' : response.status === 429 || response.status >= 500 ? 'busy' : null)
    throw new Error(`rooms: ${response.status}`)
  }
  reached()
  return ((await response.json()) as { code: string }).code
}

export const useTrouble = (): Trouble =>
  useSyncExternalStore(
    (changed) => (watchers.add(changed), () => void watchers.delete(changed)),
    current,
  )
