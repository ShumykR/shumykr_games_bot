/** A player's connection to a room of the submarines. */
import type { Profile } from '../../shared/protocol'
import type { Signal, SubClientMsg, SubErrorCode, SubServerMsg, SubSnapshot } from '../../shared/subProtocol'
import type { Heading, SubEvent } from '../../sub/types'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'
import type { SubUpdate } from './session'

export interface OnlineState {
  room: SubSnapshot | null
  /** Grows with every match, so that a new one starts from clean screens. */
  round: number
  /** The latest of this match. It stays when somebody has opened the lobby again: the debrief is each player's own. */
  match: (SubUpdate & { view: NonNullable<SubUpdate['view']> }) | null
  watched: boolean // the match was seen while it went on
  endsAt: number | null // by the clock of this device
  signal: { id: number; by: number; signal: Signal; heading?: Heading } | null
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<SubErrorCode, 'bad_message' | 'crews'> | null
  uneven: boolean // «start» was refused: the crews are not even
}

type Kept = Extract<SubClientMsg, { t: 'put' | 'place' }>
const playing = (room: SubSnapshot | null) => room?.phase === 'place' || room?.phase === 'play'

export class OnlineSub {
  private state: OnlineState = { room: null, round: 0, match: null, watched: false, endsAt: null, signal: null, connection: 'connecting', fatal: null, uneven: false }
  private readonly link: Link
  private readonly watchers = new Set<(s: OnlineState) => void>()
  /** The latest decision, and whether the server may have missed it. */
  private last: Kept | null = null
  private unsent = false
  /** The server has answered on this socket, so it knows who is speaking. */
  private welcomed = false

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      // A socket can be replaced without ever being reported lost, and what was sent into it may be gone.
      open: () => {
        this.welcomed = false
        this.unsent = this.last !== null
        this.link.send({ t: 'hello', ...hello })
      },
      message: (data) => this.receive(JSON.parse(data as string) as SubServerMsg),
      lost: () => {
        this.welcomed = false
        this.change({ connection: 'lost' })
      },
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

  send(msg: Exclude<SubClientMsg, { t: 'hello' }>): void {
    if (msg.t !== 'put' && msg.t !== 'place') return void this.link.send(msg)
    this.last = msg
    this.unsent = !(this.welcomed && this.link.send(msg))
  }

  private receive(msg: SubServerMsg): void {
    if (msg.t === 'signal') return this.change({ signal: { ...msg, id: (this.state.signal?.id ?? 0) + 1 } })
    if (msg.t === 'crew') {
      const { room } = this.state
      if (room?.crew?.turn === msg.crew.turn) this.change({ room: { ...room, crew: msg.crew } })
      return
    }
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      if (msg.code === 'crews') return this.change({ uneven: true })
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    this.enter(msg.room, msg.events)
    // Only now does the server know who is speaking.
    this.welcomed = true
    if (this.unsent && this.last) this.link.send(this.last)
    this.unsent = false
  }

  private enter(room: SubSnapshot, events: SubEvent[] | undefined): void {
    const { state } = this
    const begins = playing(room) && !playing(state.room)
    const before = begins ? null : state.match
    const same = before !== null && before.view.turn === room.view?.turn && !!before.view.over === !!room.view?.over
    const endsAt = room.deadline === null ? null : this.platform.now() + room.deadline - room.now
    if (this.last && (this.last.t === 'put' ? room.phase !== 'play' || this.last.turn !== room.view?.turn : room.phase !== 'place' || room.start !== null)) this.last = null
    this.change({
      room,
      round: state.round + (begins ? 1 : 0),
      match: room.view ? { view: room.view, events: events ?? (same ? before.events : []), endsAt } : before,
      watched: playing(room) || (!begins && state.watched),
      endsAt,
      connection: 'ok',
      uneven: false,
    })
  }

  private change(over: Partial<OnlineState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
