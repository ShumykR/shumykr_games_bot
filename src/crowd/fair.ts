/** The rules of one round of the crowd. The players hide among the guests, and nobody is told who is who. */
import type { Rng } from '../engine/types'
import { apart, endOf, GATE, openSpot, placeAt, PLACES, spotAt, standable, targetOf, wayTo, whereIs, type Leg, type PlaceId, type Point } from './field'

export const GUESTS = 40
/** Everybody sets off only on a common beat, so the moment of a touch tells nothing. */
export const BEAT = 0.25
export const WALK = 4.1
export const RUN = 8.6
export const ROUND_S = 180
/** The fair closes so soon after only one player is left at it. */
export const LAST_S = 20
export const ERRANDS = 4
export const STAND_S = 3
export const BELL_S = [1, 4] as const
/** How far one can expose: about half a screen. */
export const REACH = 20
export const REST_S = 20
export const MARK_S = 5
export const RAIN_S = 8
const RAIN_AT = [45, 110] as const
export const COATS = 5
export const HATS = 3

export interface Guest {
  coat: number
  hat: number
  leg: Leg
  /** Has left the fair: exposed or through the gate. */
  gone?: number
  /** Everybody looks at this one until then. */
  marked?: number
}
/** What a guest led by the computer has on their mind. Never shown to a player. */
export interface Mind {
  /** Stands until then. */
  until: number
  /** Changes their mind on the way at this moment. */
  turn?: number
  /** Where they were before. */
  back?: Point
}
export interface Errand {
  place: PlaceId
  done: boolean
}
export interface Seat {
  guest: number
  errands: Errand[]
  /** Stands at the place of an errand since then. */
  since: number | null
  /** May not expose until then. */
  rest: number
  end?: 'out' | 'left'
  /** How many have left before. */
  order?: number
  /** Whom this player has exposed. */
  found: number[]
  missed: number
  /** Every walk of the player, for the end. */
  walks: Leg[]
  want?: { to: Point; run: boolean } | null
}
export type FairEvent = { t: number } & (
  | { k: 'bell'; place: PlaceId }
  | { k: 'out'; seat: number; guest: number }
  | { k: 'miss'; by: number; guest: number }
  | { k: 'left'; guest: number }
  | { k: 'rain' }
  | { k: 'dry' }
  | { k: 'last' }
)
export interface Fair {
  t: number
  guests: Guest[]
  minds: Mind[]
  seats: Seat[]
  bells: { place: PlaceId; at: number }[]
  rain: number
  closes: number
  over: boolean
  events: FairEvent[]
}

const shuffled = <T>(items: readonly T[], rng: Rng): T[] => {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const between = ([a, b]: readonly [number, number], rng: Rng) => a + rng() * (b - a)
export const raining = (f: Pick<Fair, 't' | 'rain'>) => f.t >= f.rain && f.t < f.rain + RAIN_S

/** Without players the fair goes on for ever: it is a picture behind the first screen. */
export function newFair(players: number, rng: Rng): Fair {
  const looks = shuffled(Array.from({ length: GUESTS }, (_, i) => i), rng)
  const stands: Point[] = []
  const guests = looks.map((look): Guest => {
    const place = PLACES[Math.floor(rng() * PLACES.length)]
    const p = rng() < 0.6 ? spotAt(place, stands, rng) : openSpot(rng)
    stands.push(p)
    return { coat: look % COATS, hat: Math.floor(look / COATS) % HATS, leg: { way: [p], at: 0, speed: WALK } }
  })
  const who = shuffled(guests.map((_, i) => i), rng).slice(0, players)
  return {
    t: 0,
    guests,
    minds: guests.map(() => ({ until: rng() * 6 })),
    seats: who.map((guest) => ({
      guest,
      errands: shuffled(PLACES, rng).slice(0, ERRANDS).map((p) => ({ place: p.id, done: false })),
      since: null,
      rest: 0,
      found: [],
      missed: 0,
      walks: [guests[guest].leg],
    })),
    bells: [],
    rain: between(RAIN_AT, rng),
    closes: players ? ROUND_S : Infinity,
    over: false,
    events: [],
  }
}

const present = (f: Fair, seat: number) => !f.over && !f.seats[seat].end
const allDone = (s: Seat) => s.errands.every((e) => e.done)

/** Where the others stand or go: so that people do not stand on one another. */
const others = (f: Fair, but: number) => f.guests.flatMap((g, i) => (i === but || g.gone !== undefined ? [] : [targetOf(g.leg)]))

function setOff(f: Fair, guest: number, to: Point, speed: number): void {
  const g = f.guests[guest]
  g.leg = { way: wayTo(whereIs(g.leg, f.t).p, standable(to)), at: f.t, speed }
  f.seats.find((s) => s.guest === guest)?.walks.push(g.leg)
}

/** A player touches the fair. Touching a place is enough: one finds a free spot there, as every guest does. */
export function go(f: Fair, seat: number, to: Point, run: boolean, rng: Rng): void {
  if (!present(f, seat)) return
  const place = PLACES.find((p) => apart(to, [p.x, p.y]) < p.r)
  f.seats[seat].want = { to: place ? spotAt(place, others(f, f.seats[seat].guest), rng) : to, run }
}

/** A player says who it is. False if they may not. */
export function expose(f: Fair, seat: number, guest: number): boolean {
  const me = f.seats[seat]
  const g = f.guests[guest]
  if (!present(f, seat) || f.t < me.rest || !g || g.gone !== undefined || guest === me.guest) return false
  if (apart(whereIs(g.leg, f.t).p, whereIs(f.guests[me.guest].leg, f.t).p) > REACH) return false
  const found = f.seats.findIndex((s) => s.guest === guest)
  if (found >= 0) {
    me.found.push(found)
    leave(f, found, 'out')
    f.events.push({ t: f.t, k: 'out', seat: found, guest })
  } else {
    me.missed++
    me.rest = f.t + REST_S
    f.guests[me.guest].marked = f.t + MARK_S
    f.events.push({ t: f.t, k: 'miss', by: me.guest, guest })
  }
  settle(f)
  return true
}

function leave(f: Fair, seat: number, end: 'out' | 'left'): void {
  const s = f.seats[seat]
  if (end === 'left') s.order = f.seats.filter((o) => o.end === 'left').length
  s.end = end
  s.since = null
  f.guests[s.guest].gone = f.t
}

function settle(f: Fair): void {
  if (!f.seats.length) return
  const here = f.seats.filter((s) => !s.end).length
  if (!here || f.t >= f.closes) f.over = true
  else if (here === 1 && f.seats.length > 1 && f.closes > f.t + LAST_S) {
    f.closes = f.t + LAST_S
    f.events.push({ t: f.t, k: 'last' })
  }
}

/** Guests of the computer: they stand at a place, cross the square, come back, change their minds. */
function think(f: Fair, i: number, rng: Rng): void {
  const g = f.guests[i]
  const mind = f.minds[i]
  const walks = f.t < endOf(g.leg)
  if (walks ? f.t < (mind.turn ?? Infinity) : f.t < mind.until) return
  const here = whereIs(g.leg, f.t).p
  const wet = raining(f)
  let to: Point
  const lot = rng()
  if (wet) to = shelter(f, i, rng)
  else if (!walks && lot < 0.12) return void (mind.until = f.t + 1.5 + rng() * 4) // Stays a little longer.
  else if (mind.back && lot < 0.24) to = mind.back
  else if (lot < 0.45) to = openSpot(rng)
  else {
    const now = placeAt(here)
    const free = PLACES.filter((p) => p !== now)
    to = spotAt(free[Math.floor(rng() * free.length)], others(f, i), rng)
  }
  mind.back = walks ? undefined : here
  setOff(f, i, to, wet ? RUN : WALK)
  const arrives = endOf(g.leg)
  mind.turn = !wet && rng() < 0.12 ? f.t + (arrives - f.t) * (0.3 + rng() * 0.5) : undefined
  mind.until = wet ? f.rain + RAIN_S + rng() * 5 : arrives + 2 + rng() * 6
}

/** The nearest roof, or sometimes the next. */
export function shelter(f: Fair, guest: number, rng: Rng): Point {
  const { p } = whereIs(f.guests[guest].leg, f.t)
  const roofs = PLACES.filter((q) => q.roof).sort((a, b) => apart(p, [a.x, a.y]) - apart(p, [b.x, b.y]))
  return spotAt(roofs[rng() < 0.75 ? 0 : 1], others(f, guest), rng, true)
}

/** One beat of the fair. */
export function beat(f: Fair, rng: Rng): void {
  if (f.over) return
  const before = raining(f)
  f.t += BEAT
  const wet = raining(f)
  if (wet !== before) {
    f.events.push({ t: f.t, k: wet ? 'rain' : 'dry' })
    // Nobody starts at the very same moment.
    if (wet) f.minds.forEach((m, i) => (f.t < endOf(f.guests[i].leg) ? (m.turn = f.t + rng() * 1.2) : (m.until = f.t + rng() * 1.2)))
  }
  const played = new Map(f.seats.map((s) => [s.guest, s]))
  f.guests.forEach((g, i) => {
    if (g.gone !== undefined) return
    const seat = played.get(i)
    if (!seat) return think(f, i, rng)
    if (!seat.want) return
    setOff(f, i, seat.want.to, seat.want.run ? RUN : WALK)
    seat.want = null
  })
  f.seats.forEach((s, i) => !s.end && work(f, s, i, rng))
  for (const bell of f.bells) if (bell.at <= f.t) f.events.push({ t: f.t, k: 'bell', place: bell.place })
  f.bells = f.bells.filter((b) => b.at > f.t)
  settle(f)
}

/** Errands and the gate. */
function work(f: Fair, s: Seat, seat: number, rng: Rng): void {
  const { p, walks } = whereIs(f.guests[s.guest].leg, f.t)
  if (allDone(s)) {
    if (apart(p, GATE) > 4) return
    leave(f, seat, 'left')
    return void f.events.push({ t: f.t, k: 'left', guest: s.guest })
  }
  const place = walks ? null : placeAt(p)
  const errand = place && s.errands.find((e) => e.place === place.id && !e.done)
  if (!errand) return void (s.since = null)
  s.since ??= f.t
  if (f.t - s.since < STAND_S) return
  errand.done = true
  s.since = null
  f.bells.push({ place: errand.place, at: f.t + between(BELL_S, rng) })
}

export const pointsOf = (s: Seat) => s.errands.filter((e) => e.done).length + (s.end === 'left' ? (s.order ? 2 : 3) : 0) + 2 * s.found.length

/** All that one player may know. A guest that is a player looks here like any other. */
export interface FairView {
  t: number
  guests: Guest[]
  me: Pick<Seat, 'guest' | 'errands' | 'since' | 'rest' | 'end'>
  /** Players still at the fair. */
  here: number
  /** Those who have been exposed: their names are known. */
  out: number[]
  wet: boolean
  closes: number
  over: boolean
  /** What has happened after the moment `since`. */
  events: FairEvent[]
}
export function viewFor(f: Fair, seat: number, since = -1): FairView {
  const { guest, errands, rest, end, since: stands } = f.seats[seat]
  return {
    t: f.t,
    guests: f.guests.map(({ coat, hat, leg, gone, marked }) => ({ coat, hat, leg, ...(gone === undefined ? {} : { gone }), ...(marked === undefined ? {} : { marked }) })),
    me: { guest, errands: errands.map((e) => ({ ...e })), since: stands, rest, end },
    here: f.seats.filter((s) => !s.end).length,
    out: f.seats.flatMap((s, i) => (s.end === 'out' ? [i] : [])),
    wet: raining(f),
    closes: f.closes,
    over: f.over,
    events: f.events.filter((e) => e.t > since),
  }
}
