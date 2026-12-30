/**
 * The rules of one room of the submarines: two crews, the place to start, the turns and their clock.
 * Pure: time and randomness are passed in, and outgoing messages are returned per seat.
 * Seats move only in the lobby. A crew is the seats of one side in the order of their posts, the captain first.
 */
import type { Rng } from '../engine/types'
import type { Signal, SubClientMsg, SubCrew, SubErrorCode, SubServerMsg, SubSnapshot } from '../shared/subProtocol'
import { dutyOf, give, MAX_CREW, STATIONS, type Duty, type Station } from '../sub/crew'
import { abandon, createGame, eventsFor, NO_ORDER, resolveTurn, SHOW_MS, TURN_MS, viewFor } from '../sub/rules'
import { SEA } from '../sub/sea'
import { advance } from '../sub/trace'
import type { Cell, Heading, Order, Side, SubEvent, SubState } from '../sub/types'
import { EXPIRY_MS, GRACE_MS, PartyCore, type Out, type PartyData, type Seat } from './party'

export const PLACE_MS = 30 * 1000
export const FIRST_TURN_EXTRA_MS = 10 * 1000 // to look around
export const EMPTY_TURNS = 3 // a boat with nobody aboard gives up after so many
const SIDES: Side[] = [0, 1]
const PENCIL: [number, number] = [6, 7]

export type SubOut = Out<SubServerMsg>

export interface SubSeat extends Seat {
  side: Side
  post: number // only the order within a crew matters
}

export interface SubRoomData extends PartyData<SubSeat> {
  phase: SubSnapshot['phase']
  deadline: number | null
  starts: [Cell | null, Cell | null]
  state: SubState | null
  orders: [Order, Order]
  duties: [Duty, Duty] | null // for the whole turn, whoever comes and goes
  ready: boolean[] // by seat
  traces: [[number, number], [number, number]]
  marks: (Cell | null)[] // by seat
  empty: [number, number] // turns in a row with nobody aboard
}

const STATUS = { lobby: 'waiting', place: 'playing', play: 'playing', over: 'over' } as const
const errorTo = (to: number, code: SubErrorCode): SubOut => ({ to, msg: { t: 'error', code } })
const blank = () => ({ starts: [null, null], state: null, orders: [NO_ORDER, NO_ORDER], duties: null, ready: [], traces: [PENCIL, PENCIL], marks: [], empty: [0, 0] }) satisfies Partial<SubRoomData>

export class SubRoomCore extends PartyCore<SubClientMsg, SubServerMsg, SubSeat, SubRoomData> {
  protected readonly maxPlayers = 2 * MAX_CREW

  static create(code: string, now: number): SubRoomCore {
    return new SubRoomCore({ code, seats: [], phase: 'lobby', deadline: null, expiresAt: now + EXPIRY_MS, declined: [], ...blank() })
  }

  static fromJSON(data: SubRoomData): SubRoomCore {
    return new SubRoomCore(structuredClone(data))
  }

  nextAlarm(): number {
    return this.d.deadline !== null ? this.d.deadline + GRACE_MS : this.d.expiresAt!
  }

  protected status() {
    return STATUS[this.d.phase]
  }

  protected place(seat: number) {
    const known = this.d.seats[seat]
    if (known) return { side: known.side, post: known.post }
    const side: Side = this.crew(1).length < this.crew(0).length ? 1 : 0
    return { side, post: this.lastPost(side) }
  }

  handle(seat: number, msg: SubClientMsg, now: number, rng: Rng): SubOut[] {
    // A late alarm must not let a message slip in after the deadline.
    const out = this.tick(now, rng)
    const { d } = this
    const { side } = d.seats[seat]
    const current = d.phase === 'play' && 'turn' in msg && msg.turn === d.state!.turn
    switch (msg.t) {
      case 'hello':
        return [...out, errorTo(seat, 'bad_message')]
      case 'start':
        return [...out, ...this.start(seat, now)]
      case 'leave':
        if (d.phase !== 'lobby') return out
        d.seats.splice(seat, 1)
        return this.broadcast(now)
      case 'board':
        if (d.phase !== 'lobby' || msg.side === side || this.crew(msg.side).length >= MAX_CREW) return out
        Object.assign(d.seats[seat], { post: this.lastPost(msg.side), side: msg.side })
        return [...out, ...this.broadcast(now)]
      case 'swap': {
        const mate = d.seats[msg.with]
        if (d.phase !== 'lobby' || mate?.side !== side) return out
        ;[d.seats[seat].post, mate.post] = [mate.post, d.seats[seat].post]
        return [...out, ...this.broadcast(now)]
      }
      case 'place':
        if (d.phase !== 'place' || d.duties![side].helm !== seat || d.starts[side] !== null) return out
        d.starts[side] = msg.cell
        return [...out, ...(d.starts.every((c) => c !== null) ? this.launch(now) : this.broadcast(now))]
      case 'put':
        if (!current || !this.works(seat)) return out
        d.orders[side] = give(d.orders[side], msg.order, (station) => this.holds(seat, station))
        d.ready[seat] = msg.ready
        return [...out, ...(this.allReady() ? this.play(now) : this.tellCrew(side))]
      case 'trace':
        if (!current || !this.holds(seat, 'trace')) return out
        d.traces[side] = msg.at
        return [...out, ...this.tellCrew(side)]
      case 'mark':
        if (!current) return out
        d.marks[seat] = msg.cell
        return [...out, ...this.tellCrew(side)]
      case 'signal':
        return d.phase === 'play' ? [...out, ...this.signal(seat, msg.signal, msg.heading)] : out
      case 'again':
        if (d.phase !== 'over') return out
        Object.assign(d, blank(), { phase: 'lobby', expiresAt: now + EXPIRY_MS })
        return [...out, ...this.broadcast(now)]
    }
  }

  /** The others may all be ready, and nobody waits for the one who has gone. */
  protected left(_seat: number, now: number): SubOut[] | null {
    return this.d.phase === 'play' && this.allReady() ? this.play(now) : null
  }

  protected tick(now: number, rng: Rng): SubOut[] {
    const { d } = this
    if (d.deadline === null || now < d.deadline + GRACE_MS) return []
    if (d.phase === 'play') return this.play(now)
    d.starts = d.starts.map((cell) => cell ?? SEA[Math.floor(rng() * SEA.length)]) as [Cell, Cell]
    return this.launch(now)
  }

  /** The seats of a boat, by post. */
  private crew(side: Side): number[] {
    const { seats } = this.d
    return seats.flatMap((s, i) => (s.side === side ? [i] : [])).sort((a, b) => seats[a].post - seats[b].post)
  }

  private lastPost = (side: Side) => Math.max(-1, ...this.crew(side).map((i) => this.d.seats[i].post)) + 1
  private aboard = (side: Side) => this.crew(side).filter((i) => this.d.seats[i].online)
  private holds = (seat: number, station: Station) => this.d.duties![this.d.seats[seat].side][station] === seat
  private works = (seat: number) => STATIONS.some((station) => this.holds(seat, station))

  /** An empty boat is waited for until the time is up: its crew may only have lost the network. */
  private allReady(): boolean {
    return SIDES.every((side) => {
      const working = this.aboard(side).filter(this.works)
      return working.length > 0 && working.every((i) => this.d.ready[i])
    })
  }

  private assign(): void {
    this.d.duties = SIDES.map((side) => dutyOf(this.crew(side).map((id) => ({ id, online: this.d.seats[id].online })))) as [Duty, Duty]
  }

  private start(seat: number, now: number): SubOut[] {
    const { d } = this
    if (d.phase !== 'lobby' || seat !== this.host()) return []
    const present = this.present(now)
    const sizes = SIDES.map((side) => present.filter((s) => s.side === side).length)
    const manned = SIDES.every((side) => present.some((s) => s.side === side && s.online))
    if (!manned || Math.abs(sizes[0] - sizes[1]) > 1) return [errorTo(seat, 'crews')]
    Object.assign(d, blank(), { seats: present, phase: 'place', expiresAt: null, declined: [], deadline: now + PLACE_MS })
    this.assign()
    return this.broadcast(now)
  }

  private launch(now: number): SubOut[] {
    const { d } = this
    d.state = createGame(d.starts as [Cell, Cell])
    d.phase = 'play'
    this.newTurn(now + FIRST_TURN_EXTRA_MS)
    return this.broadcast(now)
  }

  private newTurn(from: number): void {
    const { d } = this
    d.orders = [NO_ORDER, NO_ORDER]
    d.ready = d.seats.map(() => false)
    d.marks = d.seats.map(() => null)
    d.deadline = from + TURN_MS
    this.assign()
  }

  private play(now: number): SubOut[] {
    const { d } = this
    const before = d.state!
    const { state, events } = resolveTurn(before, d.orders)
    d.empty = SIDES.map((side) => (this.aboard(side).length ? 0 : d.empty[side] + 1)) as [number, number]
    const gone = SIDES.filter((side) => d.empty[side] >= EMPTY_TURNS)
    d.state = gone.length && !state.over ? abandon(state, gone) : state
    d.traces = SIDES.map((side) => {
      const known = before.boats[1 - side].heard.length
      return advance(state.boats[1 - side].heard.slice(known), d.traces[side])
    }) as SubRoomData['traces']
    if (d.state.over) Object.assign(d, { phase: 'over', deadline: null, expiresAt: now + EXPIRY_MS })
    else this.newTurn(now + SHOW_MS)
    return this.broadcast(now, events)
  }

  private signal(seat: number, signal: Signal, heading?: Heading): SubOut[] {
    const msg: SubServerMsg = { t: 'signal', by: seat, signal, ...(heading === undefined ? {} : { heading }) }
    return this.crew(this.d.seats[seat].side).map((to) => ({ to, msg }))
  }

  private shared(side: Side): SubCrew {
    const { d } = this
    const crew = this.crew(side)
    return {
      turn: d.state!.turn,
      order: d.orders[side],
      duty: d.duties![side],
      ready: crew.filter((i) => d.ready[i]),
      trace: d.traces[side],
      marks: crew.flatMap((by) => (d.marks[by] == null ? [] : [{ by, cell: d.marks[by] }])),
    }
  }

  private tellCrew(side: Side): SubOut[] {
    const crew = this.shared(side)
    return this.crew(side).map((to) => ({ to, msg: { t: 'crew', crew } }))
  }

  private snapshot(you: number, now: number): SubSnapshot {
    const { d } = this
    const { side } = d.seats[you]
    const posts = SIDES.map((s) => this.crew(s))
    return {
      code: d.code,
      phase: d.phase,
      you,
      host: this.host(),
      players: d.seats.map((s, i) => ({ ...s.profile, online: s.online, side: s.side, post: posts[s.side].indexOf(i) })),
      start: d.starts[side],
      view: d.state && viewFor(d.state, side),
      crew: d.state && this.shared(side),
      deadline: d.deadline,
      now,
      ...(d.declined.length && d.phase === 'lobby' ? { declined: d.declined } : {}),
    }
  }

  protected broadcast(now: number, events?: SubEvent[]): SubOut[] {
    return this.d.seats.map(({ side }, to) => ({ to, msg: { t: 'room', room: this.snapshot(to, now), ...(events ? { events: eventsFor(events, side) } : {}) } }))
  }
}
