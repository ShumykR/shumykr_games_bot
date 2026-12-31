/**
 * The rules of one room of the crowd: three rounds, points, rivals of the computer, and what guests learn from the players.
 * Pure: time is passed in, and outgoing messages are returned per seat.
 */
import { beat, BEAT, expose, go, habitOf, lead, likesOf, newFair, newsFor, resultsOf, ring, viewFor, type Fair, type FairView, type Habit } from '../crowd/fair'
import { BOTS, NERVE, Rival } from '../crowd/rival'
import type { Rng } from '../engine/types'
import { CROWD_ROUNDS, FILL, MAX_CROWD, type CrowdClientMsg, type CrowdName, type CrowdServerMsg, type CrowdSnapshot } from '../shared/crowdProtocol'
import { EXPIRY_MS, PartyCore, type Joined, type Out, type PartyData, type Seat } from './party'
import type { Profile } from '../shared/protocol'

export const BEAT_MS = BEAT * 1000
const SAVE_MS = 5000
const MOST_BEATS = 8 // a stalled server does not leap ahead
const FEW_STEPS = 3 // whoever walked less has shown no habit

export type CrowdOut = Out<CrowdServerMsg>
export interface CrowdSeat extends Seat {
  score?: number
  /** The seat at the fair in this round. */
  plays?: number
}
export interface CrowdRoomData extends PartyData<CrowdSeat> {
  phase: CrowdSnapshot['phase']
  round: number
  bots: number // as many as the host wants; fewer if there is no room for them
  scores: number[] // of the computer
  fair: Fair | null // as last saved
  habits: { player: number; habit: Habit }[]
}

const STATUS = { lobby: 'waiting', round: 'playing', pause: 'playing', over: 'over' } as const

export class CrowdRoomCore extends PartyCore<CrowdClientMsg, CrowdServerMsg, CrowdSeat, CrowdRoomData> {
  protected readonly maxPlayers = MAX_CROWD
  /** What each player was told last. Lost with the server: then they are told everything again. */
  private told: (FairView | undefined)[] = []
  private rivals: Rival[] = []
  private clock: number | null = null
  private savedAt = 0

  static create(code: string, now: number): CrowdRoomCore {
    return new CrowdRoomCore({ code, seats: [], phase: 'lobby', round: 0, bots: 2, scores: [], fair: null, habits: [], expiresAt: now + EXPIRY_MS, declined: [] })
  }

  static fromJSON(data: CrowdRoomData): CrowdRoomCore {
    return new CrowdRoomCore(structuredClone(data))
  }

  nextAlarm(): number {
    return this.d.expiresAt!
  }

  protected status() {
    return STATUS[this.d.phase]
  }

  /** Whoever comes late plays from the next round. */
  protected open(): boolean {
    return this.d.phase !== 'over'
  }

  protected place(seat: number) {
    const { score, plays } = this.d.seats[seat] ?? {}
    return { ...(score === undefined ? {} : { score }), ...(plays === undefined ? {} : { plays }) }
  }

  protected tick(): CrowdOut[] {
    return []
  }

  /** The clock has to run: a round goes on and somebody is there to see it. */
  get running(): boolean {
    return this.d.phase === 'round' && this.d.seats.some((s) => s.online)
  }

  /** During a round only the one who comes hears of it. */
  join(token: string, profile: Profile, now: number, tgId?: number | null): Joined<CrowdServerMsg> {
    const joined = super.join(token, profile, now, tgId)
    if (joined.seat === null || this.d.phase !== 'round') return joined
    const { plays } = this.d.seats[joined.seat]
    if (plays !== undefined) lead(this.d.fair!, plays, false, Math.random)
    return { ...joined, out: joined.out.filter((o) => o.to === joined.seat) }
  }

  protected replay(seat: number): CrowdOut[] {
    return this.d.phase === 'round' ? this.whole(seat) : []
  }

  /** Nobody is told that a phone is gone: the computer leads its guest. */
  protected left(seat: number): CrowdOut[] | null {
    if (this.d.phase !== 'round') return null
    const { plays } = this.d.seats[seat]
    if (plays !== undefined) lead(this.d.fair!, plays, true, Math.random)
    return []
  }

  setOnline(seat: number, online: boolean): void {
    super.setOnline(seat, online)
    const { plays } = this.d.seats[seat]
    if (this.d.phase === 'round' && plays !== undefined && !!this.d.fair!.seats[plays].away === online) lead(this.d.fair!, plays, !online, Math.random)
  }

  handle(seat: number, msg: CrowdClientMsg, now: number, rng: Rng): CrowdOut[] {
    const { d } = this
    switch (msg.t) {
      case 'hello':
        return [{ to: seat, msg: { t: 'error', code: 'bad_message' } }]
      case 'start':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        d.seats = this.present(now)
        for (const s of d.seats) delete s.score
        if (d.seats.length + this.bots() < 2) return this.broadcast()
        Object.assign(d, { round: 0, scores: [], habits: [], declined: [] })
        return this.begin(now, rng)
      case 'next':
        if (d.phase !== 'pause' || seat !== this.host()) return []
        d.round++
        return this.begin(now, rng)
      case 'bots':
        if (d.phase !== 'lobby' || seat !== this.host()) return []
        d.bots = msg.n
        return this.broadcast()
      case 'leave':
        if (d.phase !== 'lobby') return []
        d.seats.splice(seat, 1)
        return this.broadcast()
      case 'again':
        if (d.phase !== 'over') return []
        Object.assign(d, { phase: 'lobby', round: 0, scores: [], habits: [], fair: null, expiresAt: now + EXPIRY_MS })
        for (const s of d.seats) {
          delete s.score
          delete s.plays
        }
        return this.broadcast()
      default:
        this.hear(seat, msg, rng)
        return []
    }
  }

  /** What a player does at the fair: the others see it on the next beat. True if there is nothing to store or tell. */
  hear(seat: number, msg: CrowdClientMsg, rng: Rng): boolean {
    if (msg.t !== 'go' && msg.t !== 'expose' && msg.t !== 'ring') return false
    const { plays } = this.d.seats[seat]
    const { fair } = this.d
    if (this.d.phase !== 'round' || !fair || plays === undefined) return true
    if (msg.t === 'go') go(fair, plays, msg.to, msg.run, rng)
    else if (msg.t === 'expose') expose(fair, plays, msg.guest)
    else ring(fair, plays, msg.place)
    return true
  }

  /** Moves the fair up to now. `save`: the room should be stored. */
  run(now: number, rng: Rng): { out: CrowdOut[]; save: boolean } {
    const { fair } = this.d
    if (!this.running || !fair) {
      this.clock = null // paused
      return { out: [], save: false }
    }
    this.clock ??= now
    const beats = Math.min(MOST_BEATS, Math.floor((now - this.clock) / BEAT_MS))
    if (!beats) return { out: [], save: false }
    this.clock = beats === MOST_BEATS ? now : this.clock + beats * BEAT_MS
    for (let i = 0; i < beats; i++) this.beat(fair, rng)
    // Nobody waits for the computer to finish with itself.
    while (!fair.over && !this.d.seats.some((s) => s.plays !== undefined && s.online && !fair.seats[s.plays].end)) this.beat(fair, rng)
    const out = this.d.seats.flatMap((s, to): CrowdOut[] => {
      const before = this.told[to]
      if (!s.online || s.plays === undefined) return []
      if (!before) return this.whole(to)
      const view = (this.told[to] = viewFor(fair, s.plays))
      return [{ to, msg: { t: 'news', news: newsFor(before, view) } }]
    })
    if (fair.over) {
      this.finish(fair, now)
      return { out: [...out, ...this.broadcast()], save: true }
    }
    const save = now - this.savedAt >= SAVE_MS
    if (save) this.savedAt = now
    return { out, save }
  }

  private bots = () => Math.min(this.d.bots, Math.max(0, FILL - this.d.seats.length))

  private begin(now: number, rng: Rng): CrowdOut[] {
    const { d } = this
    // Those who left long ago sit this round out; their points stay.
    const here = this.present(now)
    for (const s of d.seats) delete s.plays
    here.forEach((s, i) => (s.plays = i))
    // The computer keeps its points if a late player takes its place.
    const bots = d.round ? Math.min(d.scores.length, MAX_CROWD - here.length) : this.bots()
    d.scores = Array.from({ length: bots }, (_, i) => d.scores[i] ?? 0)
    d.fair = newFair(here.length + bots, rng, d.habits.map((h) => h.habit))
    here.forEach((s, i) => !s.online && lead(d.fair!, i, true, rng))
    Object.assign(d, { phase: 'round', expiresAt: now + EXPIRY_MS })
    this.rivals = []
    this.told = []
    this.clock = null
    this.savedAt = now
    return [...this.broadcast(), ...d.seats.flatMap((_, seat) => this.whole(seat))]
  }

  private beat(fair: Fair, rng: Rng): void {
    beat(fair, rng)
    const people = fair.seats.length - this.d.scores.length
    this.d.scores.forEach((_, i) => {
      const rival = (this.rivals[i] ??= new Rival(rng, NERVE))
      const move = rival.play(viewFor(fair, people + i, fair.t - 2 * BEAT), rng)
      if (move.go) go(fair, people + i, move.go.to, move.go.run, rng)
      if (move.expose !== undefined) expose(fair, people + i, move.expose)
    })
  }

  private finish(fair: Fair, now: number): void {
    const { d } = this
    const results = resultsOf(fair)
    const people = fair.seats.length - d.scores.length
    d.seats.forEach((s, player) => {
      if (s.plays === undefined) return
      s.score = (s.score ?? 0) + results[s.plays].points
      const habit = habitOf(fair.seats[s.plays])
      if (habit.length >= FEW_STEPS) d.habits.push({ player, habit })
    })
    d.scores = d.scores.map((score, i) => score + results[people + i].points)
    Object.assign(d, { phase: d.round + 1 < CROWD_ROUNDS ? 'pause' : 'over', expiresAt: now + EXPIRY_MS })
    this.clock = null
  }

  private whole(seat: number): CrowdOut[] {
    const { plays } = this.d.seats[seat]
    if (plays === undefined || !this.d.fair) return []
    const view = (this.told[seat] = viewFor(this.d.fair, plays))
    return [{ to: seat, msg: { t: 'fair', view } }]
  }

  private names(): CrowdName[] {
    const { seats, scores } = this.d
    const people = seats.flatMap((s, player) => (s.plays === undefined ? [] : [{ nick: s.profile.nick, player, total: s.score ?? 0 }]))
    return [...people, ...scores.map((total, i): CrowdName => ({ nick: BOTS[i], bot: true, total }))]
  }

  protected broadcast(): CrowdOut[] {
    const { d } = this
    const hidden = d.phase === 'round'
    const ended = (d.phase === 'pause' || d.phase === 'over') && d.fair
    const room = {
      code: d.code,
      phase: d.phase,
      // Who the host is would tell who is gone.
      host: hidden ? 0 : this.host(),
      round: d.round,
      bots: d.phase === 'lobby' ? this.bots() : d.scores.length,
      players: d.seats.map((s) => ({ ...s.profile, online: hidden || s.online, total: s.score ?? 0 })),
      ...(d.phase === 'lobby' ? {} : { names: this.names() }),
      ...(ended ? { results: resultsOf(ended), likes: likesOf(ended).flatMap(([guest, i]): [number, number][] => (d.habits[i] ? [[guest, d.habits[i].player]] : [])) } : {}),
      ...(d.declined.length && d.phase === 'lobby' ? { declined: d.declined } : {}),
    }
    return d.seats.map(({ plays }, you) => ({
      to: you,
      msg: { t: 'room', room: { ...room, you, ...(plays === undefined || d.phase === 'lobby' ? {} : { me: plays, ...(ended ? { fair: viewFor(ended, plays) } : {}) }) } },
    }))
  }
}
