/** A platform whose sockets, network and clock are driven by a test. */
import type { Platform, PlatformEvent, SocketLike } from './platform'

export class FakeSocket implements SocketLike {
  sent: unknown[] = []
  closed = false
  isOpen = false
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null

  send(data: string) {
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.closed = true
    this.isOpen = false
  }
  open() {
    this.isOpen = true
    this.onopen?.()
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) })
  }
  drop(code: number) {
    this.isOpen = false
    this.onclose?.({ code })
  }
}

export class FakePlatform implements Platform {
  sockets: FakeSocket[] = []
  online = true
  clock = 0
  private readonly handlers = new Set<(e: PlatformEvent) => void>()

  constructor(readonly stored = new Map<string, string>()) {}

  get socket() {
    return this.sockets[this.sockets.length - 1]
  }
  connect = () => {
    const socket = new FakeSocket()
    this.sockets.push(socket)
    return socket
  }
  isOnline = () => this.online
  now = () => this.clock
  listen = (handler: (e: PlatformEvent) => void) => {
    this.handlers.add(handler)
    return () => void this.handlers.delete(handler)
  }
  emit(e: PlatformEvent) {
    for (const h of this.handlers) h(e)
  }
  read = (key: string) => this.stored.get(key) ?? null
  write = (key: string, value: string) => void this.stored.set(key, value)
}
