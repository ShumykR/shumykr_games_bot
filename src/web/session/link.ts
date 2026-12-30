/** A WebSocket that comes back: retries with backoff, and at once when the phone wakes or the network returns. */
import type { Platform, SocketLike } from './platform'

const FIRST_RETRY_MS = 500
const MAX_RETRY_MS = 5000
/** After so many failures in a row it may be the server and not the network. */
const SUSPICIOUS = 3
const CONNECT_TIMEOUT_MS = 8000
/** After this long in the background a socket is assumed dead, even if it looks open. */
const STALE_AFTER_HIDDEN_MS = 5000

export interface LinkHandlers {
  open(): void
  message(data: unknown): void
  /** The connection is gone and will be retried, unless the handler calls stop(). */
  lost(code: number): void
}

export class Link {
  private socket: SocketLike | null = null
  private isOpen = false
  private attempts = 0
  private retry: ReturnType<typeof setTimeout> | null = null
  private timeout: ReturnType<typeof setTimeout> | null = null
  private unlisten: (() => void) | null = null
  private hiddenAt: number | null = null

  constructor(
    private readonly url: string,
    private readonly platform: Platform,
    private readonly handlers: LinkHandlers,
  ) {}

  start(): void {
    this.unlisten ??= this.platform.listen((e) => {
      if (e === 'hidden') this.hiddenAt = this.platform.now()
      else if (e === 'offline') this.fail(1006)
      else if (e === 'online') this.open()
      else {
        const away = this.hiddenAt === null ? 0 : this.platform.now() - this.hiddenAt
        this.hiddenAt = null
        if (!this.isOpen || away >= STALE_AFTER_HIDDEN_MS) this.open()
      }
    })
    this.open()
  }

  stop(): void {
    this.unlisten?.()
    this.unlisten = null
    this.clearTimers()
    this.drop()
  }

  send(msg: unknown): boolean {
    if (!this.socket || !this.isOpen) return false
    this.socket.send(JSON.stringify(msg))
    return true
  }

  /** The server has answered, so the next loss retries quickly again. */
  healthy(): void {
    this.attempts = 0
    this.platform.reached?.()
  }

  /** Replaces a socket that looks open but does not answer. */
  reopen(): void {
    this.open()
  }

  private open(): void {
    this.clearTimers()
    this.drop()
    const socket = this.platform.connect(this.url)
    this.socket = socket
    this.timeout = setTimeout(() => this.fail(1006), CONNECT_TIMEOUT_MS)
    socket.onopen = () => {
      if (this.timeout) clearTimeout(this.timeout)
      this.isOpen = true
      this.handlers.open()
    }
    socket.onmessage = (e) => this.handlers.message(e.data)
    socket.onclose = (e) => this.fail(e.code)
  }

  private fail(code: number): void {
    this.clearTimers()
    this.drop()
    this.schedule()
    if (this.attempts >= SUSPICIOUS && this.platform.isOnline()) this.platform.unreachable?.()
    this.handlers.lost(code)
  }

  private schedule(): void {
    const delay = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** this.attempts++)
    this.retry = setTimeout(() => {
      // Without a network there is nothing to try; the 'online' event will not wait for this.
      if (this.platform.isOnline()) this.open()
      else this.schedule()
    }, delay)
  }

  private clearTimers(): void {
    if (this.retry) clearTimeout(this.retry)
    if (this.timeout) clearTimeout(this.timeout)
    this.retry = this.timeout = null
  }

  /** Detaches the handlers first: a dead socket may report its close much later. */
  private drop(): void {
    const socket = this.socket
    if (!socket) return
    this.socket = null
    this.isOpen = false
    socket.onopen = socket.onmessage = socket.onclose = null
    socket.close()
  }
}
