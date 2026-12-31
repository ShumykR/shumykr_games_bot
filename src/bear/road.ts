/**
 * The road of one ride, made of its seed: the village first and the fair last, and between them four stretches in an order
 * of their own. The server and every phone make the same road, so only the seed is sent.
 */
export type Ground = 'asphalt' | 'dirt' | 'cobbles' | 'mud' | 'gravel' | 'planks'
interface Cover {
  half: number // metres from the middle to the edge
  drag: number // slows by this share of the speed a second
  grip: number // how well the wheel turns, 1 is asphalt
  shake: number // the grain too fine for the relief: how hard it shakes the bear and the load
}
const COVERS: Record<Ground, Cover> = {
  asphalt: { half: 2.6, drag: 0, grip: 1, shake: 0 },
  dirt: { half: 2.6, drag: 0, grip: 0.95, shake: 0.5 },
  cobbles: { half: 2.8, drag: 0.01, grip: 1, shake: 2.5 },
  mud: { half: 4.6, drag: 0.1, grip: 0.75, shake: 0.5 }, // no road at all, only a trail firmer than the bog beside it: see `sinkAt`
  gravel: { half: 2.6, drag: 0.01, grip: 0.72, shake: 1.5 },
  planks: { half: 1.7, drag: 0.02, grip: 1, shake: 1 }, // beyond the edge is the river
}
export interface Surface extends Cover {
  kind: Ground
  from: number
}

export type Animal = 'goose' | 'cow' | 'hedgehog' | 'dog'
export type ThingKind = 'bale' | 'puddle' | 'hole' | 'stones' | Animal
export interface Thing {
  kind: ThingKind
  d: number
  off: number // metres right of the middle; of a walking animal, where it turns up
}
/** What is a shape of the ground itself, or lies on it: the wheels meet it through `relief`. `stones` is only where a heap of them is. */
export const isGround = (kind: ThingKind): kind is 'puddle' | 'hole' | 'stones' => kind === 'puddle' || kind === 'hole' || kind === 'stones'
/** From the bicycle to the middle of a thing, when it is hit. */
export const REACH = { bale: 0.85, goose: 0.6, cow: 1, hedgehog: 0.45, dog: 0.6 } satisfies Record<Exclude<ThingKind, 'puddle' | 'hole' | 'stones'>, number>
/** How far ahead an animal hears the bell. */
export const HEARS = { goose: 16, cow: 30, hedgehog: 14, dog: 22 } satisfies Record<Animal, number>
export const isAnimal = (kind: ThingKind): kind is Animal => kind in HEARS

/** A hollow in the road, or the bump that slows down cars. */
export interface Pit {
  kind: 'hole' | 'puddle' | 'hump'
  d: number
  off: number
  wide: number // half of it, across
  long: number // half of it, along
  deep: number
}
/** Loose ones fly from under the wheel, the others sit in the ground. */
export interface Stone {
  d: number
  off: number
  r: number
  loose: boolean
}

export type Place = 'village' | 'sunflowers' | 'swamp' | 'bridge' | 'hill' | 'fair'
export interface Section {
  place: Place
  from: number
  to: number
}
const PLAN: Record<Place, { long: number; ground: Ground; things: ThingKind[] }> = {
  village: { long: 120, ground: 'asphalt', things: ['goose', 'bale', 'dog', 'goose'] },
  sunflowers: { long: 205, ground: 'dirt', things: ['bale', 'bale', 'bale', 'bale', 'hole', 'hole', 'hole', 'hedgehog', 'stones', 'dog'] },
  swamp: { long: 185, ground: 'mud', things: ['goose', 'goose', 'goose', 'goose', 'puddle', 'puddle', 'puddle', 'puddle', 'cow', 'hedgehog'] },
  bridge: { long: 165, ground: 'cobbles', things: ['hole', 'hole', 'puddle', 'goose', 'bale', 'dog'] },
  hill: { long: 205, ground: 'gravel', things: ['stones', 'stones', 'stones', 'bale', 'bale', 'hole', 'hole', 'hedgehog', 'cow'] },
  fair: { long: 120, ground: 'cobbles', things: ['goose', 'goose', 'dog', 'puddle'] },
}
const MIDDLE: readonly Place[] = ['sunflowers', 'swamp', 'bridge', 'hill']
export const LENGTH = Object.values(PLAN).reduce((sum, { long }) => sum + long, 0)
export const BRIDGE = 15 // metres of planks each way from the middle of the river
const HILL = 7.6 // metres high

export interface Road {
  seed: number
  sections: readonly Section[]
  surfaces: readonly Surface[]
  things: readonly Thing[]
  pits: readonly Pit[]
  stones: readonly Stone[]
  river: number // where the middle of the bridge is
  top: number // where the hill is highest
  /** Metres to the right of a straight line, and the height, at `d` metres along. */
  middle(d: number): number
  height(d: number): number
  /** The shape of the surface over `height`: ruts, bumps and pits, `off` metres from the middle. With the stones, or as it is drawn, without. */
  relief(off: number, d: number, stones?: boolean): number
  /** How deep a wheel sinks here: 0 on firm ground, 0.3 on the trail through the swamp, 1 in the bog beside it. */
  sinkAt(off: number, d: number): number
  /** Where that trail winds, metres from the middle; 0 outside the swamp. */
  trailAt(d: number): number
  /** Whether a wheel here is in water. */
  wetAt(off: number, d: number): boolean
  surfaceAt(d: number): Surface
  sectionAt(d: number): Section
}

/** Whole numbers only, so that every device draws the same lots. */
function lots(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}
function shuffled<T>(list: readonly T[], lot: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(lot() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
/** 0 to 1 without corners. */
export const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v))
  return t * t * (3 - 2 * t)
}

/** A round hill of the height 1 between -1 and 1. */
const bell = (v: number) => (Math.abs(v) < 1 ? (1 - v * v) ** 2 : 0)
/** 0 outside a pit, 1 at its bottom. */
const inside = ({ kind, d, off, wide, long }: Pit, o: number, at: number) => (kind === 'hump' ? bell((at - d) / long) : smooth((1 - Math.hypot((o - off) / wide, (at - d) / long)) * 1.7))
export const RUT = 1.25 // metres from the middle to each rut of a dirt road
/** Beyond this the land is only looked at. */
export const VERGE = 5

/** What the wheels feel on each ground. `q` makes every road different. */
const SHAPES: Record<Ground, (o: number, d: number, q: number) => number> = {
  asphalt: (o, d, q) => 0.012 * Math.sin(d * 0.8 + q) * Math.sin(o * 1.6 + q),
  dirt(o, d, q) {
    // Two ruts that wander and are deeper here and there, and waves across, as after many carts.
    const wander = rutAt(d, q)
    const ruts = bell((o - RUT - wander) / 0.4) + bell((o + RUT - wander) / 0.4)
    return -ruts * (0.075 + 0.035 * Math.sin(d / 9 + q)) + 0.028 * Math.sin(d * 8) * smooth(Math.sin(d / 15 + q) * 3 - 1)
  },
  cobbles: (o, d, q) => 0.016 * Math.sin(o * 8 + q) * Math.sin(d * 6 + q) + 0.035 * Math.sin(d * 1.2 + q) * Math.sin(o * 1.3 + q),
  mud(o, d, q) {
    // The bog lies lower than the trail and is all lumps.
    const bog = beside(o, d, q)
    return -0.05 * bog + (0.012 + 0.04 * bog) * Math.sin(d * 1.7 + q) * Math.sin(o * 2.1 + q)
  },
  gravel(o, d, q) {
    // Rain has cut furrows slantwise across the road.
    const n = Math.floor(d / 14)
    const slant = (((d / 14 - n) * 7.4 - 3.7) * (n % 2 ? 1 : -1))
    return -0.1 * bell((o - slant) / 0.4) * smooth(Math.sin(n * 2.3 + q) + 0.9) + 0.012 * Math.sin(d * 4.3 + q) * Math.sin(o * 3.7)
  },
  planks: (_, d) => 0.02 * Math.sin(Math.floor(d * 2) * 2.7),
}
const rutAt = (d: number, q: number) => 0.15 * Math.sin(d / 7 + q)
const trail = (d: number, q: number) => 1.5 * Math.sin(d / 13 + q)
/** 0 on the trail through the swamp, 1 in the bog. */
const beside = (o: number, d: number, q: number) => smooth((Math.abs(o - trail(d, q)) - 0.8) / 0.6)

function make(seed: number): Road {
  const lot = lots(seed)
  const sections: Section[] = []
  let end = 0
  for (const place of ['village', ...shuffled(MIDDLE, lot), 'fair'] as Place[]) sections.push({ place, from: end, to: (end += PLAN[place].long) })
  const find = (place: Place) => sections.find((s) => s.place === place)!
  const middleOf = ({ from, to }: Section) => (from + to) / 2
  const river = middleOf(find('bridge'))
  const top = middleOf(find('hill'))
  const reach = PLAN.hill.long / 2 - 8

  const [turnA, turnB, hillA, hillB] = [lot() * 6.28, lot() * 6.28, lot() * 6.28, lot() * 6.28]
  /** Straight at the start, over the bridge and at the fair. */
  const winding = (d: number) => smooth((d - 15) / 48) * smooth((Math.abs(d - river) - BRIDGE - 6) / 48) * smooth((LENGTH - 38 - d) / 48)
  const middle = (d: number) => winding(d) * (7.5 * Math.sin(d / 36 + turnA) + 2.8 * Math.sin(d / 10.5 + turnB))
  const level = (d: number) => smooth((Math.abs(d - river) - BRIDGE) / 30) * smooth((LENGTH - 10 - d) / 40)
  const height = (d: number) => level(d) * (1.1 * Math.sin(d / 29 + hillA) + 0.45 * Math.sin(d / 12 + hillB)) + (Math.abs(d - top) < reach ? HILL * Math.cos((Math.PI * (d - top)) / (2 * reach)) ** 2 : 0)

  const surfaces: Surface[] = []
  const lay = (kind: Ground, from: number) => surfaces.push({ kind, from, ...COVERS[kind] })
  for (const { place, from } of sections) {
    lay(PLAN[place].ground, from || -Infinity)
    if (place !== 'bridge') continue
    lay('planks', river - BRIDGE)
    lay('cobbles', river + BRIDGE)
  }

  const things: Thing[] = []
  for (const { place, from, to } of sections) {
    const kinds = shuffled(PLAN[place].things, lot)
    // Time to find the beat in the village, and nothing right at the finish or near the bridge.
    const free = place === 'village' ? [[from + 40, to]] : place === 'bridge' ? [[from, river - BRIDGE - 12], [river + BRIDGE + 10, to]] : place === 'fair' ? [[from, to - 22]] : [[from, to]]
    const all = free.reduce((sum, [a, b]) => sum + b - a, 0)
    kinds.forEach((kind, i) => {
      let at = ((i + 0.3 + lot() * 0.4) / kinds.length) * all
      let d = 0
      for (const [a, b] of free) {
        d = a + at
        if (d <= b) break
        at -= b - a
      }
      const side = lot() < 0.5 ? -1 : 1
      const part = lot()
      const off = { bale: 1.3 + part * 0.4, cow: 0.7 + part * 0.3, hole: 0.3 + part * 0.7, stones: 0.4 + part * 0.5, puddle: part * (place === 'swamp' ? 1.8 : 0.9), dog: 2.3, goose: 0, hedgehog: 0 }[kind]
      things.push({ kind, d: Math.round(d * 10) / 10, off: Math.round(off * side * 10) / 10 })
    })
  }

  const last = <T extends { from: number }>(list: readonly T[], d: number) => {
    let found = list[0]
    for (const s of list) if (d >= s.from) found = s
    return found
  }
  const surfaceAt = (d: number) => last(surfaces, d)

  // From here on lots of their own: the things above stay where they were in the versions before the relief.
  const more = lots(seed ^ 0x5bd1e995)
  const q = more() * 6.28
  const pits: Pit[] = []
  for (const { kind, d, off } of things) {
    if (kind === 'hole') pits.push({ kind, d, off, wide: 0.55 + more() * 0.15, long: 0.6 + more() * 0.2, deep: 0.2 + more() * 0.05 })
    if (kind === 'puddle') pits.push({ kind, d, off, wide: 0.9 + more() * 0.35, long: 0.8 + more() * 0.4, deep: 0.1 + more() * 0.04 })
  }
  /** Far enough from all else to be passed by itself: whoever goes round a pit must not run into a bale. */
  const free = (d: number, room: number) =>
    d > 40 && d < LENGTH - 20 && Math.abs(d - river) > BRIDGE + 5 && things.every((t) => Math.abs(t.d - d) > (t.kind === 'bale' || t.kind === 'cow' ? 6 : room)) && pits.every((p) => Math.abs(p.d - d) > room)
  const dig = ({ from, to }: Section, count: number, pit: (d: number) => Pit) => {
    for (let i = 0; i < count; i++)
      for (let tries = 0; tries < 30; tries++) {
        const d = from + 4 + more() * (to - from - 8)
        if (!free(d, 3.6)) continue
        pits.push(pit(d))
        break
      }
  }
  const either = () => (more() < 0.5 ? -1 : 1)
  dig(find('village'), 1, (d) => ({ kind: 'hump', d, off: 0, wide: VERGE, long: 0.4, deep: -0.09 }))
  dig(find('village'), 4, (d) => ({ kind: 'hole', d, off: either() * (0.2 + more() * 1.3), wide: 0.4 + more() * 0.2, long: 0.4 + more() * 0.25, deep: 0.08 + more() * 0.04 }))
  dig(find('sunflowers'), 6, (d) => ({ kind: 'puddle', d, off: either() * RUT + rutAt(d, q), wide: 0.45, long: 1 + more() * 0.6, deep: 0.08 })) // the water stands in a rut
  dig(find('swamp'), 5, (d) => ({ kind: 'puddle', d, off: trail(d, q) + either() * (1.6 + more()), wide: 0.7 + more() * 0.7, long: 0.7 + more() * 0.6, deep: 0.1 }))
  dig(find('bridge'), 6, (d) => ({ kind: 'hole', d, off: either() * more() * 1.6, wide: 0.5 + more() * 0.5, long: 0.5 + more() * 0.5, deep: 0.07 + more() * 0.05 })) // sunken stones
  dig(find('hill'), 6, (d) => ({ kind: 'hole', d, off: either() * (0.3 + more() * 1.3), wide: 0.4 + more() * 0.2, long: 0.5 + more() * 0.3, deep: 0.15 + more() * 0.05 }))
  dig(find('fair'), 2, (d) => ({ kind: 'puddle', d, off: either() * more() * 1.5, wide: 0.6 + more() * 0.3, long: 0.6 + more() * 0.3, deep: 0.07 }))

  const stones: Stone[] = []
  const drop = (d: number, off: number, r: number) => {
    if (d < 25 || Math.abs(d - river) < BRIDGE + 1 || pits.some((p) => inside({ ...p, wide: p.wide + 0.2, long: p.long + 0.2 }, off, d) > 0)) return
    stones.push({ d, off, r, loose: r < 0.1 })
  }
  const STEP: Partial<Record<Ground, number>> = { dirt: 2.6, mud: 9, gravel: 0.45 }
  for (let d = 25; d < LENGTH - 10; ) {
    const { kind, half } = surfaceAt(d)
    if (STEP[kind]) drop(d, (more() * 2 - 1) * half, 0.045 + more() ** 3 * 0.1)
    d += (STEP[kind] ?? 5) * (0.5 + more())
  }
  for (const t of things) if (t.kind === 'stones') for (let i = 0; i < 11; i++) drop(t.d + (more() - 0.5) * 2.6, t.off + (more() - 0.5) * 1.7, i < 3 ? 0.13 + more() * 0.05 : 0.05 + more() * 0.05)

  // The wheels ask only for what is near.
  const CELL = 4
  const near = <T extends { d: number }>(list: readonly T[], reach: (t: T) => number) => {
    const cells: T[][] = []
    for (const t of list) for (let i = Math.floor((t.d - reach(t)) / CELL); i <= Math.floor((t.d + reach(t)) / CELL); i++) (cells[i] ??= []).push(t)
    return (d: number): readonly T[] => cells[Math.floor(d / CELL)] ?? []
  }
  const pitsAt = near(pits, (p) => p.long)
  const stonesAt = near(stones, (s) => s.r + 0.1)
  const joins = surfaces.slice(1).map((s) => s.from)
  const relief = (o: number, d: number, withStones = true) => {
    let y = SHAPES[surfaceAt(d).kind](o, d, q) * smooth((d - 6) / 12) * smooth((VERGE - 0.2 - Math.abs(o)) / 1.2)
    for (const j of joins) if (Math.abs(d - j) < 1) y *= Math.abs(d - j)
    for (const p of pitsAt(d)) {
      const part = inside(p, o, d)
      y = y * (1 - part) - p.deep * part
    }
    // A wheel is round: it begins to climb a stone before it touches its middle.
    if (withStones) for (const s of stonesAt(d)) y += s.r * (s.loose ? 0.35 : 0.8) * bell(Math.hypot(o - s.off, d - s.d) / (s.r + 0.1))
    return y
  }
  const muddy = (d: number) => surfaceAt(d).kind === 'mud'
  const sinkAt = (o: number, d: number) => (muddy(d) ? 0.3 + 0.7 * beside(o, d, q) : 0)
  const trailAt = (d: number) => (muddy(d) ? trail(d, q) : 0)
  const wetAt = (o: number, d: number) => pitsAt(d).some((p) => p.kind === 'puddle' && inside(p, o, d) > 0.35)
  return { seed, sections, surfaces, things, pits, stones, river, top, middle, height, relief, sinkAt, trailAt, wetAt, surfaceAt, sectionAt: (d) => last(sections, d) }
}

const made = new Map<number, Road>()
/** Made once: a ride asks for its road sixty times a second. */
export function roadOf(seed: number): Road {
  let road = made.get(seed)
  if (!road) {
    if (made.size >= 40) made.delete(made.keys().next().value!)
    made.set(seed, (road = make(seed)))
  }
  return road
}
