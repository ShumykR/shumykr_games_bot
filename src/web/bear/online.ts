/**
 * A rider's connection to a room of the bear. The server counts the ride; the phone counts the same ride ahead of it
 * by the time a message takes, so that the rider's own part answers at once, and slides to the server's when they differ.
 */
import { DT, step, type Pull, type Pulls, type Ride } from '../../bear/ride'
import { helpedAt, PARTS, type Part } from '../../bear/parts'
import type { BearClientMsg, BearErrorCode, BearServerMsg, BearSnapshot, OwnPull } from '../../shared/bearProtocol'
import type { Profile } from '../../shared/protocol'
import { Link } from '../session/link'
import type { Platform } from '../session/platform'

export interface OnlineState {
  room: BearSnapshot | null
  connection: 'connecting' | 'ok' | 'lost'
  fatal: Exclude<BearErrorCode, 'bad_message'> | null
}
export interface View {
  ride: Ride
  pulls: Pulls
}

const SEND_MS = 100
const MOST_AHEAD = 24 // steps: 0.4 s. Beyond that the guess is worse than the delay.
const NEWS_LATE_MS = 1000 // without news for so long the ride has stopped on the server
const SOFT = 0.88 // of the difference stays after each step
/** What slides; the rest is taken from the server as it is. */
const SLIDING = ['x', 'd', 'dir', 'w', 'bars', 'body', 'crank', 'sway'] as const
const MAX_LEAD = 1.1

export class OnlineBear {
  private state: OnlineState = { room: null, connection: 'connecting', fatal: null }
  private readonly link: Link
  private readonly watchers = new Set<(s: OnlineState) => void>()

  private ride: Ride | null = null
  private pulls: Pulls = { leftFoot: null, rightFoot: null, leftHand: null, rightHand: null, body: null }
  private apart: Partial<Record<(typeof SLIDING)[number], number>> = {}
  private readonly own: OwnPull = { foot: null, hand: null, body: null }
  private readonly past: OwnPull[] = [] // the rider's pulls of the latest steps
  private readonly sent = new Map<number, number>()
  private n = 0
  private sentAt = 0
  private urgent = false
  private clock: number | null = null
  private toldAt = 0
  /** How long a message takes there and back, in ms. */
  delay = 0

  constructor(
    url: string,
    hello: { token: string; profile: Profile; tg?: string },
    private readonly platform: Platform,
  ) {
    this.link = new Link(url, platform, {
      open: () => void this.link.send({ t: 'hello', ...hello }),
      message: (data) => this.receive(JSON.parse(data as string) as BearServerMsg),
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

  send(msg: Exclude<BearClientMsg, { t: 'hello' | 'pull' }>): void {
    this.link.send(msg)
  }

  /** The rider takes hold of a part, moves it, or lets go. */
  hold(part: keyof OwnPull, pull: Pull): void {
    if ((this.own[part] === null) !== (pull === null)) this.urgent = true
    this.own[part] = pull
  }

  /** The finger goes on round the axle by so many radians. */
  turn(by: number): void {
    this.hold('foot', Math.max(-1, Math.min(MAX_LEAD, (this.own.foot ?? 0) + by)))
  }

  /** The server has stopped the ride, because nobody touches anything or it cannot be reached. */
  get resting(): boolean {
    return this.state.room?.phase === 'ride' && this.ride !== null && this.state.connection === 'ok' && this.platform.now() - this.toldAt > NEWS_LATE_MS
  }

  /** Whose parts the bear moves by itself now, because their phone is gone or silent; `before` is the last answer. */
  led(before: readonly boolean[]): boolean[] {
    const { room } = this.state
    if (room?.phase !== 'ride') return []
    // Just after a change of places the bear helps everybody, which says nothing of anyone.
    const helped = helpedAt(this.ride?.t ?? 0, room.swap)
    return room.players.map((p, i) => i !== room.you && (!p.online || (helped ? !!before[i] : p.parts.every((part) => this.pulls[part] === 'auto'))))
  }

  /** Moves the ride up to now; call before every frame. */
  advance(): View | null {
    const now = this.platform.now()
    if (!this.ride || this.state.room?.phase !== 'ride') return this.view()
    // After a pause of the page the server tells where the ride is.
    if (this.clock === null || now - this.clock > 500) this.clock = now
    for (; now - this.clock >= DT * 1000; this.clock += DT * 1000) {
      const before = this.ride.crank
      this.past.push({ ...this.own })
      if (this.past.length > MOST_AHEAD) this.past.shift()
      // Without news the bear stands still rather than ride off on a guess.
      if (this.state.connection === 'ok' && !this.resting) this.ride = step(this.ride, this.mine(this.own))
      // The pedal goes after the finger.
      if (this.own.foot !== null) this.own.foot = Math.max(-1, this.own.foot - (this.ride.crank - before))
      for (const key of SLIDING) if (this.apart[key]) this.apart[key]! *= SOFT
    }
    // During a rest only a touch is worth a message.
    const idle = this.resting && Object.values(this.own).every((p) => p === null)
    if (this.urgent || (!idle && now - this.sentAt >= SEND_MS)) {
      this.urgent = false
      this.sentAt = now
      this.sent.set(++this.n, now)
      this.link.send({ t: 'pull', n: this.n, pull: this.own })
    }
    return this.view()
  }

  private view(): View | null {
    if (!this.ride) return null
    const ride = { ...this.ride }
    for (const key of SLIDING) ride[key] += this.apart[key] ?? 0
    return { ride, pulls: this.mine(this.own) }
  }

  private mine(own: OwnPull): Pulls {
    const { room } = this.state
    const parts: readonly Part[] = room?.players[room.you]?.parts ?? []
    const free = helpedAt(this.ride?.t ?? 0, room?.swap) ? 'auto' : null
    return Object.fromEntries(PARTS.map((part) => [part, !parts.includes(part) ? this.pulls[part] : (part === 'body' ? own.body : part === 'leftHand' || part === 'rightHand' ? own.hand : own.foot) ?? free])) as Pulls
  }

  private receive(msg: BearServerMsg): void {
    if (msg.t === 'error') {
      if (msg.code === 'bad_message') return
      this.link.stop()
      return this.change({ fatal: msg.code })
    }
    this.link.healthy()
    this.toldAt = this.platform.now()
    if (msg.t === 'ride') return this.correct(msg)
    const begins = msg.room.phase === 'ride' && this.state.room?.phase !== 'ride'
    if (begins || msg.room.phase !== 'ride' || !this.ride) {
      this.ride = msg.room.ride
      this.apart = {}
      this.past.length = 0
      this.clock = null
    }
    const parts = (room: BearSnapshot | null) => room?.players[room.you]?.parts.join()
    if (begins || parts(msg.room) !== parts(this.state.room)) {
      // Another part of the bear now: what the finger did with the old one means nothing.
      Object.assign(this.own, { foot: null, hand: null, body: null })
      this.past.length = 0
    }
    this.change({ room: msg.room, connection: 'ok' })
  }

  private correct(msg: Extract<BearServerMsg, { t: 'ride' }>): void {
    const at = this.sent.get(msg.ack)
    if (at !== undefined) {
      const took = Math.max(0, this.platform.now() - at - msg.age)
      this.delay = this.delay ? this.delay + (took - this.delay) * 0.2 : took
      for (const n of this.sent.keys()) if (n <= msg.ack) this.sent.delete(n)
    }
    const shown = this.view()?.ride
    this.pulls = msg.pulls
    // What the server has not heard yet has still to happen to its ride.
    const ahead = Math.min(this.past.length, Math.round(this.delay / 1000 / DT))
    let ride = msg.ride
    for (const own of this.past.slice(this.past.length - ahead)) ride = step(ride, this.mine(own))
    // A fall or a leap is shown at once.
    const near = shown && shown.falls === ride.falls && shown.down > 0 === ride.down > 0 && Math.abs(shown.d - ride.d) < 4
    this.apart = near ? Object.fromEntries(SLIDING.map((key) => [key, shown[key] - ride[key]])) : {}
    this.ride = ride
  }

  private change(over: Partial<OnlineState>): void {
    this.state = { ...this.state, ...over }
    for (const fn of this.watchers) fn(this.state)
  }
}
