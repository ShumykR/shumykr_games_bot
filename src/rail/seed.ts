import type { Rng } from '../engine/types'

/** Lots that come the same every time, to show a ride again. */
export const seeded = (seed: number): Rng => {
  let n = (seed % 2147483646) + 1
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
