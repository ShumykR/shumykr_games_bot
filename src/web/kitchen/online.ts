/** A player's connection to a room of the kitchen. The phone cooks by itself; what it has done is sent now and then and at the end. */
import type { Done } from '../../kitchen/stove'
import { KITCHEN_VERSION, type KitchenClientMsg, type KitchenErrorCode, type KitchenServerMsg, type KitchenSnapshot } from '../../shared/kitchenProtocol'
import type { Profile } from '../../shared/protocol'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'

export interface OnlineState {
  room: KitchenSnapshot | null
  /** When the step ends, by the clock of this phone. */
  until: number | null
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<KitchenErrorCode, 'bad_message' | 'alone'> | null
  alone: boolean
}

export class OnlineKitchen {
  private state: OnlineState = { room: null, until: null, connection: 'connecting', fatal: null, alone: false }
  private readonly link: Link
  private readonly watchers = new Set<(s: OnlineState) => void>()
  /** The shift that is over: told again if the connection was lost just then. */
  private finished: Extract<KitchenClientMsg, { t: 'acts' }> | null = null

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      open: () => void this.link.send({ t: 'hello', ...hello, v: KITCHEN_VERSION }),
      message: (data) => this.receive(JSON.parse(data as string) as KitchenServerMsg),
      lost: () => this.change({ connection: 'lost' }),
    })
  }

  watch(fn: (s: OnlineState) => void): void {
    this.watchers.add(fn)
    fn(this.state)
  }
  start(): void {
    this.change({ fatal: null })
    this.link.start()
  }
  stop(): void {
    this.link.stop()
  }
  send = (msg: Exclude<KitchenClientMsg, { t: 'hello' }>): void => {
    this.link.send(msg)
  }
  acts(n: number, acts: Done[], seconds?: number): void {
    const msg = { t: 'acts' as const, n, acts, ...(seconds === undefined ? {} : { seconds }) }
    if (seconds !== undefined) this.finished = msg
    this.link.send(msg)
  }

  private receive(msg: KitchenServerMsg): void {
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      if (msg.code === 'alone') return this.change({ alone: true })
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    const { room } = msg
    const { finished } = this
    if (room.phase !== 'shift' || finished?.n !== room.n) this.finished = null
    else if (!room.players[room.you].ready) this.link.send(finished)
    this.change({ room, until: room.left === undefined ? null : this.platform.now() + room.left, connection: 'ok', alone: false })
  }

  private change(over: Partial<OnlineState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
