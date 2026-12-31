/** A ride of the train: what the players and the train do, tick by tick. Nothing here knows of a screen or a server. */
import type { Rng } from '../engine/types'
import { cellOf, key, newLeg, PARCELS, ROADS, SIDES, steps, TOWNS, WIDE, type Cell, type Cells, type TownId } from './field'
import { leaveAll, plan, visits, type Dark, type Goat, type Plan, type Vacuum } from './visits'

export const TICK = 0.1
/** Seconds of a step and of a stroke of work. */
export const STEP_S = 0.22
export const CUT_S = 0.75
const BOT_SLOW = 1.5
const TAKE_S = 0.7
const HAND_S = 0.2
/** One log and one ingot become one rail. */
export const MAKE_S = 1.4
/** So many rails fit in the wagon. */
export const RAILS = 6
export const HANDS = 3
export const JOBS = 6
/** The cat goes after so many seconds of petting by one; it goes by itself in the end. */
export const PET_S = 6
const CAT_S = 45
/** The cat is seen coming for so long. */
export const CAT_COMES_S = 7
const RAISE_S = 2.4
/** Of one wagon and the next. */
export const CAR = 1.15
/** The first train waits for the first rail, but not for ever. */
const PATIENCE_S = 40
export const START_S = 8
/** A moment that never comes. Not Infinity: a message cannot carry it. */
export const NEVER = 1e9
/** One without work who is so far behind the wagon runs after it: beyond the edge of the screen nobody finds their doll. */
const BEHIND = 3
/** No more dolls than this on the carpet. */
export const CREW = 6
/** Whoever comes to a tree that is gone takes the next one, if it is so near. */
const NEXT_ONE = 2

export type Load = 'wood' | 'iron' | 'rail' | 'parcel'
/** What the wagon counts for the rails. */
export type Stock = Exclude<Load, 'parcel'>
export type JobKind = 'go' | 'cut' | 'pick' | 'wagon' | 'lay' | 'bridge' | 'lift' | 'take' | 'shoo' | 'pet' | 'raise'
/** `wood`: go to the wagon for logs, for a bridge. `what`: what was to be cut, should somebody else be quicker. */
export interface Job { k: JobKind; x: number; y: number; cow?: number; goat?: true; wood?: true; what?: 'tree' | 'rock' }
/** What a player has done, for the medals. */
export type Deed = 'tree' | 'rock' | 'lay' | 'bridge' | 'take' | 'pet' | 'shoo' | 'raise' | 'parcel' | 'give'
export interface Unit {
  x: number
  y: number
  /** Where it comes from, when it set off and when it will be there; the same two moments for a piece of work. */
  from: Cell
  at: number
  until: number
  works: boolean
  jobs: Job[]
  hand: Load | null
  n: number
  /** Led by the computer: it only gathers. */
  bot?: true
  did?: Partial<Record<Deed, number>>
}
export interface Cow { x: number; y: number; from: Cell; at: number; next: number }
export interface Cat { x: number; y: number; comes: number; goes: number; calm: number }
export type Tool = 'axe' | 'basket' | 'boots' | 'coal' | 'press' | 'helper'
export const TOOLS: readonly Tool[] = ['axe', 'basket', 'boots', 'coal', 'press', 'helper']
export type Refusal = 'hands' | 'full' | 'norail' | 'nowood' | 'noway' | 'cow' | 'nothing' | 'keep'

export type RideEvent = { x: number; y: number } & (
  | { k: 'fell'; what: 'tree' | 'rock'; loose: boolean }
  | { k: 'drop'; load: Load; n: number }
  | { k: 'got'; n: number }
  | { k: 'made' | 'lay' | 'bridge' | 'lift' | 'take' | 'pick' | 'moo' | 'meow' | 'purr' | 'bye' | 'link' | 'crash' | 'raised' | 'home' | 'off' }
  /** The visits. `hum`, `baa` and `flick` come before, `lost`: parcels that fell out of the wagon, `swept`: rails. */
  | { k: 'hum' | 'roar' | 'baa' | 'munch' | 'fled' | 'flick' | 'light' }
  | { k: 'lost' | 'swept'; n: number }
  | { k: 'no'; seat: number; why: Refusal }
)

export interface Ride {
  t: number
  phase: 'ride' | 'station' | 'won' | 'lost'
  towns: TownId[]
  leg: number
  cells: Cells
  /** All rails from the first; the train is at `s`, counted in them. Those in `taken` were taken up behind it. */
  track: Cell[]
  taken: number[]
  s: number
  /** For those who find the train slow. */
  haste: number
  /** The train stands until then. */
  waits: number
  /** Whether anybody has laid a rail yet. */
  begun: boolean
  pre: Cell[]
  side: 1 | -1
  linked: boolean
  stock: Record<Stock, number>
  /** How far the next rail is, from 0 to 1. */
  make: number
  tools: Partial<Record<Tool, number>>
  offer: Tool[]
  units: Unit[]
  cows: Cow[]
  cat: Cat | null
  /** When the cat of this leg will come. */
  catAt: number
  /** The train lies on its side, and how far it has been raised, from 0 to 1. */
  down: number | null
  crashes: number
  laid: number
  events: RideEvent[]
  /** The whole road to Kyiv, with parcels and visits. Without it a ride is as it was at first, which apps not yet updated know: two legs. */
  full?: true
  /** At a station: where one can go next. */
  roads?: TownId[]
  parcels?: number
  plans?: Plan[]
  vacuum?: Vacuum | null
  goat?: Goat | null
  dark?: Dark | null
}

const unit = (x: number, y: number, bot = false): Unit => ({ x, y, from: [x, y], at: 0, until: 0, works: false, jobs: [], hand: null, n: 0, ...(bot ? { bot: true as const } : {}) })
export const townOf = (r: Ride) => TOWNS[r.towns[r.leg]]
export const endOf = (r: Ride): Cell => r.track[r.track.length - 1]
export const thing = (r: Ride, x: number, y: number) => r.cells[key(x, y)]
export const capOf = (r: Ride) => HANDS + (r.tools.basket ?? 0) * 2
/** Rails between the train and the end of the track. */
export const leadOf = (r: Ride) => r.track.length - r.s - 0.5
/** Rails still to be laid, if one goes straight. */
export const missing = (r: Ride) => (r.linked ? 0 : steps(endOf(r), r.pre[0]) - 1)
export const speedOf = (r: Ride) => (r.linked ? 2.4 : townOf(r).speed * r.haste * 0.82 ** (r.tools.coal ?? 0))

/** The more there are, the faster the train, so that there is work for all. */
export const paceFor = (players: number) => 1 + 0.28 * (players - 1)

/** `first`: the first town of the whole road; without it the road is short. */
export function newRide(players: number, bots: number, rng: Rng, haste = 1, first?: TownId): Ride {
  const track: Cell[] = Array.from({ length: 9 }, (_, i) => [4, i])
  const r: Ride = {
    t: 0, phase: 'ride', towns: first ? [first] : ['rivne', 'zhytomyr'], leg: 0, cells: {}, track, taken: [], s: 4, haste, waits: PATIENCE_S, begun: false, pre: [], side: 1, linked: false,
    stock: { wood: 0, iron: 0, rail: 0 }, make: 0, tools: {}, offer: [], units: [], cows: [], cat: null, catAt: NEVER, down: null, crashes: 0, laid: 0, events: [],
    ...(first ? { full: true as const, parcels: 0 } : {}),
  }
  setOut(r, rng)
  const places: Cell[] = [[5, 6], [3, 6], [5, 4], [3, 4], [6, 5], [2, 5]]
  r.units = places.slice(0, players + bots).map(([x, y], i) => unit(x, y, i >= players))
  return r
}

function setOut(r: Ride, rng: Rng): void {
  const town = townOf(r)
  const leg = newLeg(town, endOf(r), rng, r.full ? PARCELS : 0)
  // What has been left behind is not needed any more.
  const behind = r.track[Math.floor(r.s)][1] - 12
  for (const k of Object.keys(r.cells)) if (cellOf(k)[1] < behind) delete r.cells[k]
  Object.assign(r.cells, leg.cells)
  r.pre = leg.pre
  r.side = leg.side
  r.linked = false
  r.cows = leg.cows.map(([x, y]) => ({ x, y, from: [x, y], at: r.t, next: r.t + 3 + rng() * 4 }))
  r.cat = null
  r.catAt = NEVER
  if (r.full) plan(r, rng)
  else if (town.cat) r.catAt = r.t + 32 + rng() * 14
}

// ---------- Who is where

const carAt = (r: Ride, i: number): Cell => r.track[Math.max(0, Math.floor(r.s - i * CAR))]
export const wagon = (r: Ride): Cell => carAt(r, 1)
export const trainCells = (r: Ride): Cell[] => [0, 1, 2].map((i) => carAt(r, i))
export const inTrain = (r: Ride, x: number, y: number) => trainCells(r).some((c) => c[0] === x && c[1] === y)
/** The cat lies over four cells in a row. */
export const catAt = (cat: Cat | null, t: number, x: number, y: number) => !!cat && t >= cat.comes && y === cat.y && x >= cat.x && x < cat.x + 4
export const railAt = (r: Ride, x: number, y: number) => {
  for (let i = r.track.length - 1; i >= 0; i--) if (r.track[i][0] === x && r.track[i][1] === y) return r.taken.includes(i) ? -1 : i
  return -1
}
export const isPre = (r: Ride, x: number, y: number) => r.pre.some((c) => c[0] === x && c[1] === y)
export function free(r: Ride, x: number, y: number): boolean {
  if (x < 0 || x >= WIDE || y < 0 || y > r.pre[r.pre.length - 1][1]) return false
  const c = thing(r, x, y)
  return c !== 'tree' && c !== 'rock' && c !== 'water' && c !== 'house' && !catAt(r.cat, r.t, x, y)
}

/** The first step of the shortest way to a cell that suits; null as the step if one is there, undefined if there is no way. */
export function route(r: Ride, from: Cell, suits: (x: number, y: number) => boolean): Cell | null | undefined {
  // Counted anew for every step of everybody, so without strings where it can be.
  const at = (x: number, y: number) => y * WIDE + x
  const seen = new Set([at(...from)])
  const queue: [Cell, Cell | null][] = [[from, null]]
  for (const [[x, y], first] of queue) {
    if (suits(x, y)) return first
    for (const [a, b] of SIDES) {
      const [nx, ny] = [x + a, y + b]
      if (nx < 0 || nx >= WIDE || seen.has(at(nx, ny))) continue
      seen.add(at(nx, ny))
      if (free(r, nx, ny)) queue.push([[nx, ny], first ?? [nx, ny]])
    }
  }
}
/** Whether one who stands there can do the job. */
function reach(r: Ride, job: Job): (x: number, y: number) => boolean {
  switch (job.k) {
    case 'go':
    case 'pick':
      return (x, y) => x === job.x && y === job.y
    case 'wagon':
    case 'raise': {
      const cars = job.k === 'raise' ? trainCells(r) : [wagon(r), carAt(r, 2)]
      // On a bridge there may be nowhere to stand but on the train itself.
      return (x, y) => cars.some((c) => Math.max(Math.abs(x - c[0]), Math.abs(y - c[1])) <= 1)
    }
    case 'pet':
      return (x, y) => !!r.cat && SIDES.some(([a, b]) => catAt(r.cat, r.t, x + a, y + b))
    case 'shoo':
      return (x, y) => Math.abs(x - job.x) + Math.abs(y - job.y) <= 1
    default:
      return (x, y) => Math.abs(x - job.x) + Math.abs(y - job.y) === 1 && !inTrain(r, x, y)
  }
}

// ---------- What a touch means

/** The end of the track once the player has laid all they plan to. */
export function plannedEnd(r: Ride, seat: number): Cell {
  const lays = r.units[seat].jobs.filter((j) => j.k === 'lay')
  const last = lays[lays.length - 1]
  return last ? [last.x, last.y] : endOf(r)
}
export function layable(r: Ride, x: number, y: number, end: Cell): boolean {
  return !r.linked && free(r, x, y) && steps(end, [x, y]) === 1 && railAt(r, x, y) < 0 && !isPre(r, x, y)
}
/** Has rails, or is going to the wagon when there will be some. */
export function hasRails(r: Ride, u: Unit): boolean {
  if (u.hand === 'rail' && u.n > u.jobs.filter((j) => j.k === 'lay').length) return true
  const brings = (load: Stock) => r.stock[load] + (u.hand === load ? u.n : 0)
  return u.jobs.some((j) => j.k === 'wagon' && !j.wood) && (r.stock.rail > 0 || Math.min(brings('wood'), brings('iron')) > 0)
}
/** Cells where the player may put the next rail. */
export function openEnds(r: Ride, seat: number): Cell[] {
  if (!hasRails(r, r.units[seat]) || r.phase !== 'ride') return []
  const end = plannedEnd(r, seat)
  const planned = r.units[seat].jobs
  return SIDES.map(([a, b]): Cell => [end[0] + a, end[1] + b]).filter(([x, y]) => layable(r, x, y, end) && !planned.some((j) => j.k === 'lay' && j.x === x && j.y === y))
}

function jobAt(r: Ride, seat: number, x: number, y: number): Job | null {
  const u = r.units[seat]
  const what = thing(r, x, y)
  if (catAt(r.cat, r.t, x, y)) return { k: 'pet', x, y }
  const cow = r.cows.findIndex((c) => c.x === x && c.y === y)
  if (cow >= 0) return { k: 'shoo', x, y, cow }
  if (r.goat && r.goat.x === x && r.goat.y === y) return { k: 'shoo', x, y, goat: true }
  if (inTrain(r, x, y)) return { k: r.down === null ? 'wagon' : 'raise', x, y }
  if (openEnds(r, seat).some((c) => c[0] === x && c[1] === y)) return { k: 'lay', x, y }
  switch (what) {
    case 'tree':
    case 'rock':
      return { k: 'cut', x, y, what }
    case 'wood':
    case 'iron':
    case 'parcel':
      return { k: 'pick', x, y }
    case 'water':
      return { k: 'bridge', x, y }
  }
  const rail = railAt(r, x, y)
  if (rail >= 0 && !isPre(r, x, y)) {
    if (rail < r.s - 2 * CAR - 1) return { k: 'take', x, y }
    // The last one can be lifted, if it leads the wrong way and the train is not upon it.
    if (rail === r.track.length - 1 && !r.linked && rail > r.s + 1.4 && r.laid > 0 && (!u.hand || u.hand === 'rail')) return { k: 'lift', x, y }
  }
  return null
}

/** What a touch at a point of the carpet asks for: the cell under the finger, or what lies close to it, for a finger is wider than a cell. */
export function aim(r: Ride, seat: number, px: number, py: number): Job | null {
  const [x, y] = [Math.round(px), Math.round(py)]
  const here = jobAt(r, seat, x, y)
  if (here) return here
  let best: Job | null = null
  let least = 0.85
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const far = Math.hypot(x + a - px, y + b - py)
      if (far >= least) continue
      const job = jobAt(r, seat, x + a, y + b)
      if (job) [best, least] = [job, far]
    }
  return best ?? (free(r, x, y) ? { k: 'go', x, y } : null)
}

/** A touch. One more at the same mark takes it back; one at an empty cell drops all the plans. */
export function touch(r: Ride, seat: number, px: number, py: number): void {
  const u = r.units[seat]
  if (r.phase !== 'ride' || !u) return
  const marked = u.jobs.findIndex((j) => j.k !== 'go' && Math.round(px) === j.x && Math.round(py) === j.y)
  if (marked >= 0 && u.jobs[marked].k !== 'wagon') {
    // Rails that were to follow have nothing to follow now.
    const lay = u.jobs[marked].k === 'lay'
    u.jobs = u.jobs.filter((j, i) => i !== marked && !(lay && i > marked && j.k === 'lay'))
    if (!marked) stop(r, u)
    return
  }
  const job = aim(r, seat, px, py)
  if (!job) return
  if (job.k === 'go') {
    u.jobs = [job]
    return stop(r, u)
  }
  if (u.jobs[0]?.k === 'go') u.jobs = []
  // A bridge is of wood: whoever has none goes to the wagon for it first.
  const gets = u.hand === 'wood' ? u.n : u.jobs.some((j) => j.wood || j.k === 'take' || (j.k === 'cut' && thing(r, j.x, j.y) === 'tree')) ? 1 : 0
  if (job.k === 'bridge' && !gets && r.stock.wood && u.jobs.length < JOBS - 1) u.jobs.push({ k: 'wagon', x: 0, y: 0, wood: true })
  if (u.jobs.length < JOBS && !(job.k === u.jobs[u.jobs.length - 1]?.k && (job.k === 'wagon' || job.k === 'pet' || job.k === 'raise'))) u.jobs.push(job)
}
/** A finger drawn over the carpet lays rails and nothing else. */
export function draw(r: Ride, seat: number, px: number, py: number): boolean {
  const [x, y] = [Math.round(px), Math.round(py)]
  const u = r.units[seat]
  if (r.phase !== 'ride' || !u || u.jobs.length >= JOBS || !openEnds(r, seat).some((c) => c[0] === x && c[1] === y)) return false
  u.jobs.push({ k: 'lay', x, y })
  return true
}
/** Leaves the work; a step is walked to its end. */
function stop(r: Ride, u: Unit): void {
  if (u.works) Object.assign(u, { works: false, until: r.t })
}

// ---------- The work

/** Those led by the computer leave what they do: there is something more urgent. */
function callBots(r: Ride): void {
  for (const u of r.units) if (u.bot && u.jobs[0]?.k !== 'pet') {
    u.jobs = []
    stop(r, u)
  }
}
export const say = (r: Ride, e: RideEvent) => void r.events.push(e)
function give(u: Unit, load: Load): void {
  u.hand = load
  u.n++
}
/** Whether there is room for one more of these in the hands. */
const holds = (r: Ride, u: Unit, load: Load) => (load === 'parcel' ? !u.n : (!u.n || u.hand === load) && u.n < capOf(r))
const did = (u: Unit, deed: Deed, n = 1) => void (u.did = { ...u.did, [deed]: (u.did?.[deed] ?? 0) + n })
/** All from the hands into the wagon. */
function unload(r: Ride, u: Unit): void {
  if (u.hand === 'parcel') {
    r.parcels = (r.parcels ?? 0) + u.n
    did(u, 'parcel')
  } else if (u.hand) r.stock[u.hand] += u.n
  Object.assign(u, { hand: null, n: 0 })
}
function spend(u: Unit): void {
  if (!--u.n) u.hand = null
}

/** Somebody else was quicker: the job goes over to such a thing close by that nobody has marked. */
function another(r: Ride, u: Unit, job: Job): boolean {
  if (u.bot || job.k !== 'cut' || !job.what) return false
  const marked = (x: number, y: number) => r.units.some((o) => o.jobs.some((j) => j.x === x && j.y === y))
  for (let far = 1; far <= NEXT_ONE; far++)
    for (let a = -far; a <= far; a++)
      for (const b of new Set([far - Math.abs(a), Math.abs(a) - far])) {
        const [x, y] = [job.x + a, job.y + b]
        if (thing(r, x, y) !== job.what || marked(x, y)) continue
        Object.assign(job, { x, y })
        return true
      }
  return false
}

/** How long it takes; null if there is nothing to do. `why` is told to the player. */
function lasts(r: Ride, u: Unit, job: Job): number | null | Refusal {
  const { x, y } = job
  const c = thing(r, x, y)
  switch (job.k) {
    case 'cut':
      return c === 'tree' || c === 'rock' ? (CUT_S * 0.6 ** (r.tools.axe ?? 0)) * (u.bot ? BOT_SLOW : 1) : null
    case 'pick':
      return c === 'wood' || c === 'iron' || c === 'parcel' ? (holds(r, u, c) ? 0.05 : u.n && u.hand !== c ? 'hands' : 'full') : null
    case 'wagon':
      return HAND_S
    case 'bridge':
      return c === 'water' ? (u.hand === 'wood' ? HAND_S : 'nowood') : null
    case 'lay':
      if (!layable(r, x, y, endOf(r))) return r.cows.some((w) => w.x === x && w.y === y) ? 'cow' : null
      if (r.cows.some((w) => w.x === x && w.y === y)) return 'cow'
      return u.hand === 'rail' ? 0.15 : 'norail'
    case 'lift':
      return endOf(r)[0] === x && endOf(r)[1] === y && !r.linked && r.track.length - 1 > r.s + 1.4 ? (holds(r, u, 'rail') ? HAND_S : 'full') : null
    case 'take':
      return railAt(r, x, y) >= 0 ? (holds(r, u, 'wood') ? TAKE_S : u.n && u.hand !== 'wood' ? 'hands' : 'full') : null
    case 'shoo':
      return job.goat && !r.goat ? null : 0.1
    case 'pet':
      return r.cat && r.cat.calm < 1 ? 0.5 : null
    case 'raise':
      return r.down === null ? null : 0.4
    default:
      return null
  }
}

/** The work is done. True if the job goes on. */
function done(r: Ride, u: Unit, seat: number, job: Job, rng: Rng): boolean {
  const { x, y } = job
  const k = key(x, y)
  const c = thing(r, x, y)
  switch (job.k) {
    case 'cut': {
      if (c !== 'tree' && c !== 'rock') return another(r, u, job)
      const load = c === 'tree' ? 'wood' : 'iron'
      const loose = !holds(r, u, load)
      if (loose) r.cells[k] = load
      else {
        delete r.cells[k]
        give(u, load)
      }
      did(u, c)
      say(r, { k: 'fell', x, y, what: c, loose })
      if (loose && !u.bot) say(r, { k: 'no', x, y, seat, why: u.hand !== load ? 'hands' : 'full' })
      return false
    }
    case 'pick':
      if ((c === 'wood' || c === 'iron' || c === 'parcel') && holds(r, u, c)) {
        delete r.cells[k]
        give(u, c)
        say(r, { k: 'pick', x, y })
      }
      return false
    case 'wagon': {
      const [wx, wy] = wagon(r)
      if (job.wood) {
        unload(r, u)
        const n = Math.min(r.stock.wood, capOf(r), Math.max(1, u.jobs.filter((j) => j.k === 'bridge').length))
        r.stock.wood -= n
        Object.assign(u, { hand: n ? 'wood' : null, n })
        return false
      }
      if (u.hand && u.hand !== 'rail') {
        say(r, { k: 'drop', x: wx, y: wy, load: u.hand, n: u.n })
        if (u.hand !== 'parcel') did(u, 'give', u.n)
        unload(r, u)
        if (u.bot || !r.stock.rail) return false
      }
      const n = Math.min(r.stock.rail, capOf(r) - u.n)
      if (n && !u.bot) {
        r.stock.rail -= n
        Object.assign(u, { hand: 'rail', n: u.n + n })
        say(r, { k: 'got', x: wx, y: wy, n })
      } else if (u.hand === 'rail' && !u.jobs.some((j) => j.k === 'lay')) {
        // Came with rails for nothing more: puts them back, and the hands are free.
        say(r, { k: 'drop', x: wx, y: wy, load: 'rail', n: u.n })
        unload(r, u)
      } else if (!u.bot) say(r, { k: 'no', x: wx, y: wy, seat, why: 'nothing' })
      return false
    }
    case 'bridge':
      if (c === 'water' && u.hand === 'wood') {
        spend(u)
        r.cells[k] = 'bridge'
        did(u, 'bridge')
        say(r, { k: 'bridge', x, y })
      }
      return false
    case 'lay':
      if (u.hand !== 'rail' || !layable(r, x, y, endOf(r))) return false
      spend(u)
      did(u, 'lay')
      if (c === 'wood' || c === 'iron') r.stock[c]++
      if (c === 'parcel') {
        r.parcels = (r.parcels ?? 0) + 1
        say(r, { k: 'drop', x, y, load: 'parcel', n: 1 })
      }
      if (c !== 'bridge') delete r.cells[k]
      r.track.push([x, y])
      r.laid++
      say(r, { k: 'lay', x, y })
      if (!r.begun) {
        r.begun = true
        r.waits = Math.min(r.waits, r.t + 2)
      }
      link(r)
      return false
    case 'lift':
      if (endOf(r)[0] === x && endOf(r)[1] === y && holds(r, u, 'rail') && !r.linked) {
        r.track.pop()
        r.laid--
        give(u, 'rail')
        say(r, { k: 'lift', x, y })
      }
      return false
    case 'take': {
      const i = railAt(r, x, y)
      if (i < 0 || !holds(r, u, 'wood')) return false
      r.taken.push(i)
      did(u, 'take')
      give(u, 'wood')
      say(r, { k: 'take', x, y })
      return false
    }
    case 'shoo':
      if (job.goat) {
        if (!r.goat) return false
        // It gives one log back, if it has eaten any.
        if (r.goat.ate) r.stock.wood++
        say(r, { k: 'fled', x: r.goat.x, y: r.goat.y })
        r.goat = null
      } else if (r.cows[job.cow!]) wander(r, r.cows[job.cow!], rng, true)
      did(u, 'shoo')
      return false
    case 'pet':
      if (!r.cat) return false
      if (!r.cat.calm) {
        say(r, { k: 'purr', x, y })
        callBots(r)
      }
      did(u, 'pet')
      r.cat.calm += 0.5 / PET_S
      if (r.cat.calm < 1) return true
      r.cat.goes = r.t
      return false
    case 'raise':
      if (r.down === null) return false
      did(u, 'raise')
      r.down += 0.4 / RAISE_S
      if (r.down < 1) return true
      r.down = null
      r.stock.rail += 3
      r.s = Math.max(4, r.s - 2)
      r.waits = r.t + START_S
      say(r, { k: 'raised', x, y })
      return false
    default:
      return false
  }
}

function link(r: Ride): void {
  const gate = r.pre[0]
  if (steps(endOf(r), gate) !== 1) return
  r.track.push(...r.pre)
  r.linked = true
  r.waits = Math.min(r.waits, r.t + 0.6)
  for (const u of r.units) u.jobs = u.jobs.filter((j) => j.k !== 'lay')
  say(r, { k: 'link', x: gate[0], y: gate[1] })
}

/** A cow goes to a cell close by, but never onto the rails. */
function wander(r: Ride, c: Cow, rng: Rng, scared = false): void {
  const good = ([x, y]: Cell) => free(r, x, y) && railAt(r, x, y) < 0 && !isPre(r, x, y) && !r.cows.some((o) => o.x === x && o.y === y)
  let open = SIDES.map(([a, b]): Cell => [c.x + a, c.y + b]).filter(good)
  // Shut in, a scared one leaps to the nearest place there is, or it would block the way for ever.
  if (!open.length && scared) {
    const all: Cell[] = []
    for (let x = 0; x < WIDE; x++) for (let y = c.y - 4; y <= c.y + 4; y++) if (good([x, y])) all.push([x, y])
    open = all.sort((a, b) => steps(a, [c.x, c.y]) - steps(b, [c.x, c.y])).slice(0, 1)
  }
  if (open.length) {
    const [x, y] = open[Math.floor(rng() * open.length)]
    Object.assign(c, { from: [c.x, c.y], x, y, at: r.t })
  }
  if (scared) say(r, { k: 'moo', x: c.x, y: c.y })
  c.next = r.t + (scared ? 6 : 3) + rng() * 4
}

/** To the nearest place beside the wagon. */
function follow(r: Ride, u: Unit): Job | null {
  const [wx, wy] = wagon(r)
  let to: Job | null = null
  route(r, [u.x, u.y], (x, y) => Math.abs(x - wx) <= 2 && Math.abs(y - wy) <= 1 && !inTrain(r, x, y) && !!(to = { k: 'go', x, y }))
  return to
}

export type Think = (r: Ride, seat: number) => Job | null

function live(r: Ride, u: Unit, seat: number, rng: Rng, think: Think): void {
  // One may climb over the train, else it would cut people off, but nobody stays on it who can step down.
  if (!u.jobs.length && u.until <= r.t && inTrain(r, u.x, u.y)) {
    const aside = route(r, [u.x, u.y], (x, y) => !inTrain(r, x, y))
    if (aside) return void Object.assign(u, { from: [u.x, u.y], x: aside[0], y: aside[1], at: r.t, until: r.t + STEP_S, works: false })
  }
  for (let i = 0; i < 4 && u.until <= r.t; i++) {
    const from = Math.max(u.until, r.t - TICK)
    const job = u.jobs[0]
    if (u.works) {
      u.works = false
      if (job && !done(r, u, seat, job, rng)) u.jobs.shift()
      continue
    }
    if (!job) {
      const next = u.bot && !r.linked ? think(r, seat) : u.y < wagon(r)[1] - BEHIND ? follow(r, u) : null
      if (!next) return void Object.assign(u, { from: [u.x, u.y], until: u.bot ? r.t + 0.5 : u.until })
      u.jobs.push(next)
      continue
    }
    const cow = job.k !== 'shoo' ? null : job.goat ? r.goat : r.cows[job.cow!]
    if (cow) [job.x, job.y] = [cow.x, cow.y]
    if (job.k === 'wagon') [job.x, job.y] = wagon(r)
    const step = route(r, [u.x, u.y], reach(r, job))
    if (step) {
      const slow = (thing(r, ...step) === 'bog' || inTrain(r, ...step) ? 2 : 1) * (u.bot ? BOT_SLOW : 1) * 0.8 ** (r.tools.boots ?? 0)
      Object.assign(u, { from: [u.x, u.y], x: step[0], y: step[1], at: from, until: from + STEP_S * slow })
      continue
    }
    const time = step === undefined ? 'noway' : job.k === 'go' ? null : lasts(r, u, job)
    if (typeof time === 'number') Object.assign(u, { from: [u.x, u.y], works: true, at: from, until: from + time })
    else if (time === null && another(r, u, job)) continue
    else {
      u.jobs.shift()
      if (time === 'norail') u.jobs = u.jobs.filter((j) => j.k !== 'lay')
      if (time && !u.bot) say(r, { k: 'no', x: job.x, y: job.y, seat, why: time })
    }
  }
}

/** The cat lies down across the way, ahead of the last rail; whatever stood there is flattened. */
function cat(r: Ride, rng: Rng): void {
  if (r.cat) {
    if (r.t >= r.cat.goes) {
      say(r, { k: 'bye', x: r.cat.x, y: r.cat.y })
      r.cat = null
      return
    }
    if (r.t < r.cat.comes || r.t - TICK >= r.cat.comes) return
    // Rails may have been laid there meanwhile, and it never lies down on rails: a little farther then, or not at all.
    const clear = (y: number) => [0, 1, 2, 3].every((i) => railAt(r, r.cat!.x + i, y) < 0 && !['water', 'bridge'].includes(thing(r, r.cat!.x + i, y)))
    while (r.cat.y <= r.pre[0][1] - 2 && !clear(r.cat.y)) r.cat.y++
    if (r.linked || r.cat.y > r.pre[0][1] - 2) return void (r.cat = null)
    for (let i = 0; i < 4; i++) {
      const [x, y] = [r.cat.x + i, r.cat.y]
      delete r.cells[key(x, y)]
      for (const c of r.cows) if (c.x === x && c.y === y) Object.assign(c, { from: [x, y], y: y + 1, at: r.t })
      for (const u of r.units) if (u.x === x && u.y === y) Object.assign(u, { from: [x, y], y: y - 1, at: r.t, until: r.t + STEP_S, works: false })
    }
    return
  }
  if (r.t < r.catAt || r.linked || r.down !== null) return
  const [ex, ey] = endOf(r)
  const y = ey + 4
  // Never upon rails, nor so near to the station that it could not be passed.
  if (y > r.pre[0][1] - 2) return void (r.catAt = NEVER)
  const x = Math.max(0, Math.min(WIDE - 4, ex - 1 - Math.floor(rng() * 2)))
  if ([0, 1, 2, 3].some((i) => ['water', 'bridge'].includes(thing(r, x + i, y)))) return void (r.catAt = r.t + 3)
  r.cat = { x, y, comes: r.t + CAT_COMES_S, goes: r.t + CAT_COMES_S + CAT_S, calm: 0 }
  r.catAt = NEVER
  say(r, { k: 'meow', x, y })
}

/** The next tenth of a second. `think` leads those whom the computer plays. */
export function tick(r: Ride, rng: Rng, think: Think): void {
  if (r.phase !== 'ride') return
  r.t += TICK
  cat(r, rng)
  if (r.full) visits(r, rng)
  // The cat may have come upon a planned rail or upon the end: plans of rails under it are void.
  if (r.cat && r.t >= r.cat.comes) for (const u of r.units) if (u.jobs.some((j) => j.k === 'lay' && catAt(r.cat, r.t, j.x, j.y))) u.jobs = u.jobs.filter((j) => j.k !== 'lay')
  r.units.forEach((u, i) => live(r, u, i, rng, think))
  for (const c of r.cows) if (r.t >= c.next) wander(r, c, rng)
  if (r.stock.wood && r.stock.iron && r.stock.rail < RAILS && r.down === null) {
    r.make += (TICK / MAKE_S) * 2 ** (r.tools.press ?? 0)
    if (r.make >= 1) {
      r.make = 0
      r.stock.wood--
      r.stock.iron--
      r.stock.rail++
      const [x, y] = wagon(r)
      say(r, { k: 'made', x, y })
    }
  }
  if (r.down !== null || r.t < r.waits) return
  if (r.t - TICK < r.waits) say(r, { k: 'off', x: 0, y: 0 })
  r.s += TICK * speedOf(r)
  const front = r.track[Math.floor(r.s)]
  if (r.linked && front && front[1] >= r.pre[2][1] && front[0] === r.pre[0][0]) arrive(r, rng)
  else if (r.s + 0.5 >= r.track.length) crash(r)
}

function crash(r: Ride): void {
  const [x, y] = endOf(r)
  say(r, { k: 'crash', x, y })
  // The first time the train is put back; the second is the last.
  if (r.parcels) {
    say(r, { k: 'lost', x, y, n: r.parcels })
    r.parcels = 0
  }
  if (++r.crashes > 1) r.phase = 'lost'
  else {
    r.down = 0
    callBots(r)
  }
}

function arrive(r: Ride, rng: Rng): void {
  const [x, y] = r.pre[2]
  say(r, { k: 'home', x, y })
  for (const u of r.units) Object.assign(u, { jobs: [], works: false })
  if (r.full) leaveAll(r)
  const roads = r.full ? ROADS[r.towns[r.leg]] : []
  if (r.leg === r.towns.length - 1 && !roads.length) return void (r.phase = 'won')
  r.phase = 'station'
  const bag = TOOLS.filter((t) => t !== 'helper' || r.units.length < CREW)
  while (bag.length > 3) bag.splice(Math.floor(rng() * bag.length), 1)
  r.offer = bag
  if (r.full) r.roads = [...roads]
}

/** One more doll beside the wagon. Returns its number. A person may take the place of a helper when the carpet is full. */
export function comeOut(r: Ride, bot: boolean, taken: readonly (number | undefined)[] = []): number {
  if (r.units.length >= CREW) {
    const helper = r.units.findIndex((u, i) => u.bot && !taken.includes(i))
    if (helper >= 0 && !bot) lead(r, helper, false)
    return helper
  }
  const [x, y] = wagon(r)
  const at = SIDES.map(([a, b]): Cell => [x + a, y + b]).find(([x, y]) => free(r, x, y) && !inTrain(r, x, y)) ?? endOf(r)
  r.units.push(unit(at[0], at[1], bot))
  return r.units.length - 1
}

/** The player is gone, and the computer leads the doll; or the player is back. Rails do not go with them. */
export function lead(r: Ride, seat: number, computer: boolean): void {
  const u = r.units[seat]
  if (!u || !!u.bot === computer) return
  u.jobs = []
  stop(r, u)
  if (!computer) return void delete u.bot
  u.bot = true
  if (u.hand !== 'rail') return
  unload(r, u)
}

/** From a station on, with one thing more, and on the whole road to a town of one's choice. */
export function goOn(r: Ride, tool: Tool, rng: Rng, road?: TownId): void {
  if (r.phase !== 'station' || !r.offer.includes(tool)) return
  if (r.roads) {
    r.towns.push(road && r.roads.includes(road) ? road : r.roads[0])
    r.roads = []
  }
  if (tool === 'helper') comeOut(r, true)
  else r.tools[tool] = (r.tools[tool] ?? 0) + 1
  r.phase = 'ride'
  r.leg++
  r.offer = []
  for (const u of r.units) u.until = r.t
  setOut(r, rng)
  r.waits = r.t + START_S
}
