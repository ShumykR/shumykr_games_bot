import { CONFIG } from './config'
import type { Rng } from './types'

/** Seeded deterministic Rng (mulberry32) for tests and simulations. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Rng that rolls exactly these die faces, in order. An attack rolls the attacker's dice first. */
export function diceRng(...faces: number[]): Rng {
  let i = 0
  return () => {
    if (i >= faces.length) throw new Error('diceRng exhausted')
    return (faces[i++] - 0.5) / CONFIG.dieSides
  }
}
