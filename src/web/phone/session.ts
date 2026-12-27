/** A player's connection to a room of the broken phone. */
import type { Entry, Value } from '../../phone/types'
import type { PhoneClientMsg, PhoneErrorCode, PhoneServerMsg, PhoneSnapshot } from '../../shared/phoneProtocol'
import type { Profile } from '../../shared/protocol'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'

export interface PhoneState {
  room: PhoneSnapshot | null
  entries: Entry[] // the opened steps of the chain being shown
  album: Entry[][] // every chain seen in this reveal, by its number
  endsAt: number | null // when the step ends, by the clock of this device
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<PhoneErrorCode, 'bad_message' | 'alone'> | null
  alone: boolean // «start» was refused: nobody else is here
}

type Put = Extract<PhoneClientMsg, { t: 'put' }>

export class PhoneSession {
  private state: PhoneState = { room: null, entries: [], album: [], endsAt: null, connection: 'connecting', fatal: null, alone: false }
  private readonly link: Link
  private readonly watchers = new Set<(s: PhoneState) => void>()
  private chain = 0
  /** The latest work of the current step, and whether the server may have missed it. */
  private last: Put | null = null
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
      message: (data) => this.receive(JSON.parse(data as string) as PhoneServerMsg),
      lost: () => {
        this.welcomed = false
        this.change({ connection: 'lost' })
      },
    })
  }

  watch(fn: (s: PhoneState) => void): void {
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

  send(msg: Exclude<PhoneClientMsg, { t: 'hello' | 'put' }>): void {
    this.link.send(msg)
  }

  put(value: Value, ready: boolean): void {
    const step = this.state.room?.task?.step
    if (step === undefined) return
    this.last = { t: 'put', step, value, ready }
    this.unsent = !(this.welcomed && this.link.send(this.last))
  }

  private receive(msg: PhoneServerMsg): void {
    if (msg.t === 'entry') {
      const entries = msg.chain === this.chain ? [...this.state.entries] : []
      this.chain = msg.chain
      entries[msg.index] = msg.entry
      const album = [...this.state.album]
      album[msg.chain] = entries
      return this.change({ entries, album })
    }
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      if (msg.code === 'alone') return this.change({ alone: true })
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    const { room } = msg
    if (this.last && this.last.step !== room.task?.step) this.last = null
    this.change({
      room,
      endsAt: room.deadline === null ? null : this.platform.now() + room.deadline - room.now,
      connection: 'ok',
      alone: false,
      ...(room.phase === 'reveal' ? {} : { entries: [], album: [] }),
    })
    // Only now does the server know who is speaking.
    this.welcomed = true
    if (this.unsent && this.last) this.link.send(this.last)
    this.unsent = false
  }

  private change(over: Partial<PhoneState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
