/** The road: a middle that winds, hills, what it is covered with, and what lies or walks on it. */
export const LENGTH = 560

const ramp = (d: number) => Math.min(1, Math.max(0, (d - 15) / 40)) * Math.min(1, Math.max(0, (LENGTH + 5 - d) / 40))
/** Metres to the right of a straight line, and the height, at `d` metres along. */
export const middle = (d: number) => ramp(d) * (8 * Math.sin(d / 36) + 3 * Math.sin(d / 10.5 + 1))
export const height = (d: number) => 1.3 * Math.sin(d / 29) + 0.55 * Math.sin(d / 12)

export type Ground = 'asphalt' | 'dirt' | 'cobbles' | 'meadow' | 'gravel'
export interface Surface {
  kind: Ground
  from: number
  half: number // metres from the middle to the edge
  drag: number // slows by this share of the speed a second
  grip: number // how well the wheel turns, 1 is asphalt
  shake: number // how hard it shakes the bear and the load
}
/** In the order they are ridden over. The first and the last are easy. */
export const SURFACES: readonly Surface[] = [
  { kind: 'asphalt', from: -Infinity, half: 2.6, drag: 0, grip: 1, shake: 0 },
  { kind: 'dirt', from: 90, half: 2.6, drag: 0.02, grip: 0.95, shake: 1 },
  { kind: 'cobbles', from: 200, half: 2.8, drag: 0.03, grip: 1, shake: 5 },
  { kind: 'meadow', from: 290, half: 4.6, drag: 0.07, grip: 0.9, shake: 1.5 }, // no road at all, only a trodden path
  { kind: 'gravel', from: 390, half: 2.6, drag: 0.05, grip: 0.72, shake: 2.5 },
  { kind: 'asphalt', from: 480, half: 2.6, drag: 0, grip: 1, shake: 0 },
]
export function surfaceAt(d: number): Surface {
  let found = SURFACES[0]
  for (const s of SURFACES) if (d >= s.from) found = s
  return found
}

export type Animal = 'goose' | 'cow' | 'hedgehog' | 'dog'
export type ThingKind = 'bale' | 'puddle' | 'hole' | 'stones' | Animal
export interface Thing {
  kind: ThingKind
  d: number
  off: number // metres right of the middle; of a walking animal, where it turns up
}
export const THINGS: readonly Thing[] = (
  [
    // asphalt
    ['goose', 48, 0], ['bale', 72, 1.4],
    // dirt
    ['hole', 104, -0.7], ['hole', 110, 0.9], ['puddle', 126, 0.6], ['dog', 144, -2.3], ['hole', 160, 0.3], ['stones', 172, -0.8], ['bale', 184, 1.5],
    // cobbles
    ['goose', 212, 0], ['goose', 216, 0], ['puddle', 232, -0.8], ['bale', 250, -1.5], ['hole', 266, 0.9], ['dog', 280, 2.3],
    // meadow
    ['cow', 306, 0.7], ['hedgehog', 332, 0], ['bale', 348, -1.6], ['cow', 366, -0.8], ['puddle', 380, 0.4],
    // gravel
    ['stones', 398, 0.8], ['hedgehog', 412, 0], ['hole', 428, -0.8], ['stones', 440, -0.6], ['bale', 456, 1.4], ['goose', 470, 0],
    // asphalt
    ['dog', 494, -2.3], ['puddle', 508, 0], ['cow', 526, 1], ['goose', 544, 0], ['goose', 547, 0],
  ] as const
).map(([kind, d, off]) => ({ kind, d, off }))

/** From the bicycle to the middle of a thing, when it is hit. */
export const REACH = { bale: 0.85, puddle: 1.15, hole: 0.6, stones: 0.9, goose: 0.6, cow: 1, hedgehog: 0.45, dog: 0.6 } satisfies Record<ThingKind, number>
/** How far ahead an animal hears the bell. */
export const HEARS = { goose: 16, cow: 30, hedgehog: 14, dog: 22 } satisfies Record<Animal, number>
export const isAnimal = (kind: ThingKind): kind is Animal => kind in HEARS
