/** The computer captain. It knows only what a player in its place would: a `SubView`. */
import type { Rng } from '../engine/types'
import { chooseValve, COST, damageAt, mayMove, SILENT_STEPS, usable, way } from './rules'
import { col, row, SEA, spread, step, steps } from './sea'
import { agrees } from './trace'
import { HEADINGS, SYSTEMS, type Axis, type Boat, type Cell, type Heard, type Heading, type Order, type SubView } from './types'

export type Level = 'cadet' | 'wolf'

/** Fires when a torpedo is expected to do this much damage. */
const SURE: Record<Level, number> = { cadet: 1.05, wolf: 0.62 }
const MAX_BELIEFS = 3000

/** One place where a boat may be, with the cells it cannot cross. */
export interface Belief {
  cell: Cell
  trail: bigint
}

const bit = (cell: Cell) => 1n << BigInt(cell)

function run({ cell, trail }: Belief, heading: Heading, count: number): Belief | null {
  for (let i = 0; i < count; i++) {
    const next = step(cell, heading)
    if (next === null || trail & bit(next)) return null
    cell = next
    trail |= bit(next)
  }
  return { cell, trail }
}

function unique(beliefs: Belief[]): Belief[] {
  const seen = new Map(beliefs.map((b) => [`${b.cell}:${b.trail}`, b]))
  const all = [...seen.values()]
  // Too many tracks to follow: keep every place, but forget how the boat came there.
  return all.length <= MAX_BELIEFS ? all : [...new Map(all.map((b) => [b.cell, { cell: b.cell, trail: bit(b.cell) }])).values()]
}

const anywhere = (): Belief[] => SEA.map((cell) => ({ cell, trail: bit(cell) }))

/** Every place that explains what was heard. */
export function beliefs(heard: Heard[]): Belief[] {
  return heard.reduce((all, h) => {
    const go = (headings: Heading[], count: number) => all.flatMap((b) => headings.flatMap((heading) => run(b, heading, count) ?? []))
    if (h.t === 'course') return go([h.heading], 1)
    if (h.t === 'silent') return unique(go(HEADINGS, SILENT_STEPS))
    const left = all.filter((b) => agrees(h, b.cell))
    return h.t === 'surface' ? unique(left.map((b) => ({ cell: b.cell, trail: bit(b.cell) }))) : left
  }, anywhere())
}

const places = (list: Belief[]) => new Set(list.map((b) => b.cell)).size

/** How much water is left to sail after going there. */
function room(boat: Boat, heading: Heading): number {
  const first = way(boat, heading)![0]
  const seen = new Set([...boat.trail, first])
  const queue = [first]
  for (const cell of queue) {
    if (queue.length > 40) break
    for (const h of HEADINGS) {
      const next = step(cell, h)
      if (next !== null && !seen.has(next)) queue.push(next), seen.add(next)
    }
  }
  return queue.length
}

function aim(me: Boat, foe: Belief[], sure: number): Cell | null {
  let best = sure
  let target: Cell | null = null
  for (const cell of SEA) {
    if (steps(me.cell, cell) > 4 || spread(me.cell, cell) < 2) continue
    const expected = foe.reduce((sum, b) => sum + damageAt(b.cell, cell), 0) / foe.length
    if (expected >= best) [best, target] = [expected, cell]
  }
  return target
}

/** The axis that splits the places into more parts. */
function axis(foe: Belief[]): Axis {
  const count = (of: (cell: Cell) => number) => new Set(foe.map((b) => of(b.cell))).size
  return count(row) >= count(col) ? 'row' : 'col'
}

export function decide(view: SubView, level: Level, rng: Rng): Order {
  const { me } = view
  const known = beliefs(view.foe.heard)
  const foe = known.length ? known : anywhere()
  const mine = places(beliefs(me.heard))
  const foePlaces = places(foe)
  const order: Order = { move: null, act: null, charge: null, valve: chooseValve(me) }

  const target = usable(me, 'torpedo') ? aim(me, foe, SURE[level]) : null
  if (target !== null) order.act = { t: 'torpedo', cell: target }
  else if (level === 'wolf' && usable(me, 'sonar') && foePlaces > 9) order.act = { t: 'sonar', axis: axis(foe) }

  if (foePlaces > 14 && me.charge.sonar < COST.sonar && level === 'wolf') order.charge = 'sonar'
  else order.charge = (['torpedo', 'silent', 'sonar'] as const).find((s) => me.charge[s] < COST[s]) ?? null

  const quiet = HEADINGS.filter((heading) => mayMove(me, { t: 'silent', heading }))
  if (mine <= 5 && quiet.length) return { ...order, move: { t: 'silent', heading: quiet[Math.floor(rng() * quiet.length)] } }

  const open = HEADINGS.filter((h) => way(me, h))
  const spoilt = SYSTEMS.reduce((sum, s) => sum + me.broken[s].filter(Boolean).length, 0)
  if (!open.length || (spoilt >= 7 && mine > 12 && foePlaces > 6)) return { ...order, move: { t: 'surface' } }

  const middle = [col, row].map((of) => foe.reduce((sum, b) => sum + of(b.cell), 0) / foe.length)
  const worth = open.map((heading) => {
    const next = way(me, heading)![0]
    const far = Math.abs(col(next) - middle[0]) + Math.abs(row(next) - middle[1])
    return Math.min(25, room(me, heading)) * 0.5 + (me.charge.torpedo >= 2 ? -0.7 : 0.28) * far + rng() * 2.5
  })
  return { ...order, move: { t: 'course', heading: open[worth.indexOf(Math.max(...worth))] } }
}
