/**
 * The rules of one online room: seats, the game, the turn clock, rematch and expiry.
 * Pure: time and randomness are passed in, and outgoing messages are returned per seat.
 */
import {
  CONFIG,
  sizeRules,
  applyAction,
  createGame,
  eventsFor,
  finishTurn,
  forfeit,
  GameError,
  viewFor,
  type Action,
  type GameEvent,
  type GameState,
  type MapId,
  type PlayerId,
  type Rng,
} from '../engine'
import { getMap } from '../maps'
import type { ClientMsg, Profile, RoomInfo, RoomSnapshot, ServerMsg } from '../shared/protocol'
import type { RoomReport } from './HubCore'

export const TURN_MS = 90_000
/** On a large map a turn has more attacks. */
export const LARGE_MAP_TURN_MS = 120_000

const turnMs = (mapId: MapId) => (sizeRules(getMap(mapId).territories.length) === CONFIG.largeMap ? LARGE_MAP_TURN_MS : TURN_MS)
export const EXPIRY_MS = 60 * 60 * 1000 // unstarted and finished rooms
const TIMEOUTS_TO_FORFEIT = 3
const EMOTE_GAP_MS = 1000
const SEATS = [0, 1] as const

export interface Out {
  to: PlayerId
  msg: ServerMsg
}

interface Seat {
  token: string // secret: identifies the seat, never sent to anyone
  profile: Profile
  tgId?: number // verified Telegram account, never sent to anyone
}

export interface RoomData {
  code: string
  mapId: MapId
  seats: [Seat | null, Seat | null]
  online: [boolean, boolean]
  game: GameState | null
  version: number // bumped on every change of the game
  deadline: number | null // end of the current turn
  expiresAt: number | null // set while unstarted or finished
  missed: [number, number] // consecutive timed-out turns
  rematch: [boolean, boolean]
  lastEmote: [number, number]
  friendly?: boolean // made to play with a friend: the hub follows it
  declined?: string // the nick of the invited friend who cannot play now
}

const other = (seat: PlayerId): PlayerId => (seat === 0 ? 1 : 0)
const errorTo = (to: PlayerId, code: Extract<ServerMsg, { t: 'error' }>['code']): Out => ({ to, msg: { t: 'error', code } })

export class RoomCore {
  private constructor(private readonly d: RoomData) {}

  static create(code: string, mapId: MapId, now: number, friendly = false): RoomCore {
    return new RoomCore({
      code,
      mapId,
      seats: [null, null],
      online: [false, false],
      game: null,
      version: 0,
      deadline: null,
      expiresAt: now + EXPIRY_MS,
      missed: [0, 0],
      rematch: [false, false],
      lastEmote: [0, 0],
      ...(friendly ? { friendly } : {}),
    })
  }

  static fromJSON(data: RoomData): RoomCore {
    return new RoomCore(structuredClone(data))
  }

  toJSON(): RoomData {
    return this.d
  }

  expired(now: number): boolean {
    return this.d.expiresAt !== null && now >= this.d.expiresAt
  }

  info(): RoomInfo {
    const { mapId, game, seats } = this.d
    const status = !game ? 'waiting' : game.phase === 'over' ? 'over' : 'playing'
    return { status, mapId, host: seats[0]?.profile ?? null }
  }

  /** What the hub should know; null for a room of the quick match. */
  report(): RoomReport | null {
    const { d } = this
    if (!d.friendly) return null
    const who = (i: PlayerId) => {
      const seat = d.seats[i]
      return seat && { ...seat.profile, id: seat.tgId ?? null, online: d.online[i] }
    }
    return { code: d.code, mapId: d.mapId, status: this.info().status, players: [who(0), who(1)], winner: d.game?.winner ?? null }
  }

  /** The invited friend cannot play now; null once another invitation is sent. */
  setDeclined(nick: string | null, now: number): Out[] {
    if (nick === null) delete this.d.declined
    else this.d.declined = nick
    return this.broadcast(now)
  }

  /** When `alarm` next has something to do. */
  nextAlarm(): number {
    return (this.d.deadline ?? this.d.expiresAt)!
  }

  /** Seats a new token, or returns its seat on reconnect. */
  join(token: string, profile: Profile, now: number, rng: Rng, tgId?: number | null): { seat: PlayerId; out: Out[] } | { seat: null; error: 'full'; out: Out[] } {
    const { d } = this
    let seat: PlayerId | undefined = SEATS.find((i) => d.seats[i]?.token === token)
    // The same player on another device takes their own seat over, not the friend's.
    if (tgId) seat ??= SEATS.find((i) => d.seats[i]?.tgId === tgId)
    seat ??= SEATS.find((i) => d.seats[i] === null)
    if (seat === undefined) return { seat: null, error: 'full', out: [] }
    const out = this.tick(now, rng)
    // A later connection may come without launch data, or with data too old to trust.
    const account = tgId ?? d.seats[seat]?.tgId
    d.seats[seat] = { token, profile, ...(account === undefined ? {} : { tgId: account }) }
    d.online[seat] = true
    if (!d.game && d.seats[0] && d.seats[1]) this.start(now, rng)
    return { seat, out: [...out, ...this.broadcast(now)] }
  }

  disconnect(seat: PlayerId, now: number): Out[] {
    if (!this.d.online[seat]) return []
    this.d.online[seat] = false
    return this.broadcast(now)
  }

  /** Restores the online flags after a restart, without telling anyone. */
  setOnline(seat: PlayerId, online: boolean): void {
    this.d.online[seat] = online
  }

  handle(seat: PlayerId, msg: ClientMsg, now: number, rng: Rng): Out[] {
    // A late alarm must not let an action slip in after the deadline.
    const out = this.tick(now, rng)
    switch (msg.t) {
      case 'hello':
        return [...out, errorTo(seat, 'bad_message')]
      case 'action':
        return [...out, ...this.act(seat, msg.version, msg.action, now, rng)]
      case 'emote':
        if (now - this.d.lastEmote[seat] < EMOTE_GAP_MS) return out
        this.d.lastEmote[seat] = now
        return [...out, ...SEATS.map((to): Out => ({ to, msg: { t: 'emote', from: seat, emote: msg.emote } }))]
      case 'rematch':
        return [...out, ...this.askRematch(seat, now, rng)]
      case 'leave':
        if (this.d.game) return out
        this.d.seats[seat] = null
        this.d.online[seat] = false
        return this.broadcast(now)
    }
  }

  alarm(now: number, rng: Rng): { out: Out[]; expired: boolean } {
    return { out: this.tick(now, rng), expired: this.expired(now) }
  }

  private act(seat: PlayerId, version: number, action: Action, now: number, rng: Rng): Out[] {
    const { d } = this
    if (!d.game) return [errorTo(seat, 'illegal')]
    if (version !== d.version) return [errorTo(seat, 'stale')]
    let result
    try {
      result = applyAction(getMap(d.mapId), d.game, seat, action, rng)
    } catch (error) {
      if (error instanceof GameError) return [errorTo(seat, 'illegal')]
      throw error
    }
    d.missed[seat] = 0
    this.advance(result.state, now)
    return this.broadcast(now, result.events)
  }

  /** Ends the current turn if its time is up. */
  private tick(now: number, rng: Rng): Out[] {
    const { d } = this
    if (!d.game || d.deadline === null || now < d.deadline) return []
    const player = d.game.current
    d.missed[player]++
    if (d.missed[player] >= TIMEOUTS_TO_FORFEIT) {
      this.advance(forfeit(d.game, player, 'timeout'), now)
      return this.broadcast(now, [{ t: 'over', winner: other(player) }])
    }
    const { state, events } = finishTurn(getMap(d.mapId), d.game, rng)
    this.advance(state, now)
    return this.broadcast(now, events)
  }

  /** Takes a new game state: bumps the version and moves the clock when the turn passes. */
  private advance(state: GameState, now: number): void {
    const { d } = this
    const newTurn = state.current !== d.game!.current
    d.game = state
    d.version++
    if (state.phase === 'over') {
      d.deadline = null
      d.expiresAt = now + EXPIRY_MS
    } else if (newTurn) {
      d.deadline = now + turnMs(d.mapId)
    }
  }

  private start(now: number, rng: Rng, first?: PlayerId): void {
    const { d } = this
    d.game = createGame(getMap(d.mapId), rng, first)
    d.version++
    d.deadline = now + turnMs(d.mapId)
    d.expiresAt = null
    d.missed = [0, 0]
    d.rematch = [false, false]
  }

  private askRematch(seat: PlayerId, now: number, rng: Rng): Out[] {
    const { d } = this
    if (d.game?.phase !== 'over') return [errorTo(seat, 'illegal')]
    if (d.rematch[seat]) return []
    d.rematch[seat] = true
    if (d.rematch[0] && d.rematch[1]) this.start(now, rng, other(d.game.first))
    return this.broadcast(now)
  }

  private snapshot(seat: PlayerId, now: number): RoomSnapshot {
    const { d } = this
    const info = (i: PlayerId) => {
      const taken = d.seats[i]
      return taken && { ...taken.profile, online: d.online[i] }
    }
    return {
      code: d.code,
      mapId: d.mapId,
      status: !d.game ? 'waiting' : d.game.phase === 'over' ? 'over' : 'playing',
      seat,
      players: [info(0), info(1)],
      rematch: [...d.rematch],
      view: d.game && viewFor(d.game, seat),
      version: d.version,
      deadline: d.deadline,
      now,
      ...(d.declined && !d.game ? { declined: d.declined } : {}),
    }
  }

  private broadcast(now: number, events: GameEvent[] = []): Out[] {
    return SEATS.filter((i) => this.d.seats[i]).map((to) => ({
      to,
      msg: { t: 'room', room: this.snapshot(to, now), events: eventsFor(events, to) },
    }))
  }
}
