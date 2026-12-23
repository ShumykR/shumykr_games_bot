import { describe, expect, it } from 'vitest'
import { seededRng } from '../engine/testRng'
import { cryptoRng, ROOM_CODE, roomCode } from './random'

describe('randomness', () => {
  it('room codes have 6 unambiguous characters', () => {
    const rng = seededRng(1)
    for (let i = 0; i < 500; i++) {
      const code = roomCode(rng)
      expect(code).toMatch(ROOM_CODE)
      expect(code).not.toMatch(/[0O1IL]/)
    }
  })

  it('cryptoRng stays in [0, 1)', () => {
    for (let i = 0; i < 1000; i++) {
      const x = cryptoRng()
      expect(x >= 0 && x < 1).toBe(true)
    }
  })
})
