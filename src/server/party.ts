/**
 * What the rooms of the games for a company share: seats known by a secret token, coming back, the host, and the
 * friends who declined. Pure: time is passed in, and outgoing messages are returned per seat.
 */
import type { Rng } from '../engine/types'
import type { Profile } from '../shared/protocol'

export const EXPIRY_MS = 60 * 60 * 1000 // unstarted and finished rooms
export const GRACE_MS = 1500 // what was sent at the last second still counts
export const AWAY_MS = 60 * 1000 // gone this briefly, a player is still in: they are sending the link in a chat

export interface Out<Msg> {
  to: number
  msg: Msg
}

export interface Seat {
  token: string // secret: identifies the seat, never sent to anyone
  profile: Profile
  tgId?: number // verified Telegram account, never sent to anyone
  online: boolean
  goneAt?: number // when the player last went offline
}

export interface PartyData<S extends Seat = Seat> {
  code: string
  seats: S[]
  expiresAt: number | null // set while not playing
  declined: string[]
}

export interface PartyReport {
  code: string
  status: 'waiting' | 'playing' | 'over'
  full: boolean
  players: (Profile & { id: number })[]
}

export type Joined<Msg> = { seat: number; out: Out<Msg>[] } | { seat: null; error: 'full' | 'started'; out: Out<Msg>[] }

export abstract class PartyCore<ClientMsg, ServerMsg, S extends Seat, D extends PartyData<S>> {
  protected constructor(protected readonly d: D) {}

  protected abstract readonly maxPlayers: number
  protected abstract status(): PartyReport['status']
  /** Whether a new player may take a seat. */
  protected open(): boolean {
    return this.status() === 'waiting'
  }
  /** What a seat holds besides the player: of the one at `seat`, or for a new one. */
  protected abstract place(seat: number): Omit<S, keyof Seat>
  protected abstract broadcast(now: number): Out<ServerMsg>[]
  /** What only a player who has just come needs. */
  protected replay(_seat: number): Out<ServerMsg>[] {
    return []
  }
  /** Called once a player is gone, before the others are told. */
  protected left(_seat: number, _now: number): Out<ServerMsg>[] | null {
    return null
  }
  abstract handle(seat: number, msg: ClientMsg, now: number, rng: Rng): Out<ServerMsg>[]
  /** When `alarm` next has something to do. */
  abstract nextAlarm(): number
  protected abstract tick(now: number, rng: Rng): Out<ServerMsg>[]

  toJSON(): D {
    return this.d
  }

  expired(now: number): boolean {
    return this.d.expiresAt !== null && now >= this.d.expiresAt
  }

  alarm(now: number, rng: Rng): { out: Out<ServerMsg>[]; expired: boolean } {
    return { out: this.tick(now, rng), expired: this.expired(now) }
  }

  seatOf(token: string): number | null {
    const seat = this.d.seats.findIndex((s) => s.token === token)
    return seat < 0 ? null : seat
  }

  report(): PartyReport {
    const { code, seats } = this.d
    const players = seats.flatMap((s) => (s.tgId ? [{ id: s.tgId, ...s.profile }] : []))
    return { code, status: this.status(), full: seats.length >= this.maxPlayers, players }
  }

  /** Seats a new token, or returns its seat on reconnect. */
  join(token: string, profile: Profile, now: number, tgId?: number | null): Joined<ServerMsg> {
    const { d } = this
    let seat = this.seatOf(token)
    // The same player on another device takes their own seat over.
    if (seat === null && tgId) {
      const found = d.seats.findIndex((s) => s.tgId === tgId)
      if (found >= 0) seat = found
    }
    if (seat === null) {
      if (!this.open()) return { seat: null, error: 'started', out: [] }
      if (d.seats.length >= this.maxPlayers) return { seat: null, error: 'full', out: [] }
      seat = d.seats.length
    }
    // A later connection may come without launch data, or with data too old to trust.
    const account = tgId ?? d.seats[seat]?.tgId
    // Whoever has come after all has not declined.
    d.declined = d.declined.filter((nick) => nick !== profile.nick)
    d.seats[seat] = { ...this.place(seat), token, profile, online: true, ...(account === undefined ? {} : { tgId: account }) } as S
    return { seat, out: [...this.broadcast(now), ...this.replay(seat)] }
  }

  disconnect(seat: number, now: number): Out<ServerMsg>[] {
    if (!this.d.seats[seat]?.online) return []
    this.d.seats[seat].online = false
    this.d.seats[seat].goneAt = now
    return this.left(seat, now) ?? this.broadcast(now)
  }

  /** Restores the online flags after a restart, without telling anyone. */
  setOnline(seat: number, online: boolean): void {
    this.d.seats[seat].online = online
  }

  /** An invited friend cannot play now. */
  setDeclined(nick: string, now: number): Out<ServerMsg>[] {
    if (!this.d.declined.includes(nick)) this.d.declined.push(nick)
    return this.broadcast(now)
  }

  /** The friend is called again. */
  clearDeclined(nick: string, now: number): Out<ServerMsg>[] {
    this.d.declined = this.d.declined.filter((n) => n !== nick)
    return this.broadcast(now)
  }

  protected host(): number {
    return Math.max(0, this.d.seats.findIndex((s) => s.online))
  }

  /** Those who take part if the match starts now. */
  protected present(now: number): S[] {
    return this.d.seats.filter((s) => s.online || now - (s.goneAt ?? 0) < AWAY_MS)
  }
}
