import type { Rng } from '../engine'

// No 0/O/1/I/L: codes are read aloud and typed by hand.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const LENGTH = 6

export const ROOM_CODE = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`)

export const cryptoRng: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

export const roomCode = (rng: Rng): string =>
  Array.from({ length: LENGTH }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('')
