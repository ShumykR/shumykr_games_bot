/** Waiting in the matchmaking queue, surviving a dropped connection. */
import type { QueueMsg } from '../../shared/protocol'
import { Link } from './link'
import type { Platform } from './platform'

export interface QueueHandlers {
  matched(code: string): void
  /** The same player started searching somewhere else. */
  replaced(): void
}

export class QueueSearch {
  private readonly link: Link

  constructor(url: string, token: string, platform: Platform, handlers: QueueHandlers) {
    this.link = new Link(url, platform, {
      open: () => this.link.send({ token }),
      message: (data) => {
        const msg = JSON.parse(String(data)) as QueueMsg
        if (msg.t === 'matched') {
          this.link.stop()
          handlers.matched(msg.code)
        } else if (msg.code === 'replaced') {
          this.link.stop()
          handlers.replaced()
        }
      },
      lost: (code) => {
        if (code !== 4000) return
        this.link.stop()
        handlers.replaced()
      },
    })
  }

  start(): void {
    this.link.start()
  }

  stop(): void {
    this.link.stop()
  }
}
