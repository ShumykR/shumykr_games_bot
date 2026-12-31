/** What happens at home while the train goes: a vacuum cleaner, a goat, somebody turns off the light. The cat lives in `ride.ts`. */
import type { Rng } from '../engine/types'
import { key, WIDE, type Cell, type Visit } from './field'
import { catAt, endOf, free, inTrain, isPre, NEVER, railAt, route, say, START_S, STEP_S, thing, townOf, wagon, type Ride } from './ride'

export interface Plan { k: Exclude<Visit, 'cat'>; at: number }
/** It sweeps three rows from `y` on, from one side of the carpet to the other (`side`: the way it goes). */
export interface Vacuum { y: number; side: 1 | -1; comes: number; goes: number }
/** `ate`: logs from the wagon. */
export interface Goat { x: number; y: number; from: Cell; at: number; next: number; goes: number; ate: number }
export interface Dark { from: number; to: number }

/** Everything is heard so long before. */
export const WARNS_S = 7
export const SWEEP_S = 4.5
export const ROWS = 3
/** Rails so near before the train are safe: nobody is to lose by the vacuum cleaner alone. */
const SAFE = 3
/** So many rows before the train are surely on the screen of a phone. */
const SEEN = 9
const GOAT_STEP_S = 0.6
const EATS_S = 3
const GOAT_S = 35
export const DARK_S = 25
const AGAIN_S = 3

/** What will happen on a new leg, and when. */
export function plan(r: Ride, rng: Rng): void {
  const { always, visits = 0 } = townOf(r)
  const bag: Visit[] = ['cat', 'vacuum', 'goat']
  while (bag.length > visits) bag.splice(Math.floor(rng() * bag.length), 1)
  if (rng() < 0.5) bag.reverse()
  if (always) bag.splice(Math.floor(rng() * (bag.length + 1)), 0, always)
  // Many people are quicker, and so is their train.
  const pace = Math.sqrt(r.haste)
  r.plans = []
  bag.forEach((k, i) => {
    const at = r.t + START_S + (18 + i * 32 + rng() * 10) / pace
    if (k === 'cat') r.catAt = at
    else r.plans!.push({ k, at })
  })
  leaveAll(r, true)
}
/** The end of a leg. */
export function leaveAll(r: Ride, plans = false): void {
  r.vacuum = r.goat = r.dark = null
  if (!plans) r.plans = []
}

export function visits(r: Ride, rng: Rng): void {
  for (const p of r.plans ?? []) if (r.t >= p.at) p.at = r.down === null && !r.linked && BEGIN[p.k](r, rng) ? NEVER : r.t + AGAIN_S
  if (r.plans?.some((p) => p.at === NEVER)) r.plans = r.plans.filter((p) => p.at !== NEVER)
  if (r.vacuum) sweep(r, r.vacuum)
  if (r.goat) graze(r, r.goat)
  if (r.dark && r.t >= r.dark.to) {
    r.dark = null
    say(r, { k: 'light', x: 0, y: 0 })
  }
}

const BEGIN: Record<Plan['k'], (r: Ride, rng: Rng) => boolean> = {
  vacuum: (r, rng) => {
    const [ex, ey] = endOf(r)
    // Never over water, a parcel or the station: what it takes must be a loss one can bear.
    const good = (y: number) => {
      for (let row = y; row < y + ROWS; row++) for (let x = 0; x < WIDE; x++) if (['water', 'bridge', 'parcel', 'house'].includes(thing(r, x, row))) return false
      return y + ROWS <= r.pre[0][1] - 1
    }
    // Near the end of the track, and where all can see it: with a long way laid that is before its end.
    const front = r.track[Math.floor(r.s)][1]
    const rows = (ey <= front + SEEN ? [-1, 0, 1, 2, 3, 4].map((far) => ey + far) : [SEEN, SEEN - 1, SEEN - 2].map((far) => front + far)).filter((y) => y <= front + SEEN && good(y)).slice(0, 3)
    if (!rows.length || r.cat) return false
    const y = rows[Math.floor(rng() * rows.length)]
    r.vacuum = { y, side: rng() < 0.5 ? 1 : -1, comes: r.t + WARNS_S, goes: r.t + WARNS_S + SWEEP_S }
    say(r, { k: 'hum', x: ex, y })
    return true
  },
  goat: (r, rng) => {
    const [, wy] = wagon(r)
    const side = rng() < 0.5 ? 0 : WIDE - 1
    for (const x of [side, WIDE - 1 - side])
      for (const y of [wy + 3, wy + 2, wy + 4, wy + 1, wy]) {
        if (!free(r, x, y) || railAt(r, x, y) >= 0) continue
        r.goat = { x, y, from: [x, y], at: r.t, next: r.t + 2, goes: r.t + GOAT_S, ate: 0 }
        say(r, { k: 'baa', x, y })
        return true
      }
    return false
  },
  dark: (r) => {
    r.dark = { from: r.t + WARNS_S, to: r.t + WARNS_S + DARK_S }
    say(r, { k: 'flick', x: 0, y: 0 })
    return true
  },
}

/** The column under the middle of the vacuum cleaner. It begins and ends beyond the edges. */
export const vacuumX = (v: Vacuum, t: number) => {
  const way = ((t - v.comes) / SWEEP_S) * (WIDE + 5) - 3
  return v.side > 0 ? way : WIDE - 1 - way
}
function sweep(r: Ride, v: Vacuum): void {
  if (r.t < v.comes) {
    if (r.linked) r.vacuum = null
    return
  }
  if (r.t >= v.goes) return void (r.vacuum = null)
  if (r.t - v.comes < 0.15) {
    say(r, { k: 'roar', x: v.side > 0 ? 0 : WIDE - 1, y: v.y + 1 })
    // A cat cannot bear it.
    if (r.cat) r.cat.goes = r.t
  }
  const x = vacuumX(v, r.t)
  const under = (c: Cell) => Math.abs(c[0] - x) <= 1.2 && c[1] >= v.y && c[1] < v.y + ROWS
  for (let col = Math.max(0, Math.ceil(x - 1.2)); col <= Math.min(WIDE - 1, x + 1.2); col++)
    for (let y = v.y; y < v.y + ROWS; y++) if (['tree', 'rock', 'wood', 'iron'].includes(thing(r, col, y))) delete r.cells[key(col, y)]
  if (!r.linked) {
    const cut = r.track.findIndex((c, i) => i >= Math.floor(r.s) + SAFE && under(c))
    if (cut >= 0) {
      const lost = r.track.splice(cut)
      r.laid -= lost.length
      // What it has not swallowed falls to pieces: the iron can be picked up.
      for (const [cx, cy] of lost.slice(1)) if ((cy < v.y || cy >= v.y + ROWS) && !thing(r, cx, cy)) r.cells[key(cx, cy)] = 'iron'
      for (const u of r.units) u.jobs = u.jobs.filter((j) => j.k !== 'lay')
      say(r, { k: 'swept', x: lost[0][0], y: lost[0][1], n: lost.length })
    }
  }
  for (const who of [...r.units, ...r.cows, ...(r.goat ? [r.goat] : [])]) {
    if (!under([who.x, who.y]) || inTrain(r, who.x, who.y)) continue
    const to = aside(r, v, [who.x, who.y])
    if (!to) continue
    Object.assign(who, { from: [who.x, who.y], x: to[0], y: to[1], at: r.t })
    if ('until' in who) Object.assign(who, { until: r.t + STEP_S * 1.5, works: false })
  }
}
/** The nearest free cell out of its way. */
function aside(r: Ride, v: Vacuum, [x, y]: Cell): Cell | null {
  let best: Cell | null = null
  let least = 99
  for (let row = v.y - 3; row < v.y + ROWS + 3; row++)
    for (let col = 0; col < WIDE; col++) {
      const far = Math.abs(col - x) + Math.abs(row - y)
      if ((row >= v.y && row < v.y + ROWS) || far >= least || !free(r, col, row) || catAt(r.cat, r.t, col, row)) continue
      best = [col, row]
      least = far
    }
  return best
}

/** It goes to the wagon and eats the logs, one by one. */
function graze(r: Ride, g: Goat): void {
  if (r.linked || r.t >= g.goes) {
    say(r, { k: 'fled', x: g.x, y: g.y })
    r.goat = null
    return
  }
  if (r.t < g.next) return
  const [wx, wy] = wagon(r)
  const near = (x: number, y: number) => Math.max(Math.abs(x - wx), Math.abs(y - wy)) === 1 && !inTrain(r, x, y)
  if (near(g.x, g.y)) {
    g.next = r.t + 1
    // It waits for its logs, but not for ever.
    if (!r.stock.wood) return
    r.stock.wood--
    g.ate++
    g.next = r.t + EATS_S
    return say(r, { k: 'munch', x: g.x, y: g.y })
  }
  g.next = r.t + GOAT_STEP_S
  const step = route(r, [g.x, g.y], near)
  if (step && !isPre(r, ...step)) Object.assign(g, { from: [g.x, g.y], x: step[0], y: step[1], at: r.t })
}
