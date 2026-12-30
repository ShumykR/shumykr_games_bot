/** The parts of the browser that the online sessions touch, so that a test can stand in for them. */
import { reached, unreachable } from '../server'
import { read, write } from '../storage'

export interface SocketLike {
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: ((e: { code: number }) => void) | null
  send(data: string): void
  close(): void
}

export type PlatformEvent = 'online' | 'offline' | 'visible' | 'hidden'

export interface Platform {
  connect(url: string): SocketLike
  isOnline(): boolean
  now(): number
  listen(handler: (e: PlatformEvent) => void): () => void
  read(key: string): string | null
  write(key: string, value: string): void
  /** Several connections in a row have failed. */
  unreachable?(): void
  /** The server has answered. */
  reached?(): void
}

export const socketUrl = (path: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`

export const browser: Platform = {
  connect: (url) => new WebSocket(url) as unknown as SocketLike,
  isOnline: () => navigator.onLine,
  now: () => Date.now(),
  listen(handler) {
    const online = () => handler('online')
    const offline = () => handler('offline')
    const visibility = () => handler(document.visibilityState === 'visible' ? 'visible' : 'hidden')
    addEventListener('online', online)
    addEventListener('offline', offline)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      removeEventListener('online', online)
      removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', visibility)
    }
  },
  read,
  write,
  unreachable: () => void unreachable(),
  reached,
}
