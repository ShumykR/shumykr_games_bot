/**
 * The road of one ride, made of its seed: the village first and the fair last, and between them four stretches in an order
 * of their own. The server and every phone make the same road, so only the seed is sent.
 */
export type Ground = 'asphalt' | 'dirt' | 'cobbles' | 'meadow' | 'gravel' | 'planks'
interface Cover {
  half: number // metres from the middle to the edge
  drag: number // slows by this share of the speed a second
  grip: number // how well the wheel turns, 1 is asphalt
  shake: number // how hard it shakes the bear and the load
}
const COVERS: Record<Ground, Cover> = {
  asphalt: { half: 2.6, drag: 0, grip: 1, shake: 0 },
  dirt: { half: 2.6, drag: 0.02, grip: 0.95, shake: 1 },
  cobbles: { half: 2.8, drag: 0.03, grip: 1, shake: 5 },
  meadow: { half: 4.6, drag: 0.07, grip: 0.9, shake: 1.5 }, // no road at all, only a trodden path
  gravel: { half: 2.6, drag: 0.05, grip: 0.72, shake: 2.5 },
  planks: { half: 1.7, drag: 0.02, grip: 1, shake: 2 }, // beyond the edge is the river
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
/** From the bicycle to the middle of a thing, when it is hit. */
export const REACH = { bale: 0.85, puddle: 1.15, hole: 0.6, stones: 0.9, goose: 0.6, cow: 1, hedgehog: 0.45, dog: 0.6 } satisfies Record<ThingKind, number>
/** How far ahead an animal hears the bell. */
export const HEARS = { goose: 16, cow: 30, hedgehog: 14, dog: 22 } satisfies Record<Animal, number>
export const isAnimal = (kind: ThingKind): kind is Animal => kind in HEARS

export type Place = 'village' | 'sunflowers' | 'swamp' | 'bridge' | 'hill' | 'fair'
export interface Section {
  place: Place
  from: number
  to: number
}
const PLAN: Record<Place, { long: number; ground: Ground; things: ThingKind[] }> = {
  village: { long: 95, ground: 'asphalt', things: ['goose', 'bale', 'dog'] },
  sunflowers: { long: 150, ground: 'dirt', things: ['bale', 'bale', 'bale', 'hole', 'hole', 'hedgehog', 'stones', 'dog'] },
  swamp: { long: 140, ground: 'meadow', things: ['goose', 'goose', 'goose', 'goose', 'puddle', 'puddle', 'puddle', 'cow'] },
  bridge: { long: 120, ground: 'cobbles', things: ['hole', 'puddle', 'goose', 'bale'] },
  hill: { long: 150, ground: 'gravel', things: ['stones', 'stones', 'bale', 'bale', 'hole', 'hedgehog', 'cow'] },
  fair: { long: 95, ground: 'cobbles', things: ['goose', 'goose', 'dog'] },
}
const MIDDLE: readonly Place[] = ['sunflowers', 'swamp', 'bridge', 'hill']
export const LENGTH = Object.values(PLAN).reduce((sum, { long }) => sum + long, 0)
export const BRIDGE = 15 // metres of planks each way from the middle of the river
const HILL = 4.5 // metres high

export interface Road {
  seed: number
  sections: readonly Section[]
  surfaces: readonly Surface[]
  things: readonly Thing[]
  river: number // where the middle of the bridge is
  top: number // where the hill is highest
  /** Metres to the right of a straight line, and the height, at `d` metres along. */
  middle(d: number): number
  height(d: number): number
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
  return { seed, sections, surfaces, things, river, top, middle, height, surfaceAt: (d) => last(surfaces, d), sectionAt: (d) => last(sections, d) }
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
