/**
 * The ride: a handful of numbers moved in steps of one length, so that the server and a phone count alike.
 * Pure, and without chance: even the shaking follows the clock of the ride.
 */
import { autopilot } from './autopilot'
import { PARTS, type Part } from './parts'
import { HEARS, isAnimal, isGround, LENGTH, REACH, roadOf } from './road'

export const DT = 1 / 60
/** A foot: how far the finger leads its pedal, in radians. A hand or the body: -1 (left) to 1. Null: let go. */
export type Pull = number | null
export type Pulls = Record<Part, Pull | 'auto'>

export const CARGO = 3
export const FALL_S = 2.2 // on the ground
export const EASE_S = 9 // to gather speed after a start or a fall
/** Below this speed a bear left alone tips over; above it the speed itself holds it. */
export const STEADY_V = 3.4
export const TURN_OUT = 3 // a turn throws the bear out by its speed
export const LEAN = 6 // and the body leans in against it
const JERK = 3
/** From the bicycle to where its wheels touch the road. */
export const FRONT = 0.67
export const REAR = 0.65
const TIPPED = 0.9
const DRIVE = 5.2 // what full pedals give, in metres a second each second
/** How the pedals turn: with the wheel, and by themselves as far as the feet are stronger than what holds them. */
export const GEAR = 0.85 // radians a metre
const YIELD = 9 // radians a second
/** What the road does to the bicycle where it slopes to a side, as in a rut or at the edge of a pit: the wheel rolls down, and turns the bars there. */
const ROLL = 2 // metres a second across, on the steepest slope
const KICK = 7 // of the full turn of the bars a second
/** And the pedals jerk back when the rear wheel climbs, and forward when it drops. */
const JOLT = 5 // radians a second

export type FallKind = 'bale' | 'cow' | 'tipped' | 'bushes' | 'river'
export interface Ride {
  seed?: number // of the road; rides stored before the roads differed have none
  t: number
  x: number; d: number; dir: number; v: number // across, along, heading, speed
  w: number; dw: number // how far the bear has tipped, and how fast
  bars: number; slowBars: number; body: number
  crank: number; push: number
  sway: number; dsway: number // the load on the rack
  cargo: number; falls: number
  since: number // seconds since the start or the last fall
  down: number; fell: FallKind | null; side: number // on the ground for so long yet, why, and which way
  wet: number // the wheels slip for so long yet
  hit: number[] // things already run into
  heard: Record<number, [at: number, x: number, side: number]> // animals that have heard the bell: when, where they were, on which side
  pace: number; limp: number; quarrel: number // feet in step, a foot missing, hands apart: 0 to 1 (the last to 2)
  last?: boolean // fell with nothing left to lose: this fall ends the ride
  done: boolean // at the fair, or after the last fall
}

export const newRide = (seed = 0): Ride => ({
  seed, t: 0, x: 0, d: 2, dir: 0, v: 0, w: 0, dw: 0, bars: 0, slowBars: 0, body: 0, crank: 0.5, push: 0, sway: 0, dsway: 0, cargo: CARGO, falls: 0,
  since: 0, down: 0, fell: null, side: 1, wet: 0, hit: [], heard: {}, pace: 0, limp: 0, quarrel: 0, done: false,
})

/** The road of this ride. */
export const roadFor = (s: Ride) => roadOf(s.seed ?? 0)

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Where a thing is now. Every animal takes the bell in its own way. */
export function thingX(s: Ride, i: number): number {
  const { things, middle } = roadFor(s)
  const { kind, d, off } = things[i]
  const mid = middle(d)
  const heard = s.heard[i]
  const [at, from, side] = heard ?? [0, 0, 0]
  const since = heard ? s.t - at : 0
  switch (kind) {
    case 'goose': {
      // Walks to and fro; runs off the road at once.
      if (!heard) return mid + 2.1 * Math.sin(s.t * 0.9 + i)
      const home = mid + side * 3.6
      return home + (from - home) * Math.exp(-3.7 * since)
    }
    case 'cow': // Stands and chews; thinks it over, then leaves without hurry.
      return mid + off + (heard ? side * clamp((since - 0.8) * 1.3, 0, 4) : 0)
    case 'hedgehog': // Crosses slowly; curls up where it is and stays.
      return heard ? from : mid + 1.8 * Math.sin(s.t * 0.35 + i)
    case 'dog': // Lies beside the road; runs out to play, and goes back when it is bored.
      return mid + off * (heard ? 1 - 0.95 * clamp(since / 0.8, 0, 1) * clamp((5.5 - since) / 0.8, 0, 1) : 1)
    default:
      return mid + off
  }
}

/** The bell is heard by the animals close ahead, each of them once. */
export function ringBell(s: Ride): Ride {
  const heard = { ...s.heard }
  const { things, middle } = roadFor(s)
  things.forEach(({ kind, d }, i) => {
    if (!isAnimal(kind) || heard[i] || d < s.d || d > s.d + HEARS[kind]) return
    const x = thingX(s, i)
    heard[i] = [s.t, x, x < middle(d) ? -1 : 1]
  })
  return { ...s, heard }
}

/** How a slow bicycle tips and a fast one rights itself. */
export function tipping(v: number, since: number): number {
  const pull = clamp(1.3 * (STEADY_V - v), -4.5, 4.5)
  return pull > 0 ? pull * clamp((since - 1) / (EASE_S - 1), 0, 1) : pull
}

function fall(s: Ride, why: FallKind): void {
  s.fell = why
  s.down = FALL_S
  s.side = Math.sign(s.w) || 1
  s.falls++
  if (!s.cargo) s.last = true
  s.cargo = Math.max(0, s.cargo - 1)
}

/** Back on the bicycle, on the road, where it fell. */
function getUp(s: Ride): void {
  const { middle, pits } = roadFor(s)
  // Not in the pit that threw it down: from there a tired team would never ride out.
  for (const p of pits) if (p.kind !== 'hump' && Math.abs(p.off) < p.wide + 0.3 && s.d > p.d - p.long - 1.5 && s.d < p.d + p.long + 1) s.d = p.d + p.long + 1
  Object.assign(s, { x: middle(s.d), dir: Math.atan(middle(s.d + 0.5) - middle(s.d - 0.5)), v: 0, w: 0, dw: 0, bars: 0, slowBars: 0, body: 0, push: 0, sway: 0, dsway: 0, since: 0, down: 0, fell: null, wet: 0 })
}

/** The ground under a wheel: how high it is, and how steep along the way and to the right. */
function under(s: Ride, ahead: number): { y: number; along: number; aside: number } {
  const { middle, relief } = roadFor(s)
  const d = s.d + Math.cos(s.dir) * ahead
  const off = s.x + Math.sin(s.dir) * ahead - middle(d)
  const y = relief(off, d)
  const steep = (to: number) => clamp((to - y) / 0.06, -1, 1)
  return { y, along: steep(relief(off, d + 0.06)), aside: steep(relief(off + 0.06, d)) }
}
/** How hard the road knocks now: about 1 on cobbles, more than 1.5 in a pit. */
export const knock = (s: Ride): number => (s.down > 0 ? 0 : Math.max(...[FRONT, -REAR].map((at) => under(s, at)).map((w) => Math.hypot(w.along, w.aside))) * s.v)

/** Both feet drive all the way round, a little harder on the way down. */
const force = (lead: Pull, down: number) => (lead === null ? 0 : lead > 0 ? Math.min(0.8, lead * 1.1) * (0.85 + 0.3 * Math.max(0, down)) : Math.max(-0.7, lead * 0.8))

/** What the hands and the feet feel: how high the front and the rear wheel are, in metres, with the grain too fine for the relief. */
export function shaking(s: Ride): { front: number; rear: number } {
  if (s.down > 0) return { front: 0, rear: 0 }
  const grain = 0.005 * roadFor(s).surfaceAt(s.d).shake * Math.min(1, s.v / 4)
  return { front: under(s, FRONT).y + grain * Math.sin(s.t * 71), rear: under(s, -REAR).y + grain * Math.sin(s.t * 63 + 1) }
}

/** One step of DT. */
export function step(before: Ride, pulls: Pulls): Ride {
  const s: Ride = { ...before }
  if (s.done) return s
  const { things, middle, height, sinkAt, surfaceAt, wetAt } = roadFor(s)
  s.t += DT
  if (s.down > 0) {
    s.down -= DT
    s.v *= 0.94
    if (s.down <= 0 && s.last) return { ...s, down: FALL_S / 2, v: 0, done: true } // stays on the ground
    if (s.down <= 0) getUp(s)
    return s
  }
  s.since += DT
  const p = {} as Record<Part, Pull>
  for (const part of PARTS) {
    const pull = pulls[part]
    p[part] = pull === 'auto' ? autopilot(before, part) : pull
  }

  // Feet: the weaker one decides, and a lazy one is a dead weight.
  const down = Math.sin(s.crank)
  const left = force(p.leftFoot, down)
  const right = force(p.rightFoot, -down)
  const low = Math.min(left, right)
  const top = Math.max(left, right)
  s.pace = low > 0.08 ? 1 - Math.min(1, Math.abs(p.leftFoot! - p.rightFoot!) / 0.8) : 0
  s.limp = top > 0.1 ? 1 - Math.max(0, low) / top : 0
  const push = top <= 0 ? low : (0.42 * top + 0.58 * low) * (0.72 + 0.28 * s.pace)
  const tug = -1.1 * (left - right) - 0.5 * down * Math.max(0, push)
  s.push += (push - s.push) * 0.25

  // Hands: together they turn the bars fully, one alone half way and unsteadily, and pulling apart shakes them.
  const both = p.leftHand !== null && p.rightHand !== null
  const one = p.leftHand ?? p.rightHand
  s.quarrel = both ? Math.abs(p.leftHand! - p.rightHand!) : 0
  const bars = both ? (p.leftHand! + p.rightHand!) / 2 : one === null ? 0 : 0.5 * one + 0.16 * Math.sin(s.t * 6.3) * Math.min(1, s.v / 4)
  // Two hands hold the bars firmly; those that nobody holds go where the road turns them.
  const loose = both ? 1 : one === null ? 2.2 : 1.5
  s.bars += (bars - s.bars) * (0.16 - 0.05 * Math.min(1, s.quarrel)) + Math.max(0, s.quarrel - 0.35) * 0.045 * Math.sin(s.t * 21)
  s.slowBars += (s.bars - s.slowBars) * 0.04
  s.body += ((p.body ?? 0) - s.body) * 0.12

  const ground = surfaceAt(s.d)
  const off = Math.abs(s.x - middle(s.d)) > ground.half
  const sunk = sinkAt(s.x - middle(s.d), s.d)
  const slope = height(s.d + 1) - height(s.d)
  // Each wheel goes down into what is there and has to climb out: that takes speed, and more of it the steeper the edge.
  const front = under(s, FRONT)
  const rear = under(s, -REAR)
  const climb = Math.max(0, front.along) ** 2 + Math.max(0, rear.along) ** 2
  const aside = front.aside * 0.6 + rear.aside * 0.4
  const fast = Math.min(1, s.v / 4)
  if (wetAt(s.x + Math.sin(s.dir) * FRONT - middle(s.d + FRONT), s.d + FRONT)) s.wet = 0.6
  // Soft mud gives way under the edge of the wheel instead.
  const side = front.aside * fast * (1 - 0.6 * sunk)
  s.bars = clamp(s.bars - KICK * loose * side * DT, -1.4, 1.4)
  // Uphill and in the mud the pedals are heavy: the same finger gives less, and they turn slowly under it.
  const heavy = Math.min(0.8, clamp((slope - 0.015) * 8, 0, 0.7) + 0.75 * sunk)
  const work = s.push > 0 ? s.push * (1 - 0.5 * heavy) : s.push
  // A foot that nobody turns drags hard, or one friend would do for two; feet out of step cost less.
  const missing = p.leftFoot === null || p.rightFoot === null
  s.v = Math.max(0, s.v + (work * DRIVE - 0.1 * s.v - 0.02 * s.v * s.v - (missing ? 1.1 : 0.45) * s.limp * s.v - slope * 9 - 0.45 * sunk * sunk * s.v - ((front.y - rear.y) / (FRONT + REAR)) * 2.5 - 3.5 * climb * s.v - (off ? 0.66 : ground.drag) * s.v - (s.wet > 0 ? 0.15 * s.v : 0)) * DT)
  s.crank += (s.v * GEAR + Math.max(0, s.push) * YIELD * (1 - heavy) - JOLT * rear.along * fast) * DT
  s.wet = Math.max(0, s.wet - DT)
  // A slope across the way pulls the front wheel down it: into a rut, or off a stone.
  s.dir = clamp(s.dir + ((s.bars * (s.wet > 0 ? 0.3 : ground.grip) * s.v * 0.2) / (1 + s.v * 0.05) - 0.35 * front.aside * fast) * DT, -1.2, 1.2)
  s.x += (Math.sin(s.dir) * s.v - ROLL * side) * DT
  s.d = Math.max(0, s.d + Math.cos(s.dir) * s.v * DT)

  // A bear that stands still never stands quite straight.
  const shiver = 0.35 * Math.sin(s.t * 1.9 + 0.6) * clamp(1 - s.v / STEADY_V, 0, 1)
  const bumps = (off ? 13 : ground.shake) * fast * Math.sin(s.t * 47) * Math.sin(s.t * 13) + (1.5 + 20 * Math.abs(aside)) * aside * fast
  // A wheel deep in the mud is also held by it.
  s.dw += (tipping(s.v, s.since) * (s.v < STEADY_V ? 1 - 0.85 * sunk : 1) * s.w - JERK * (s.bars - s.slowBars) * Math.min(1, s.v / 3) - TURN_OUT * s.bars * s.v + LEAN * s.body - 2 * s.dw + (s.wet > 0 ? 2.5 * s.w : 0) + tug + shiver + bumps) * DT
  s.w += s.dw * DT
  s.dsway += (-26 * s.sway - 2.2 * s.dsway - 1.7 * (0.35 * s.bars + 0.65 * s.slowBars) * s.v + 0.8 * s.body * s.v - 1.2 * s.dw + 2 * bumps + 18 * rear.along ** 2 * s.v * (Math.sign(s.sway) || 1)) * DT
  s.sway += s.dsway * DT
  if (Math.abs(s.sway) > 0.74 && s.cargo) {
    s.cargo--
    s.sway *= 0.3
    s.dsway = 0
  }

  things.forEach(({ kind, d }, i) => {
    if (isGround(kind) || Math.abs(d - s.d) > 3 || s.hit.includes(i)) return
    const x = thingX(s, i)
    if (Math.hypot(x - s.x, d - s.d - 0.4) >= REACH[kind]) return
    s.hit = [...s.hit, i]
    const away = s.x < x ? -1 : 1
    if (kind === 'bale' || kind === 'cow') return fall(s, kind)
    s.dw += away * (kind === 'hedgehog' ? 1.1 : 1.8)
    s.v *= kind === 'hedgehog' ? 0.85 : 0.75
  })
  if (s.down <= 0) {
    if (Math.abs(s.w) > TIPPED) fall(s, 'tipped')
    else if (off && ground.kind === 'planks') fall(s, 'river')
    else if (Math.abs(s.x - middle(s.d)) > 9) fall(s, 'bushes')
  }
  if (s.d > LENGTH) s.done = true
  return s
}
