/**
 * The rules of one room of the broken phone: seats, the steps and their clock, the reveal and expiry.
 * Pure: time and randomness are passed in, and outgoing messages are returned per seat.
 * A seat is an index into `seats`; it moves when somebody leaves before the start, so sockets are known by token.
 */
import type { Rng } from '../engine/types'
import { takePhrase } from '../phone/deck'
import type { Drawing } from '../phone/draw'
import { allReady, closeStep, createMatch, isOver, put, STEP_MS, taskOf } from '../phone/rules'
import { MAX_PLAYERS, MIN_PLAYERS, type Match, type Value } from '../phone/types'
import type { PhoneClientMsg, PhoneErrorCode, PhoneServerMsg, PhoneSnapshot } from '../shared/phoneProtocol'
import type { Profile } from '../shared/protocol'

export const EXPIRY_MS = 60 * 60 * 1000 // unstarted and finished rooms
export const GRACE_MS = 1500 // a draft sent at the last second still counts
export const AWAY_MS = 60 * 1000 // gone this briefly, a player is still in: they are sending the link in a chat
export const TAKEOVER_MS = 15 * 1000 // a host who has not turned the page for this long has stepped away

export interface PhoneOut {
  to: number
  msg: PhoneServerMsg
}

interface Seat {
  token: string // secret: identifies the seat, never sent to anyone
  profile: Profile
  tgId?: number // verified Telegram account, never sent to anyone
  online: boolean
  goneAt?: number // when the player last went offline
}

export interface PhoneRoomData {
  code: string
  seats: Seat[]
  phase: PhoneSnapshot['phase']
  match: Match | null
  deadline: number | null // end of the current step
  expiresAt: number | null // set while not playing
  used: number[] // phrases of the deck already given out
  reveal: { chain: number; count: number; at: number } | null // at: when the last page was opened
  declined: string[]
}

export interface PhoneReport {
  code: string
  status: 'waiting' | 'playing' | 'over'
  full: boolean
  players: { id: number; nick: string; avatar: number }[]
}

const STATUS = { lobby: 'waiting', play: 'playing', reveal: 'over' } as const
const errorTo = (to: number, code: PhoneErrorCode): PhoneOut => ({ to, msg: { t: 'error', code } })

export class PhoneRoomCore {
  private constructor(private readonly d: PhoneRoomData) {}

  static create(code: string, now: number): PhoneRoomCore {
    return new PhoneRoomCore({ code, seats: [], phase: 'lobby', match: null, deadline: null, expiresAt: now + EXPIRY_MS, used: [], reveal: null, declined: [] })
  }

  static fromJSON(data: PhoneRoomData): PhoneRoomCore {
    return new PhoneRoomCore(structuredClone(data))
  }

  toJSON(): PhoneRoomData {
    return this.d
  }

  expired(now: number): boolean {
    return this.d.expiresAt !== null && now >= this.d.expiresAt
  }

  /** When `alarm` next has something to do. */
  nextAlarm(): number {
    return this.d.deadline !== null ? this.d.deadline + GRACE_MS : this.d.expiresAt!
  }

  seatOf(token: string): number | null {
    const seat = this.d.seats.findIndex((s) => s.token === token)
    return seat < 0 ? null : seat
  }

  report(): PhoneReport {
    const { code, phase, seats } = this.d
    const players = seats.flatMap((s) => (s.tgId ? [{ id: s.tgId, ...s.profile }] : []))
    return { code, status: STATUS[phase], full: seats.length >= MAX_PLAYERS, players }
  }

  /** Seats a new token, or returns its seat on reconnect. */
  join(token: string, profile: Profile, now: number, tgId?: number | null): { seat: number; out: PhoneOut[] } | { seat: null; error: 'full' | 'started'; out: PhoneOut[] } {
    const { d } = this
    let seat = this.seatOf(token)
    // The same player on another device takes their own seat over.
    if (seat === null && tgId) {
      const found = d.seats.findIndex((s) => s.tgId === tgId)
      if (found >= 0) seat = found
    }
    if (seat === null) {
      if (d.phase !== 'lobby') return { seat: null, error: 'started', out: [] }
      if (d.seats.length >= MAX_PLAYERS) return { seat: null, error: 'full', out: [] }
      seat = d.seats.length
    }
    // A later connection may come without launch data, or with data too old to trust.
    const account = tgId ?? d.seats[seat]?.tgId
    // Whoever has come after all has not declined.
    d.declined = d.declined.filter((nick) => nick !== profile.nick)
    d.seats[seat] = { token, profile, online: true, ...(account === undefined ? {} : { tgId: account }) }
    return { seat, out: [...this.broadcast(now), ...this.replay(seat)] }
  }

  disconnect(seat: number, now: number): PhoneOut[] {
    if (!this.d.seats[seat]?.online) return []
    this.d.seats[seat].online = false
    this.d.seats[seat].goneAt = now
    return this.broadcast(now)
  }

  /** Restores the online flags after a restart, without telling anyone. */
  setOnline(seat: number, online: boolean): void {
    this.d.seats[seat].online = online
  }

  /** An invited friend cannot play now. */
  setDeclined(nick: string, now: number): PhoneOut[] {
    if (!this.d.declined.includes(nick)) this.d.declined.push(nick)
    return this.broadcast(now)
  }

  /** The friend is called again. */
  clearDeclined(nick: string, now: number): PhoneOut[] {
    this.d.declined = this.d.declined.filter((n) => n !== nick)
    return this.broadcast(now)
  }

  handle(seat: number, msg: PhoneClientMsg, now: number, rng: Rng): PhoneOut[] {
    // A late alarm must not let a message slip in after the deadline.
    const out = this.tick(now, rng)
    const { d } = this
    switch (msg.t) {
      case 'hello':
        return [...out, errorTo(seat, 'bad_message')]
      case 'start':
        return [...out, ...this.start(seat, now, rng)]
      case 'leave':
        if (d.phase !== 'lobby') return out
        d.seats.splice(seat, 1)
        return this.broadcast(now)
      case 'put':
        return [...out, ...this.put(seat, msg, now, rng)]
      case 'next':
        return [...out, ...this.next(seat, msg, now)]
      case 'again':
        if (d.phase !== 'reveal' || !this.mayTurn(seat, now) || !this.allShown()) return out
        d.phase = 'lobby'
        d.match = d.reveal = null
        d.expiresAt = now + EXPIRY_MS
        return [...out, ...this.broadcast(now)]
    }
  }

  alarm(now: number, rng: Rng): { out: PhoneOut[]; expired: boolean } {
    return { out: this.tick(now, rng), expired: this.expired(now) }
  }

  private host(): number {
    return Math.max(0, this.d.seats.findIndex((s) => s.online))
  }

  private phrases(rng: Rng): () => string {
    return () => {
      const taken = takePhrase(this.d.used, rng)
      this.d.used = taken.used
      return taken.phrase
    }
  }

  private start(seat: number, now: number, rng: Rng): PhoneOut[] {
    const { d } = this
    if (d.phase !== 'lobby' || seat !== this.host()) return []
    if (d.seats.filter((s) => s.online).length < MIN_PLAYERS) return [errorTo(seat, 'alone')]
    const present = d.seats.filter((s) => s.online || now - (s.goneAt ?? 0) < AWAY_MS)
    d.seats = present
    d.match = createMatch(present.length, this.phrases(rng))
    d.phase = 'play'
    d.expiresAt = null
    d.declined = []
    d.deadline = now + STEP_MS[taskOf(d.match, 0).kind]
    return this.broadcast(now)
  }

  private put(seat: number, msg: Extract<PhoneClientMsg, { t: 'put' }>, now: number, rng: Rng): PhoneOut[] {
    const { d } = this
    if (d.phase !== 'play') return []
    const before = d.match!.pending[seat]?.ready ?? false
    const match = put(d.match!, seat, msg.step, msg.value, msg.ready)
    if (match === d.match) return []
    d.match = match
    if (allReady(match)) return this.advance(now, rng)
    return before === msg.ready ? [] : this.broadcast(now)
  }

  private mayTurn(seat: number, now: number): boolean {
    return seat === this.host() || now - this.d.reveal!.at >= TAKEOVER_MS
  }

  private next(seat: number, after: { chain: number; count: number }, now: number): PhoneOut[] {
    const { d } = this
    if (d.phase !== 'reveal' || !this.mayTurn(seat, now) || this.allShown()) return []
    const { chain, count } = d.reveal!
    if (after.chain !== chain || after.count !== count) return []
    d.reveal = count < d.match!.chains[chain].length ? { chain, count: count + 1, at: now } : { chain: chain + 1, count: 1, at: now }
    d.expiresAt = now + EXPIRY_MS
    return [...this.broadcast(now), ...this.latest()]
  }

  private allShown(): boolean {
    const { match, reveal } = this.d
    return reveal!.chain === match!.chains.length - 1 && reveal!.count === match!.chains[reveal!.chain].length
  }

  /** Ends the current step if its time is up. */
  private tick(now: number, rng: Rng): PhoneOut[] {
    const { d } = this
    return d.deadline !== null && now >= d.deadline + GRACE_MS ? this.advance(now, rng) : []
  }

  private advance(now: number, rng: Rng): PhoneOut[] {
    const { d } = this
    d.match = closeStep(d.match!, this.phrases(rng))
    if (!isOver(d.match)) {
      d.deadline = now + STEP_MS[taskOf(d.match, 0).kind]
      return this.broadcast(now)
    }
    d.phase = 'reveal'
    d.deadline = null
    d.expiresAt = now + EXPIRY_MS
    d.reveal = { chain: 0, count: 1, at: now }
    return [...this.broadcast(now), ...this.latest()]
  }

  private entry(index: number): PhoneServerMsg {
    const { chain } = this.d.reveal!
    return { t: 'entry', chain, index, entry: this.d.match!.chains[chain][index] }
  }

  /** The entry just opened, for everyone. */
  private latest(): PhoneOut[] {
    const msg = this.entry(this.d.reveal!.count - 1)
    return this.d.seats.map((_, to) => ({ to, msg }))
  }

  /** Everything opened of the current chain, for a player who has just come. */
  private replay(to: number): PhoneOut[] {
    if (this.d.phase !== 'reveal') return []
    return Array.from({ length: this.d.reveal!.count }, (_, i) => ({ to, msg: this.entry(i) }))
  }

  private snapshot(you: number, now: number): PhoneSnapshot {
    const { d } = this
    const { match, phase, reveal } = d
    return {
      code: d.code,
      phase,
      you,
      host: this.host(),
      players: d.seats.map((s, i) => ({ ...s.profile, online: s.online, ready: match?.pending[i]?.ready ?? false })),
      task: phase === 'play' ? { ...taskOf(match!, you), steps: match!.steps, draft: match!.pending[you]?.value ?? null } : null,
      reveal: reveal && { chain: reveal.chain, count: reveal.count, chains: match!.chains.length, length: match!.chains[reveal.chain].length, takeoverIn: Math.max(0, reveal.at + TAKEOVER_MS - now) },
      deadline: d.deadline,
      now,
      ...(d.declined.length && phase === 'lobby' ? { declined: d.declined } : {}),
    }
  }

  private broadcast(now: number): PhoneOut[] {
    return this.d.seats.map((_, to) => ({ to, msg: { t: 'room', room: this.snapshot(to, now) } }))
  }
}

/** Calls `swap` for every drawing of the room, with the key it is kept under, and returns the data with the results. */
function mapDrawings(data: PhoneRoomData, swap: (key: string, drawing: Drawing) => Drawing): PhoneRoomData {
  const { match } = data
  if (!match) return data
  const at = (key: string, value: Value): Value => (Array.isArray(value) ? swap(key, value) : value)
  return {
    ...data,
    match: {
      ...match,
      chains: match.chains.map((chain, c) => chain.map((e, s) => ({ ...e, value: at(`d:${c}:${s}`, e.value) }))),
      pending: match.pending.map((p, i) => p && { ...p, value: at(`d:p:${i}`, p.value) }),
    },
  }
}

/** Drawings are too big to sit in one stored value: they are kept apart. */
export function detach(data: PhoneRoomData): { data: PhoneRoomData; drawings: Map<string, Drawing> } {
  const drawings = new Map<string, Drawing>()
  const bare = mapDrawings(data, (key, drawing) => {
    if (drawing.length) drawings.set(key, drawing)
    return []
  })
  return { data: bare, drawings }
}

export const attach = (data: PhoneRoomData, drawings: Map<string, Drawing>): PhoneRoomData =>
  mapDrawings(data, (key) => drawings.get(key) ?? [])
