/** The fair: its places, and how people walk round them. The middle of the field is 0, 0; y grows towards the viewer. */
import type { Rng } from '../engine/types'

export const WIDE = 78
export const LONG = 96
export type PlaceId = 'fruit' | 'pots' | 'mirror' | 'well' | 'honey' | 'music' | 'ride' | 'fate'
export type Point = readonly [x: number, y: number]

export interface Place {
  id: PlaceId
  x: number
  y: number
  /** Nobody walks nearer to the middle than this. */
  r: number
  /** Where one can hide from the rain. */
  roof: boolean
}
export const PLACES: readonly Place[] = [
  { id: 'fruit', x: -24, y: -31, r: 4.6, roof: true },
  { id: 'pots', x: 22, y: -33, r: 4.6, roof: true },
  { id: 'mirror', x: -26, y: -11, r: 3.4, roof: false },
  { id: 'well', x: 0, y: -5, r: 5, roof: false },
  { id: 'honey', x: 25, y: -8, r: 4.6, roof: true },
  { id: 'music', x: -23, y: 9, r: 4.8, roof: true },
  { id: 'ride', x: 22, y: 18, r: 5.6, roof: true },
  { id: 'fate', x: -6, y: 30, r: 4.9, roof: true },
]
export const placeOf = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!
export const GATE: Point = [0, -42]

/** So near to a place one is at it. */
const NEAR = 3.7
/** The room a person takes. */
const BODY = 0.6

export const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const placeAt = (p: Point): Place | null => PLACES.find((q) => apart(p, [q.x, q.y]) < q.r + NEAR) ?? null

/** The nearest point to `p` where one can stand. */
export function standable([x, y]: Point): Point {
  x = Math.max(-WIDE / 2 + 2, Math.min(WIDE / 2 - 2, x))
  y = Math.max(-LONG / 2 + 4, Math.min(LONG / 2 - 2, y))
  for (const p of PLACES) {
    const far = apart([x, y], [p.x, p.y])
    const least = p.r + BODY + 0.1
    if (far >= least) continue
    // From the very middle: towards the viewer, where one is seen.
    const [dx, dy] = far < 0.01 ? [0, 1] : [(x - p.x) / far, (y - p.y) / far]
    ;[x, y] = [p.x + dx * least, p.y + dy * least]
  }
  return [x, y]
}

/** A spot at the place, on the side turned to the viewer and away from the others who stand there. */
export function spotAt(place: Place, others: readonly Point[], rng: Rng, close = false): Point {
  let best: Point = GATE
  let room = -1
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * (-0.08 + 1.16 * rng())
    const r = place.r + 0.9 + rng() * (close ? 0.8 : 2.2)
    const p: Point = [place.x + Math.cos(a) * r, place.y + Math.sin(a) * r]
    const free = Math.min(9, ...others.map((o) => apart(o, p)))
    if (free > room) [best, room] = [p, free]
  }
  return standable(best)
}

/** A place in the ring of those who dance round the fiddler. */
export function danceSpot(others: readonly Point[], rng: Rng): Point {
  const { x, y } = placeOf('music')
  let best: Point = GATE
  let room = -1
  for (let i = 0; i < 6; i++) {
    const a = rng() * 2 * Math.PI
    const r = 8.6 + rng() * 4.4
    const p = standable([x + Math.cos(a) * r, y + Math.sin(a) * r])
    const free = Math.min(9, ...others.map((o) => apart(o, p)))
    if (free > room) [best, room] = [p, free]
  }
  return best
}
/** Near enough to the fiddler to be one of the dancers. */
export const dances = (p: Point) => apart(p, [placeOf('music').x, placeOf('music').y]) < 14.5

export function openSpot(rng: Rng): Point {
  return standable([(rng() - 0.5) * (WIDE - 8), -LONG / 2 + 9 + rng() * (LONG - 14)])
}

/** Can one walk straight from a to b? */
function straight(a: Point, b: Point): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const long = dx * dx + dy * dy
  return PLACES.every((p) => {
    const t = long ? Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / long)) : 0
    return apart([a[0] + dx * t, a[1] + dy * t], [p.x, p.y]) >= p.r + BODY
  })
}

/** Corners round every place, and which of them see one another. */
const CORNERS = 10
const corners: Point[] = PLACES.flatMap((p) =>
  Array.from({ length: CORNERS }, (_, i): Point => {
    const a = ((i + 0.5) / CORNERS) * 2 * Math.PI
    const r = (p.r + BODY + 0.1) / Math.cos(Math.PI / CORNERS)
    return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r]
  }),
)
const seen = corners.map((a) => corners.flatMap((b, i) => (a !== b && straight(a, b) ? [i] : [])))

/** The shortest way that goes round the places: the points to walk through, from the first to the last. */
export function wayTo(from: Point, to: Point): Point[] {
  if (straight(from, to)) return [from, to]
  const cost = corners.map((c) => (straight(from, c) ? apart(from, c) : Infinity))
  const before = corners.map(() => -1)
  const done = new Set<number>()
  let last = -1
  let best = Infinity
  for (;;) {
    let at = -1
    for (let i = 0; i < corners.length; i++) if (!done.has(i) && cost[i] < best && (at < 0 || cost[i] < cost[at])) at = i
    if (at < 0) break
    done.add(at)
    if (straight(corners[at], to) && cost[at] + apart(corners[at], to) < best) [last, best] = [at, cost[at] + apart(corners[at], to)]
    for (const next of seen[at]) {
      const c = cost[at] + apart(corners[at], corners[next])
      if (c < cost[next]) [cost[next], before[next]] = [c, at]
    }
  }
  const way: Point[] = [to]
  for (let i = last; i >= 0; i = before[i]) way.unshift(corners[i])
  return [from, ...way]
}

/** One walk: along the way from the moment `at`. After the last point the person stands there. */
export interface Leg {
  way: Point[]
  at: number
  speed: number
}
export const lengthOf = ({ way }: Leg) => way.reduce((sum, p, i) => (i ? sum + apart(way[i - 1], p) : 0), 0)
export const endOf = (leg: Leg) => leg.at + lengthOf(leg) / leg.speed
export const targetOf = ({ way }: Leg) => way[way.length - 1]

/** Where the person is at the moment t, and where they look. */
export function whereIs({ way, at, speed }: Leg, t: number): { p: Point; dir: number; walks: boolean } {
  let left = Math.max(0, t - at) * speed
  let dir = 0
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]]
    const long = apart(a, b)
    if (long < 1e-6) continue
    dir = Math.atan2(b[1] - a[1], b[0] - a[0])
    if (left < long) return { p: [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long], dir, walks: true }
    left -= long
  }
  return { p: targetOf({ way, at, speed }), dir, walks: false }
}
