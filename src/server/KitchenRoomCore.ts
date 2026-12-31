/**
 * The rules of one room of the broken kitchen: seats, the steps and their clock, the show and expiry.
 * Pure: time and randomness are passed in, and outgoing messages are returned per seat. The room has no beat of its own: phones
 * cook by themselves and send what they have done, and an alarm ends a step.
 */
import type { Rng } from '../engine/types'
import { choices, seen, suppose, type Sign } from '../kitchen/cook'
import type { DishId } from '../kitchen/food'
import { medals } from '../kitchen/medals'
import { between, computerShift, dishAt, fame, isFirst, isLast, isThrough, kitchenOf, menuOf, MOST_COOKS, newParty, resultOf, secondsAt, type Party } from '../kitchen/party'
import type { Done } from '../kitchen/stove'
import type { KitchenClientMsg, KitchenErrorCode, KitchenServerMsg, KitchenSnapshot, Show, ShowStep, Work } from '../shared/kitchenProtocol'
import { EXPIRY_MS, GRACE_MS, PartyCore, type Joined, type Out, type PartyData, type Seat as AnySeat } from './party'

/** To read the order, or the note of the one before. */
export const BRIEF_MS = { first: 14_000, later: 9_000 }
export const NOTE_MS = 22_000
/** A host silent for so long at the show has stepped away; a replay takes its time. */
export const TAKEOVER_MS = 15_000
export const REPLAY_MS = 30_000

/** `old`: the app of this player does not know the full menu. */
export interface Seat extends AnySeat { old?: true }
export type KitchenOut = Out<KitchenServerMsg>
/** What a player has sent in this step. */
interface Pending { ready: boolean; acts?: Done[]; seconds?: number; note?: Sign[]; guess?: DishId }

export interface KitchenRoomData extends PartyData<Seat> {
  phase: KitchenSnapshot['phase']
  apprentice: boolean
  party: Party | null
  n: number
  deadline: number | null // end of the current step
  pending: (Pending | null)[]
  options: DishId[][] // for each player, after a shift
  show: { dish: number; step: ShowStep; at: number } | null
  best?: number
}
const STATUS = { lobby: 'waiting', brief: 'playing', shift: 'playing', note: 'playing', show: 'over', end: 'over' } as const

export class KitchenRoomCore extends PartyCore<KitchenClientMsg, KitchenServerMsg, Seat, KitchenRoomData> {
  protected readonly maxPlayers = MOST_COOKS

  static create(code: string, now: number): KitchenRoomCore {
    return new KitchenRoomCore({ code, seats: [], phase: 'lobby', apprentice: true, party: null, n: 0, deadline: null, pending: [], options: [], show: null, expiresAt: now + EXPIRY_MS, declined: [] })
  }
  static fromJSON(data: KitchenRoomData): KitchenRoomCore {
    return new KitchenRoomCore(structuredClone(data))
  }

  nextAlarm(): number {
    return this.d.deadline !== null ? this.d.deadline + GRACE_MS : this.d.expiresAt!
  }
  protected status() {
    return STATUS[this.d.phase]
  }
  protected place(seat: number) {
    return this.d.seats[seat]?.old ? { old: true as const } : {}
  }

  join(token: string, profile: Seat['profile'], now: number, tgId?: number | null, version?: number): Joined<KitchenServerMsg> {
    // It could not show these dishes. The app is a new one as soon as it is opened again.
    if (!version && this.d.party?.full) return { seat: null, error: 'started', out: [] }
    const joined = super.join(token, profile, now, tgId)
    const seat = joined.seat === null ? null : this.d.seats[joined.seat]
    if (!seat || !!seat.old !== !!version) return joined
    if (version) delete seat.old
    else seat.old = true
    return { ...joined, out: this.broadcast(now) }
  }

  handle(seat: number, msg: KitchenClientMsg, now: number, rng: Rng): KitchenOut[] {
    // A late alarm must not let a message slip in after the deadline.
    const out = this.tick(now, rng)
    const { d } = this
    const error = (code: KitchenErrorCode): KitchenOut[] => [...out, { to: seat, msg: { t: 'error', code } }]
    switch (msg.t) {
      case 'hello':
        return error('bad_message')
      case 'set':
        if (d.phase !== 'lobby' || seat !== this.host()) return out
        d.apprentice = msg.apprentice
        return this.broadcast(now)
      case 'leave':
        if (d.phase !== 'lobby') return out
        d.seats.splice(seat, 1)
        return this.broadcast(now)
      case 'start': {
        if (d.phase !== 'lobby' || seat !== this.host()) return out
        if (d.seats.filter((s) => s.online).length < 2) return error('alone')
        d.seats = this.present(now)
        d.party = newParty(d.seats.length, rng, d.apprentice, !d.seats.some((s) => s.old))
        d.n = 0
        d.expiresAt = null
        d.declined = []
        return this.enter('brief', now)
      }
      case 'ready':
        if (d.phase !== 'brief' || msg.n !== d.n || d.pending[seat]) return out
        d.pending[seat] = { ready: true }
        return [...out, ...this.moved(now, rng)]
      case 'acts': {
        if (d.phase !== 'shift' || msg.n !== d.n || d.pending[seat]?.ready) return out
        const over = msg.seconds !== undefined
        d.pending[seat] = { ready: over, acts: msg.acts, ...(over ? { seconds: Math.min(msg.seconds!, secondsAt(d.party!, d.n)) } : {}) }
        return over ? [...out, ...this.moved(now, rng)] : out
      }
      case 'note': {
        if (d.phase !== 'note' || msg.n !== d.n || d.pending[seat]?.ready) return out
        d.pending[seat] = { ready: true, note: isLast(d.party!, d.n) ? [] : msg.note, ...(msg.guess && d.options[seat].includes(msg.guess) ? { guess: msg.guess } : {}) }
        return [...out, ...this.moved(now, rng)]
      }
      case 'next':
        return [...out, ...this.next(seat, msg, now)]
      case 'again':
        if (d.phase !== 'end') return out
        Object.assign(d, { phase: 'lobby', party: null, show: null, pending: [], options: [], expiresAt: now + EXPIRY_MS } satisfies Partial<KitchenRoomData>)
        return [...out, ...this.broadcast(now)]
    }
  }

  private enter(phase: 'brief' | 'shift' | 'note', now: number): KitchenOut[] {
    const { d } = this
    const p = d.party!
    d.phase = phase
    d.pending = d.seats.map(() => null)
    d.deadline = now + (phase === 'brief' ? BRIEF_MS[isFirst(p, d.n) ? 'first' : 'later'] : phase === 'shift' ? secondsAt(p, d.n) * 1000 : NOTE_MS)
    return this.broadcast(now)
  }
  /** Somebody is ready. Those who are gone are not waited for. */
  private moved(now: number, rng: Rng): KitchenOut[] {
    return this.d.seats.every((s, i) => !s.online || this.d.pending[i]?.ready) ? this.advance(now, rng) : this.broadcast(now)
  }
  protected left(_seat: number, now: number): KitchenOut[] | null {
    const { d } = this
    // The rest are ready already. If nobody is there, the clock ends the step.
    if (d.deadline !== null && d.seats.some((s) => s.online) && d.seats.every((s, i) => !s.online || d.pending[i]?.ready)) d.deadline = Math.min(d.deadline, now)
    return null
  }
  protected tick(now: number, rng: Rng): KitchenOut[] {
    const { d } = this
    return d.deadline !== null && now >= d.deadline + GRACE_MS ? this.advance(now, rng) : []
  }

  private advance(now: number, rng: Rng): KitchenOut[] {
    const { d } = this
    const p = d.party!
    const { n } = d
    if (d.phase === 'brief') return this.enter('shift', now)
    if (d.phase === 'shift') {
      const seconds = secondsAt(p, n)
      d.seats.forEach((s, c) => {
        const sent = d.pending[c]
        const dish = dishAt(p, c, n)
        // Of one who is gone something may have come; if not, the computer steps in.
        p.done[dish].push(!sent?.acts && !s.online ? { ...computerShift(p, dish, c, seconds, rng), auto: true } : { cook: c, acts: sent?.acts ?? [], seconds: sent?.seconds ?? seconds, note: [] })
      })
      d.options = d.seats.map((_, c) => (isFirst(p, n) ? [] : choices(seen(kitchenOf(p, dishAt(p, c, n))), p.orders[dishAt(p, c, n)], rng, menuOf(p))))
      return this.enter('note', now)
    }
    d.seats.forEach((s, c) => {
      const dish = dishAt(p, c, n)
      const shifts = p.done[dish]
      const mine = shifts[shifts.length - 1]
      if (mine.auto) return
      const sent = d.pending[c]
      mine.note = sent?.note ?? []
      // One who is gone cannot say what they thought, but the dish has to be called something.
      const guess = sent?.guess ?? (!s.online && !isFirst(p, n) ? suppose(seen(kitchenOf(p, dish)), shifts[shifts.length - 2].note, rng, menuOf(p)) : undefined)
      if (guess) mine.guess = guess
    })
    between(p, n, rng)
    if (++d.n < p.shifts) return this.enter('brief', now)
    d.phase = 'show'
    d.deadline = null
    d.pending = []
    d.expiresAt = now + EXPIRY_MS
    d.show = { dish: 0, step: 'lid', at: now }
    return this.broadcast(now)
  }

  private takeoverAt(): number {
    const { step, at } = this.d.show!
    return at + (step === 'replay' ? REPLAY_MS : TAKEOVER_MS)
  }
  private next(seat: number, msg: Extract<KitchenClientMsg, { t: 'next' }>, now: number): KitchenOut[] {
    const { d } = this
    const { show } = d
    if (d.phase !== 'show' || !show || show.dish !== msg.dish || show.step !== msg.from) return []
    if (seat !== this.host() && now < this.takeoverAt()) return []
    d.expiresAt = now + EXPIRY_MS
    if (show.step === 'lid') d.show = { ...show, step: 'verdict', at: now }
    else if (msg.replay) d.show = { ...show, step: 'replay', at: now }
    else if (show.dish + 1 < d.party!.orders.length) d.show = { dish: show.dish + 1, step: 'lid', at: now }
    else {
      d.phase = 'end'
      d.show = null
      d.best = Math.max(d.best ?? 0, fame(d.party!.orders.map((_, i) => resultOf(d.party!, i))))
    }
    return this.broadcast(now)
  }

  private work(seat: number): Work {
    const { d } = this
    const p = d.party!
    const dish = dishAt(p, seat, d.n)
    const shifts = p.done[dish]
    const after = d.phase === 'note'
    const before = shifts[shifts.length - (after ? 2 : 1)]
    const first = isFirst(p, d.n)
    return {
      order: first ? p.orders[dish] : null,
      kitchen: kitchenOf(p, dish),
      before: before?.cook ?? null,
      note: before?.note ?? [],
      last: isLast(p, d.n),
      ...(d.phase === 'shift' && d.pending[seat]?.acts ? { acts: d.pending[seat]!.acts } : {}),
      ...(after && !first ? { options: d.options[seat] } : {}),
    }
  }
  private shown(now: number): Show {
    const { show, party } = this.d
    const { dish, step } = show!
    const shifts = party!.done[dish]
    const { cook, auto, guess } = shifts[shifts.length - 1]
    return {
      dish, step, of: party!.orders.length, last: { cook, ...(auto ? { auto } : {}), ...(guess ? { guess } : {}) }, takeoverIn: Math.max(0, this.takeoverAt() - now),
      ...(step === 'lid' ? {} : { order: party!.orders[dish], shifts }),
    }
  }
  private snapshot(you: number, now: number): KitchenSnapshot {
    const { d } = this
    const { phase, party: p } = d
    return {
      code: d.code, phase, you, host: this.host(),
      players: d.seats.map((s, i) => ({ ...s.profile, online: s.online, ready: d.pending[i]?.ready ?? false, ...(s.old ? { old: true as const } : {}) })),
      apprentice: d.apprentice, n: d.n, shifts: p?.shifts ?? 0, seconds: p && d.n < p.shifts ? secondsAt(p, d.n) : 0,
      ...(d.deadline === null ? {} : { left: Math.max(0, d.deadline - now) }),
      ...(p?.full ? { full: true as const } : {}),
      ...(phase === 'brief' || phase === 'shift' || phase === 'note' ? { work: this.work(you) } : {}),
      ...(phase === 'show' ? { show: this.shown(now) } : {}),
      ...(phase === 'end' ? { bill: p!.orders.map((_, i) => resultOf(p!, i)).map((r) => ({ order: r.order, stars: r.stars, through: isThrough(r) })), medals: medals(p!.orders, p!.done, p!.cooks) } : {}),
      ...(d.best === undefined ? {} : { best: d.best }),
      ...(d.declined.length && phase === 'lobby' ? { declined: d.declined } : {}),
    }
  }
  protected broadcast(now: number): KitchenOut[] {
    return this.d.seats.map((_, to) => ({ to, msg: { t: 'room', room: this.snapshot(to, now) } }))
  }
}
