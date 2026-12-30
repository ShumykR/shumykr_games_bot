/** The road: a middle that winds, hills, and what lies on it. The first step has one short road. */
export const LENGTH = 420
export const HALF = 2.6 // from the middle to the edge

const ramp = (d: number) => Math.min(1, Math.max(0, (d - 15) / 40)) * Math.min(1, Math.max(0, (LENGTH + 5 - d) / 40))
/** Metres to the right of a straight line, and the height, at `d` metres along. */
export const middle = (d: number) => ramp(d) * (8 * Math.sin(d / 36) + 3 * Math.sin(d / 10.5 + 1))
export const height = (d: number) => 1.3 * Math.sin(d / 29) + 0.55 * Math.sin(d / 12)

export type ThingKind = 'bale' | 'puddle' | 'goose'
export interface Thing {
  kind: ThingKind
  d: number
  off: number // metres right of the middle
}
export const THINGS: readonly Thing[] = (
  [
    ['bale', 62, 1.3], ['bale', 96, -1.4], ['puddle', 122, 0.6], ['goose', 150, 0], ['bale', 176, -1.5], ['bale', 181, 1.7], ['puddle', 205, -0.8], ['goose', 232, 0], ['goose', 237, 0],
    ['bale', 262, 0.2], ['bale', 290, 1.5], ['puddle', 304, 0], ['goose', 326, 0], ['bale', 348, -1.2], ['bale', 361, 1.5], ['goose', 378, 0], ['goose', 382, 0],
  ] as const
).map(([kind, d, off]) => ({ kind, d, off }))
export const REACH = { bale: 0.85, goose: 0.6, puddle: 1.15 } satisfies Record<ThingKind, number>
