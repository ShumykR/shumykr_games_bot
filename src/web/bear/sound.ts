/** Sounds made on the spot: nothing to load. */
import type { Animal } from '../../bear/road'
import { read, write } from '../storage'

let context: AudioContext | null = null
let muted = read('bear.mute') === '1'

export const isMuted = () => muted
export function setMuted(value: boolean): void {
  muted = value
  write('bear.mute', value ? '1' : null)
}

function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine', delay = 0): void {
  if (muted) return
  try {
    context ??= new AudioContext()
    void context.resume()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const at = context.currentTime + delay
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, at)
    oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds)
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + seconds)
  } catch {
    // No sound is no trouble.
  }
}

const VOICES: Record<Animal, () => void> = {
  goose: () => [0, 0.16, 0.3].forEach((at) => tone(520, 380, 0.12, 0.07, 'sawtooth', at)),
  cow: () => tone(170, 115, 1.1, 0.13, 'sawtooth', 0.6),
  hedgehog: () => tone(1500, 500, 0.12, 0.04, 'triangle', 0.1),
  dog: () => [0, 0.22].forEach((at) => tone(420, 190, 0.12, 0.12, 'square', at)),
}

export const sound = {
  bell: () => [0, 0.13].forEach((at) => (tone(2100, 2080, 0.6, 0.08, 'sine', at), tone(3150, 3120, 0.35, 0.04, 'sine', at))),
  animal: (kind: Animal) => VOICES[kind](),
  /** The places will change; and they have. */
  soon: () => [0, 1, 2].forEach((at) => tone(660, 655, 0.12, 0.08, 'triangle', at)),
  swap: () => [660, 990].forEach((f, i) => tone(f, f, 0.18, 0.1, 'triangle', i * 0.1)),
  /** A friend is gone; a friend is back. */
  gone: () => [520, 390].forEach((f, i) => tone(f, f * 0.98, 0.22, 0.09, 'triangle', i * 0.14)),
  returned: () => [390, 520].forEach((f, i) => tone(f, f, 0.16, 0.09, 'triangle', i * 0.1)),
  bump: () => tone(140, 60, 0.16, 0.16, 'triangle'),
  splash: () => tone(900, 250, 0.25, 0.05, 'triangle'),
  fall: () => (tone(260, 50, 0.5, 0.18, 'triangle'), tone(120, 45, 0.3, 0.14, 'square', 0.15)),
  /** The crowd: many short voices, none of them in tune. */
  cheer: () => Array.from({ length: 16 }, (_, i) => tone(300 + ((i * 97) % 380), 420 + ((i * 131) % 420), 0.5, 0.022, i % 2 ? 'sawtooth' : 'triangle', 0.5 + ((i * 0.37) % 1.9))),
  arrived: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.08, 'triangle', i * 0.13)),
}
