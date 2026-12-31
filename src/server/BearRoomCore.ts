/**
 * The rules of one room of the bear: riders, their parts, and the ride, which the server counts.
 * Pure: time is passed in, and outgoing messages are returned per seat.
 */
import { medals, newTally, type Tally } from '../bear/medals'
import type { Part } from '../bear/parts'
import { helpedAt, MAX_RIDERS, PARTS, partsOn, splitOf, turnAt, type Split } from '../bear/parts'
import { DT, newRide, ringBell, step, type Pull, type Pulls, type Ride } from '../bear/ride'
import type { Rng } from '../engine/types'
import type { BearClientMsg, BearErrorCode, BearServerMsg, BearSnapshot, OwnPull } from '../shared/bearProtocol'
import { EXPIRY_MS, PartyCore, type Out, type PartyData, type Seat } from './party'

export const TICK_MS = 33
export const NEWS_MS = 100 // how often the riders hear from the server
export const SILENT_MS = 500 // after this the part is let go
export const GONE_MS = 3000 // after this the bear moves it by itself
export const REST_MS = 20_000 // nobody has touched anything for so long: the ride waits and costs nothing. Sooner than a bear that nobody holds falls for the last time
const SAVE_MS = 5000
const MOST_STEPS = 15 // a stalled server does not leap ahead

export type BearOut = Out<BearServerMsg>
export interface BearRoomData extends PartyData<Seat> {
  phase: BearSnapshot['phase']
  ride: Ride | null // as last saved; the live one is ahead of it
  swap?: boolean // the riders change places on the way
  split?: Split // how two of them share the bear
  tallies?: Tally[] // what each rider has done; a room stored before the medals has none
}
interface Heard {
  n: number
  at: number
  pull: OwnPull
}

const STATUS = { lobby: 'waiting', ride: 'playing', over: 'over' } as const
const errorTo = (to: number, code: BearErrorCode): BearOut => ({ to, msg: { t: 'error', code } })
const ownPart = (pull: OwnPull, part: Part): Pull => (part === 'body' ? pull.body : part === 'leftHand' || part === 'rightHand' ? pull.hand : pull.foot)

export class BearRoomCore extends PartyCore<BearClientMsg, BearServerMsg, Seat, BearRoomData> {
  protected readonly maxPlayers = MAX_RIDERS
  /** Lost with the server on purpose: the next message brings it back. */
  private live: Ride | null
  private heard: (Heard | undefined)[] = []
  private clock: number | null = null
  private begun = 0 // when the clock last started: a rider who has said nothing is silent since then
  private touched: number | null = null // when somebody last held a part
  private resting = false
  private told = 0
  private sampled: OwnPull[] = []
  private savedAt = 0

  private constructor(d: BearRoomData) {
    super(d)
    this.live = d.ride
  }

  static create(code: string, now: number): BearRoomCore {
    return new BearRoomCore({ code, seats: [], phase: 'lobby', ride: null, expiresAt: now + EXPIRY_MS, declined: [] })
  }

  static fromJSON(data: BearRoomData): BearRoomCore {
    return new BearRoomCore(structuredClone(data))
  }

  nextAlarm(): number {
    return this.d.expiresAt!
  }

  protected status() {
    return STATUS[this.d.phase]
  }

  protected place() {
    return {}
  }

  protected tick(): BearOut[] {
    return []
  }

  /** The clock has to run: a ride goes on and somebody is there to see it. */
  get running(): boolean {
    return this.d.phase === 'ride' && !this.resting && this.d.seats.some((s) => s.online)
  }

  handle(seat: number, msg: BearClientMsg, now: number, rng: Rng): BearOut[] {
    const { d } = this
    switch (msg.t) {
      case 'hello':
        return [errorTo(seat, 'bad_message')]
      case 'start':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        Object.assign(d, { seats: this.present(now), phase: 'ride', ride: newRide(Math.floor(rng() * 2 ** 31)), expiresAt: now + EXPIRY_MS, declined: [] })
        d.tallies = d.seats.map(newTally)
        this.sampled = []
        this.live = d.ride
        this.heard = []
        this.clock = this.touched = null
        this.resting = false
        this.savedAt = now
        return this.broadcast()
      case 'leave':
        if (d.phase !== 'lobby') return []
        d.seats.splice(seat, 1)
        return this.broadcast()
      case 'swap':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        d.swap = msg.on
        return this.broadcast()
      case 'split':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        d.split = msg.split
        return this.broadcast()
      case 'again':
        if (d.phase !== 'over') return []
        Object.assign(d, { phase: 'lobby', ride: null, tallies: undefined, expiresAt: now + EXPIRY_MS })
        this.live = null
        return this.broadcast()
      case 'pull':
      case 'bell':
        this.hear(seat, msg, now)
        return []
    }
  }

  /** What comes many times a second. True if there is nothing to store or tell. */
  hear(seat: number, msg: BearClientMsg, now: number): boolean {
    if (msg.t !== 'pull' && msg.t !== 'bell') return false
    if (!this.live || this.d.phase !== 'ride') return true
    if (msg.t === 'bell' || Object.values(msg.pull).some((p) => p !== null)) {
      this.touched = now
      if (this.resting) this.heard = [] // what was heard before the rest is old
      this.resting = false
    }
    if (msg.t === 'pull') this.heard[seat] = { n: msg.n, at: now, pull: msg.pull }
    else if (this.parts()[seat].some((p) => p === 'leftHand' || p === 'rightHand')) {
      this.live = ringBell(this.live)
      const tally = this.d.tallies?.[seat]
      if (tally) tally.bells++
    }
    return true
  }

  /** Moves the ride up to now. `save`: the room should be stored. */
  run(now: number): { out: BearOut[]; save: boolean } {
    if (!this.running || !this.live) {
      this.clock = null // paused
      return { out: [], save: false }
    }
    // The first tick, or the first after a pause.
    if (this.clock === null) this.clock = this.begun = now
    this.touched ??= now
    if (now - this.touched > REST_MS) {
      this.resting = true
      this.clock = null
      this.d.ride = this.live
      return { out: [], save: true }
    }
    const steps = Math.min(MOST_STEPS, Math.floor((now - this.clock) / (DT * 1000)))
    this.clock = steps === MOST_STEPS ? now : this.clock + steps * DT * 1000
    const pulls = this.pulls(now)
    const turn = turnAt(this.live.t, this.d.swap)
    for (let i = 0; i < steps; i++) this.live = step(this.live, pulls)
    if (this.live.done) {
      Object.assign(this.d, { phase: 'over', ride: this.live, expiresAt: now + EXPIRY_MS })
      return { out: this.broadcast(), save: true }
    }
    if (turnAt(this.live.t, this.d.swap) !== turn) {
      // What was pulled before the change belonged to another part.
      this.heard = []
      this.sampled = []
      this.d.ride = this.live
      this.savedAt = this.told = now
      return { out: this.broadcast(), save: true }
    }
    const save = now - this.savedAt >= SAVE_MS
    if (save) {
      this.d.ride = this.live
      this.savedAt = now
    }
    if (now - this.told < NEWS_MS - TICK_MS / 2) return { out: [], save }
    this.told = now
    this.sample(pulls)
    const ride = this.live
    return { out: this.d.seats.map((_, to) => ({ to, msg: { t: 'ride', ride, pulls, ack: this.heard[to]?.n ?? 0, age: this.heard[to] ? now - this.heard[to].at : 0 } })), save }
  }

  /** The parts of each seat, now or if the ride began with these riders. */
  private parts = () => partsOn(this.d.seats.length, this.live ? turnAt(this.live.t, this.d.swap) : 0, this.split())
  private split = () => splitOf(this.d.split, this.d.swap)
  /** All that each seat has held on the way. */
  private held = () => {
    const turns = turnAt(this.live?.t ?? 0, this.d.swap) + 1
    return this.d.seats.map((_, seat) => PARTS.filter((part) => Array.from({ length: Math.min(turns, 5) }, (_, turn) => partsOn(this.d.seats.length, turn, this.split())[seat]).some((parts) => parts.includes(part))))
  }

  /** What the riders do now goes into their tallies. A part the bear moves by itself counts as let go. */
  private sample(pulls: Pulls): void {
    const of = (parts: readonly Part[], ...some: Part[]) => {
      const pull = pulls[some.find((p) => parts.includes(p)) ?? some[0]]
      return some.some((p) => parts.includes(p)) && typeof pull === 'number' ? pull : 0
    }
    this.parts().forEach((parts, seat) => {
      const tally = this.d.tallies?.[seat]
      if (!tally) return
      const [foot, hand, body] = [of(parts, 'leftFoot', 'rightFoot'), of(parts, 'leftHand', 'rightHand'), of(parts, 'body')]
      const before = this.sampled[seat] ?? { foot, hand, body }
      const both = parts.includes('leftHand') && parts.includes('rightHand')
      const other = pulls[parts.includes('leftHand') ? 'rightHand' : 'leftHand']
      tally.n++
      if (this.d.swap) {
        if (parts.some((p) => p.endsWith('Foot'))) tally.feet = (tally.feet ?? 0) + 1
        if (parts.some((p) => p.endsWith('Hand'))) tally.hands = (tally.hands ?? 0) + 1
        if (parts.includes('body')) tally.bodies = (tally.bodies ?? 0) + 1
      }
      tally.foot += Math.max(0, foot)
      tally.jerk += Math.abs(foot - before.foot!)
      tally.hand += Math.abs(hand)
      tally.twitch += Math.abs(hand - before.hand!)
      if (typeof other === 'number' && !both) tally.apart += Math.abs(hand - other)
      tally.body += Math.abs(body)
      this.sampled[seat] = { foot, hand, body }
    })
  }

  private pulls(now: number): Pulls {
    const pulls = Object.fromEntries(PARTS.map((part) => [part, 'auto'])) as Pulls
    this.parts().forEach((parts, seat) => {
      const heard = this.heard[seat]
      const online = this.d.seats[seat]?.online
      const silence = now - (heard?.at ?? this.begun)
      if (!online || silence > GONE_MS) return
      for (const part of parts) pulls[part] = heard && silence <= SILENT_MS ? ownPart(heard.pull, part) : null
      // Nobody can catch a new part at once.
      if (helpedAt(this.live!.t, this.d.swap)) for (const part of parts) pulls[part] ??= 'auto'
    })
    return pulls
  }

  protected broadcast(): BearOut[] {
    const { d } = this
    const parts = this.parts()
    const room = {
      code: d.code,
      phase: d.phase,
      host: this.host(),
      players: d.seats.map((s, i) => ({ ...s.profile, online: s.online, parts: parts[i] })),
      ride: this.live,
      ...(d.swap ? { swap: true } : {}),
      split: this.split(),
      ...(d.phase === 'over' && d.tallies ? { medals: medals(d.tallies, this.held()) } : {}),
      ...(d.declined.length && d.phase === 'lobby' ? { declined: d.declined } : {}),
    }
    return d.seats.map((_, you) => ({ to: you, msg: { t: 'room', room: { ...room, you } } }))
  }
}
