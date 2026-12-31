/** Sounds made on the spot: nothing to load. */
import { read, write } from '../storage'

let context: AudioContext | null = null
let muted = read('crowd.mute') === '1'
export const isMuted = () => muted
export function setMuted(value: boolean): void {
  muted = value
  write('crowd.mute', value ? '1' : null)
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

/** A tune of the fiddler, a phrase at a time; the nearer the player, the louder. */
const TUNE = [[587, 659, 698, 880], [784, 698, 659, 587], [659, 698, 784, 659], [587, 554, 587, 440]]
let phrase = 0
export const sound = {
  bell: () => [0, 0.28, 0.56].forEach((at) => (tone(1320, 1310, 0.7, 0.09, 'sine', at), tone(2650, 2630, 0.4, 0.04, 'sine', at))),
  open: () => [0, 0.12, 0.26, 0.42].forEach((at, i) => tone(180 + i * 60, 420 + i * 90, 0.16, 0.05, 'triangle', at)),
  done: () => [660, 880].forEach((f, i) => tone(f, f, 0.14, 0.08, 'triangle', i * 0.09)),
  found: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.1, 'triangle', i * 0.08)),
  wrong: () => (tone(330, 190, 0.35, 0.12, 'square'), tone(220, 120, 0.4, 0.1, 'square', 0.18)),
  rain: () => Array.from({ length: 24 }, (_, i) => tone(1800 + ((i * 377) % 1600), 700, 0.07, 0.018, 'triangle', i * 0.3)),
  dance: () => [587, 740, 880, 740, 587].forEach((f, i) => tone(f, f * 1.01, 0.2, 0.05, 'sawtooth', i * 0.13)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.09, 'triangle', i * 0.13)),
  lose: () => [440, 370, 294].forEach((f, i) => tone(f, f * 0.97, 0.4, 0.1, 'triangle', i * 0.2)),
  fiddle: (near: number) => TUNE[phrase++ % TUNE.length].forEach((f, i) => tone(f, f * 1.01, 0.26, 0.028 * near, 'sawtooth', i * 0.24)),
}
