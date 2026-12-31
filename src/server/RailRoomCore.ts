/**
 * The rules of one room of the railway: players, their dolls, the votes at a station, and the ride, which the server leads.
 * Pure: time is passed in, and outgoing messages are returned per seat.
 */
import type { Rng } from '../engine/types'
import type { TownId } from '../rail/field'
import { help } from '../rail/helper'
import { Teller } from '../rail/news'
import { pointsOf } from '../rail/points'
import { comeOut, CREW, draw, goOn, lead, newRide, paceFor, TICK, tick, touch, type Ride, type Tool } from '../rail/ride'
import type { RailClientMsg, RailErrorCode, RailServerMsg, RailSnapshot } from '../shared/railProtocol'
import { EXPIRY_MS, PartyCore, type Joined, type Out, type PartyData, type Seat } from './party'

export const TICK_MS = TICK * 1000
export const GONE_MS = 3000 // after this the computer leads the doll
export const REST_MS = 60_000 // nobody has touched anything for so long: the ride waits and costs nothing
export const VOTE_MS = 20_000
const FAST = 1.4
const SAVE_MS = 5000
const MOST_TICKS = 5 // a stalled server does not leap ahead

export type RailOut = Out<RailServerMsg>
export interface RailSeat extends Seat {
  unit?: number // the doll in the ride
  old?: true // an app that knows only the short road
}
export interface RailRoomData extends PartyData<RailSeat> {
  phase: RailSnapshot['phase']
  ride: Ride | null
  helper: boolean
  fast: boolean
  road?: TownId
  vote?: { left: number; by: (Tool | null)[]; roads?: (TownId | null)[] }
  best?: number
}

const STATUS = { lobby: 'waiting', ride: 'playing', over: 'over' } as const
const errorTo = (to: number, code: RailErrorCode): RailOut => ({ to, msg: { t: 'error', code } })

export class RailRoomCore extends PartyCore<RailClientMsg, RailServerMsg, RailSeat, RailRoomData> {
  protected readonly maxPlayers = CREW
  private clock: number | null = null
  private touched = 0
  private resting = false
  private savedAt = 0
  private readonly acks: number[] = []
  private readonly teller = new Teller()

  static create(code: string, now: number): RailRoomCore {
    return new RailRoomCore({ code, seats: [], phase: 'lobby', ride: null, helper: true, fast: false, expiresAt: now + EXPIRY_MS, declined: [] })
  }

  static fromJSON(data: RailRoomData): RailRoomCore {
    return new RailRoomCore(structuredClone(data))
  }

  nextAlarm(): number {
    return this.d.expiresAt!
  }

  protected status() {
    return STATUS[this.d.phase]
  }

  /** On the way too: whoever is late gets out at the next station. */
  protected open(): boolean {
    return this.d.phase !== 'over'
  }

  protected place(seat: number) {
    const { unit, old } = this.d.seats[seat] ?? {}
    return { ...(unit === undefined ? {} : { unit }), ...(old ? { old } : {}) }
  }

  protected tick(): RailOut[] {
    return []
  }

  join(token: string, profile: Seat['profile'], now: number, tgId?: number | null, version?: number): Joined<RailServerMsg> {
    // It could not show the whole road. The app is a new one as soon as it is opened again.
    if (!version && this.d.phase === 'ride' && this.d.ride?.full) return { seat: null, error: 'started', out: [] }
    const joined = super.join(token, profile, now, tgId)
    const seat = joined.seat === null ? null : this.d.seats[joined.seat]
    if (seat && !!seat.old === !!version) {
      if (version) delete seat.old
      else seat.old = true
      if (this.d.phase === 'lobby') return { ...joined, out: this.broadcast() }
    }
    // Another device counts its touches anew.
    if (joined.seat !== null) this.acks[joined.seat] ??= 0
    return joined
  }

  /** The clock has to run: a ride goes on and somebody is there to see it. */
  get running(): boolean {
    return this.d.phase === 'ride' && !this.resting && this.d.seats.some((s) => s.online)
  }

  handle(seat: number, msg: RailClientMsg, now: number, rng: Rng): RailOut[] {
    const { d } = this
    switch (msg.t) {
      case 'hello':
        return [errorTo(seat, 'bad_message')]
      case 'set':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        Object.assign(d, { helper: msg.helper ?? d.helper, fast: msg.fast ?? d.fast, road: msg.road ?? d.road })
        return this.broadcast()
      case 'start': {
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        const seats = this.present(now).map((s, unit) => ({ ...s, unit }))
        const ride = newRide(seats.length, d.helper && seats.length < 3 ? 1 : 0, rng, paceFor(seats.length) * (d.fast ? FAST : 1), seats.some((s) => s.old) ? undefined : (d.road ?? 'rivne'))
        // The ride must not be deleted while it goes: a room waits an hour after its last start.
        Object.assign(d, { seats, phase: 'ride', ride, vote: undefined, expiresAt: now + EXPIRY_MS, declined: [] })
        this.acks.length = 0
        this.clock = null
        this.resting = false
        this.savedAt = now
        return this.broadcast()
      }
      case 'leave':
        if (d.phase !== 'lobby') return []
        d.seats.splice(seat, 1)
        return this.broadcast()
      case 'again':
        if (d.phase !== 'over') return []
        for (const s of d.seats) delete s.unit
        Object.assign(d, { phase: 'lobby', ride: null, expiresAt: now + EXPIRY_MS })
        return this.broadcast()
      case 'vote':
        if (!d.vote || d.seats[seat].unit === undefined || !d.ride) return []
        if (msg.tool && d.ride.offer.includes(msg.tool)) d.vote.by[seat] = msg.tool
        if (msg.road && d.ride.roads?.includes(msg.road)) (d.vote.roads ??= [])[seat] = msg.road
        this.touched = now
        return this.broadcast()
      case 'touch':
      case 'draw':
        this.hear(seat, msg, now)
        return []
    }
  }

  /** What comes many times a ride. True if there is nothing to store or tell at once: the next tick tells it. */
  hear(seat: number, msg: RailClientMsg, now: number): boolean {
    if (msg.t !== 'touch' && msg.t !== 'draw') return false
    const { ride, phase, seats } = this.d
    if (phase !== 'ride' || !ride) return true
    this.touched = now
    this.resting = false
    this.acks[seat] = msg.n
    const { unit } = seats[seat]
    if (unit !== undefined) (msg.t === 'touch' ? touch : draw)(ride, unit, msg.x, msg.y)
    return true
  }

  /** Moves the ride up to now. `save`: the room should be stored. */
  run(now: number, rng: Rng): { out: RailOut[]; save: boolean } {
    const { d } = this
    const { ride } = d
    if (!this.running || !ride) {
      this.clock = null // paused
      return { out: [], save: false }
    }
    // The first tick, or the first after a pause; whoever has missed the pause gets the whole again.
    if (this.clock === null) {
      this.clock = this.touched = now
      return { out: this.broadcast(), save: true }
    }
    if (now - this.touched > REST_MS) {
      this.resting = true
      this.clock = null
      return { out: this.broadcast(), save: true }
    }
    const ticks = Math.min(MOST_TICKS, Math.floor((now - this.clock) / TICK_MS))
    if (!ticks) return { out: [], save: false }
    this.clock = ticks === MOST_TICKS ? now : this.clock + ticks * TICK_MS
    if (ride.phase === 'station') return this.vote(ticks * TICK_MS, rng)
    for (const s of d.seats) if (s.unit !== undefined) lead(ride, s.unit, !s.online && now - (s.goneAt ?? 0) >= GONE_MS)
    for (let i = 0; i < ticks; i++) tick(ride, rng, help)
    if (ride.phase !== 'ride') {
      if (d.ride!.phase === 'station') d.vote = { left: VOTE_MS, by: d.seats.map(() => null) }
      else Object.assign(d, { phase: 'over', best: Math.max(d.best ?? 0, pointsOf(ride)), expiresAt: now + EXPIRY_MS })
      return { out: this.broadcast(), save: true }
    }
    const save = now - this.savedAt >= SAVE_MS
    if (save) {
      this.savedAt = now
      d.expiresAt = now + EXPIRY_MS
    }
    const news = this.teller.news(ride)
    // What has been told is taken away, but not from the message.
    ride.events = []
    return { out: d.seats.map((_, to) => ({ to, msg: { t: 'news', news, ack: this.acks[to] ?? 0 } })), save }
  }

  /** All have chosen, or the time is up. Without a majority the host decides, and else the lot. */
  private vote(ms: number, rng: Rng): { out: RailOut[]; save: boolean } {
    const { d } = this
    const ride = d.ride!
    const vote = (d.vote ??= { left: VOTE_MS, by: [] })
    vote.left -= ms
    const roads = ride.roads ?? []
    const waits = d.seats.some((s, i) => s.online && s.unit !== undefined && (!vote.by[i] || (roads.length > 1 && !vote.roads?.[i])))
    if (waits && vote.left > 0) return { out: [], save: false }
    const chosen = <T,>(from: readonly T[], by: readonly (T | null | undefined)[]): T => {
      const votes = (what: T) => by.filter((t) => t === what).length
      const most = Math.max(...from.map(votes))
      const best = from.filter((t) => votes(t) === most)
      const host = by[this.host()]
      return host && best.includes(host) ? host : best[Math.floor(rng() * best.length)]
    }
    const tool = chosen(ride.offer, vote.by)
    goOn(ride, tool, rng, roads.length ? chosen(roads, vote.roads ?? []) : undefined)
    d.vote = undefined
    for (const s of d.seats) {
      if (s.unit !== undefined || !s.online) continue
      const unit = comeOut(ride, false, d.seats.map((o) => o.unit))
      if (unit >= 0) s.unit = unit
    }
    return { out: this.broadcast(), save: true }
  }

  protected broadcast(): RailOut[] {
    const { d } = this
    // A copy: the events are told once, and the room goes on without them.
    const ride = d.ride && { ...d.ride }
    if (d.ride) {
      this.teller.told(d.ride)
      d.ride.events = []
    }
    const room = {
      code: d.code,
      phase: d.phase,
      host: this.host(),
      players: d.seats.map((s) => ({ ...s.profile, online: s.online, ...(s.unit === undefined ? {} : { unit: s.unit }), ...(s.old ? { old: true as const } : {}) })),
      helper: d.helper,
      fast: d.fast,
      ...(d.road ? { road: d.road } : {}),
      ride,
      ...(d.vote ? { vote: { left: d.vote.left, by: d.seats.map((_, i) => d.vote!.by[i] ?? null), roads: d.seats.map((_, i) => d.vote!.roads?.[i] ?? null) } } : {}),
      ...(this.resting ? { rest: true } : {}),
      ...(d.best === undefined ? {} : { best: d.best }),
      ...(d.declined.length && d.phase === 'lobby' ? { declined: d.declined } : {}),
    }
    return d.seats.map((_, you) => ({ to: you, msg: { t: 'room', room: { ...room, you, ack: this.acks[you] ?? 0 } } }))
  }
}
