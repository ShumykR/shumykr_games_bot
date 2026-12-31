/** The rules of one round of the crowd. The players hide among the guests, and nobody is told who is who. */
import type { Rng } from '../engine/types'
import { apart, danceSpot, endOf, GATE, openSpot, placeAt, placeOf, PLACES, spotAt, standable, targetOf, wayTo, whereIs, type Leg, type PlaceId, type Point } from './field'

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
export const DANCE_S = 12
/** Whoever has been exposed may ring a false bell so often. */
export const RING_S = 15
/** So many guests walk as the players walked in the rounds before. */
export const LIKE = 13
const EVENT_AT = [45, 110] as const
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
  /** Walks as a player did: whose habit it is, and the step that is next. */
  like?: number
  step?: number
}
/** Where a player went, how long they stood there, and whether they thought better of it on the way (0 to 1). */
export interface Step {
  to: PlaceId | null
  stay: number
  turned?: number
}
export type Habit = Step[]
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
  /** The phone is gone: the computer leads this guest, and nobody is told. */
  away?: boolean
  /** How many false bells. */
  rung?: number
}
export type FairEvent = { t: number } & (
  | { k: 'bell'; place: PlaceId }
  | { k: 'out'; seat: number; guest: number }
  | { k: 'miss'; by: number; guest: number }
  | { k: 'left'; guest: number }
  | { k: 'rain' }
  | { k: 'dry' }
  | { k: 'dance' }
  | { k: 'still' }
  | { k: 'last' }
)
export interface Fair {
  t: number
  guests: Guest[]
  minds: Mind[]
  seats: Seat[]
  bells: { place: PlaceId; at: number }[]
  rain: number
  dance?: number
  habits?: Habit[]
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
export const dancing = (f: Pick<Fair, 't' | 'dance'>) => f.dance !== undefined && f.t >= f.dance && f.t < f.dance + DANCE_S

/** Without players the fair goes on for ever: it is a picture behind the first screen. */
export function newFair(players: number, rng: Rng, habits: Habit[] = []): Fair {
  const looks = shuffled(Array.from({ length: GUESTS }, (_, i) => i), rng)
  const stands: Point[] = []
  const guests = looks.map((look): Guest => {
    const place = PLACES[Math.floor(rng() * PLACES.length)]
    const p = rng() < 0.6 ? spotAt(place, stands, rng) : openSpot(rng)
    stands.push(p)
    return { coat: look % COATS, hat: Math.floor(look / COATS) % HATS, leg: { way: [p], at: 0, speed: WALK } }
  })
  const all = shuffled(guests.map((_, i) => i), rng)
  const who = all.slice(0, players)
  const minds = guests.map((): Mind => ({ until: rng() * 6 }))
  if (habits.length) for (const [n, i] of all.slice(players, players + LIKE).entries()) Object.assign(minds[i], { like: n % habits.length, step: Math.floor(rng() * habits[n % habits.length].length) })
  // One thing happens in a round.
  const at = between(EVENT_AT, rng)
  const event = rng() < 0.5 && players ? { rain: 1e9, dance: at } : { rain: at }
  return {
    t: 0,
    guests,
    minds,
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
    ...event,
    ...(habits.length ? { habits } : {}),
    closes: players ? ROUND_S : 1e9,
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
  // To a centimetre: the ways of all the guests go over the network.
  g.leg = { way: wayTo(whereIs(g.leg, f.t).p, standable(to)).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), at: f.t, speed }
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
  if (end === 'out') s.rest = f.t + 3
  f.guests[s.guest].gone = f.t
}

/** Whoever has been exposed rings where they like. It sounds as every other bell does. */
export function ring(f: Fair, seat: number, place: PlaceId): boolean {
  const s = f.seats[seat]
  if (f.over || s.end !== 'out' || f.t < s.rest) return false
  s.rest = f.t + RING_S
  s.rung = (s.rung ?? 0) + 1
  f.bells.push({ place, at: f.t + BEAT })
  return true
}

/** How a player has walked this round, for the guests of the next. */
export function habitOf(s: Seat): Habit {
  return s.walks.slice(1).flatMap((leg, i, all): Step[] => {
    const to = targetOf(leg)
    if (apart(to, GATE) < 6) return [] // That would be seen from afar.
    const next = all[i + 1]?.at ?? endOf(leg) + 4
    const long = endOf(leg) - leg.at
    return [{ to: placeAt(to)?.id ?? null, stay: Math.round(Math.max(0.5, Math.min(12, next - endOf(leg))) * 4) / 4, ...(next < endOf(leg) - 0.5 && long ? { turned: Math.round(((next - leg.at) / long) * 100) / 100 } : {}) }]
  })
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
  const dance = dancing(f)
  const habit = mind.like === undefined ? null : f.habits![mind.like]
  const step = !wet && !dance && habit ? habit[mind.step!++ % habit.length] : null
  let to: Point
  const lot = rng()
  if (wet) to = shelter(f, i, rng)
  else if (dance && lot < 0.85) to = danceSpot(others(f, i), rng)
  else if (step) to = step.to ? spotAt(placeOf(step.to), others(f, i), rng) : openSpot(rng)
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
  if (step) {
    mind.turn = step.turned === undefined ? undefined : f.t + (arrives - f.t) * step.turned
    mind.until = arrives + step.stay + rng()
    return
  }
  if (dance) {
    mind.turn = undefined
    mind.until = Math.max(arrives + 1, f.dance! + DANCE_S + rng() * 5)
    return
  }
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
  const [before, danced] = [raining(f), dancing(f)]
  f.t += BEAT
  const wet = raining(f)
  if (wet !== before) {
    f.events.push({ t: f.t, k: wet ? 'rain' : 'dry' })
    // Nobody starts at the very same moment.
    if (wet) f.minds.forEach((m, i) => (f.t < endOf(f.guests[i].leg) ? (m.turn = f.t + rng() * 1.2) : (m.until = f.t + rng() * 1.2)))
  }
  const dance = dancing(f)
  if (dance !== danced) {
    f.events.push({ t: f.t, k: dance ? 'dance' : 'still' })
    if (dance) f.minds.forEach((m, i) => (f.t < endOf(f.guests[i].leg) ? (m.turn = f.t + rng() * 2) : (m.until = f.t + rng() * 2)))
  }
  const played = new Map(f.seats.map((s) => [s.guest, s]))
  f.guests.forEach((g, i) => {
    if (g.gone !== undefined) return
    const seat = played.get(i)
    if (!seat || seat.away) return think(f, i, rng)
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

/** The computer takes a player's guest over when the phone is gone, and gives it back. */
export function lead(f: Fair, seat: number, on: boolean, rng: Rng): void {
  const s = f.seats[seat]
  s.away = on || undefined
  if (!on) return
  s.want = null
  // Not at once: the moment would tell.
  f.minds[s.guest] = { until: Math.max(f.t, endOf(f.guests[s.guest].leg)) + 1 + rng() * 6 }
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
  dance: boolean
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
    dance: dancing(f),
    closes: f.closes,
    over: f.over,
    events: f.events.filter((e) => e.t > since),
  }
}

/** One player at the end, when nothing is a secret any more. */
export interface Result {
  seat: number
  guest: number
  errands: number
  end?: 'out' | 'left'
  first: boolean
  found: number[]
  missed: number
  rung: number
  points: number
  walks: Leg[]
  /** When the player left the fair, or the round ended. */
  until: number
}
/** In the order of the seats. */
export const resultsOf = (f: Fair): Result[] =>
  f.seats.map((s, seat) => ({
    seat,
    guest: s.guest,
    errands: s.errands.filter((e) => e.done).length,
    ...(s.end ? { end: s.end } : {}),
    first: s.order === 0,
    found: s.found,
    missed: s.missed,
    rung: s.rung ?? 0,
    points: pointsOf(s),
    walks: s.walks,
    until: f.guests[s.guest].gone ?? f.t,
  }))
/** Which guests walked as somebody had walked before: the guest, and an index into the habits. */
export const likesOf = (f: Fair): [guest: number, habit: number][] => f.minds.flatMap((m, i): [number, number][] => (m.like === undefined ? [] : [[i, m.like]]))

/** What has changed for one player since `before`: this goes over the network. */
export interface FairNews extends Partial<Omit<FairView, 't' | 'guests' | 'events'>> {
  t: number
  /** Only the guests with something new. */
  guests?: [index: number, guest: Guest][]
  events?: FairEvent[]
}
export function newsFor(before: FairView, now: FairView): FairNews {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const news: FairNews = { t: now.t }
  const guests = now.guests.flatMap((g, i): [number, Guest][] => (same(g, before.guests[i]) ? [] : [[i, g]]))
  if (guests.length) news.guests = guests
  if (now.events.length > before.events.length) news.events = now.events.slice(before.events.length)
  for (const key of ['me', 'here', 'out', 'wet', 'dance', 'closes', 'over'] as const) if (!same(now[key], before[key])) Object.assign(news, { [key]: now[key] })
  return news
}
export function withNews(view: FairView, { guests, events, ...rest }: FairNews): FairView {
  const all = [...view.guests]
  for (const [i, g] of guests ?? []) all[i] = g
  return { ...view, ...rest, guests: all, events: events ? [...view.events, ...events] : view.events }
}
