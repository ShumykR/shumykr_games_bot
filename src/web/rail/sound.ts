/** Sounds made on the spot: nothing to load. */
import { read, write } from '../storage'

let context: AudioContext | null = null
let muted = read('rail.mute') === '1'
export const isMuted = () => muted
export function setMuted(value: boolean): void {
  muted = value
  write('rail.mute', value ? '1' : null)
}

function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'triangle', delay = 0): void {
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
export const buzz = (pattern: number | number[]) => {
  if (!muted) navigator.vibrate?.(pattern)
}

/** Wood knocks on wood: this is a toy. */
export const sound = {
  chop: () => tone(300, 170, 0.07, 0.05, 'square'),
  pick: () => tone(1250, 800, 0.06, 0.04, 'square'),
  fell: () => (tone(210, 120, 0.16, 0.13), tone(120, 70, 0.2, 0.1, 'sine', 0.05)),
  drop: () => [0, 0.09].forEach((at) => tone(230, 130, 0.09, 0.12, 'triangle', at)),
  made: () => (tone(880, 1000, 0.1, 0.06, 'sine'), tone(1320, 1330, 0.16, 0.05, 'sine', 0.09)),
  got: () => [420, 520].forEach((f, i) => tone(f, f * 0.8, 0.07, 0.09, 'square', i * 0.07)),
  lay: () => (tone(520, 380, 0.06, 0.12, 'square'), tone(700, 500, 0.06, 0.09, 'square', 0.07)),
  lift: () => tone(400, 620, 0.09, 0.08, 'square'),
  moo: () => tone(160, 98, 0.6, 0.12, 'sawtooth'),
  meow: () => (tone(520, 760, 0.18, 0.08, 'sawtooth'), tone(760, 430, 0.4, 0.08, 'sawtooth', 0.17)),
  purr: () => Array.from({ length: 14 }, (_, i) => tone(62, 48, 0.07, 0.12, 'sawtooth', i * 0.09)),
  hum: () => tone(70, 150, 1.6, 0.07, 'sawtooth'),
  roar: () => (tone(150, 170, 3.8, 0.09, 'sawtooth'), tone(226, 240, 3.8, 0.04, 'square')),
  baa: () => [0, 0.11, 0.22, 0.33].forEach((at) => tone(430, 360, 0.1, 0.08, 'sawtooth', at)),
  munch: () => [0, 0.16, 0.32].forEach((at) => tone(190, 90, 0.08, 0.1, 'square', at)),
  fled: () => [0, 0.1, 0.2].forEach((at) => tone(300, 200, 0.05, 0.08, 'square', at)),
  flick: () => [0, 0.3, 0.45].forEach((at) => tone(1800, 1200, 0.03, 0.05, 'square', at)),
  light: () => tone(500, 900, 0.12, 0.08, 'sine'),
  bell: () => (tone(1040, 1030, 0.5, 0.12, 'sine'), tone(1310, 1300, 0.7, 0.12, 'sine', 0.16)),
  whistle: () => [0, 0.3].forEach((at) => (tone(740, 735, 0.24, 0.05, 'square', at), tone(932, 926, 0.24, 0.04, 'square', at))),
  crash: () => (tone(160, 35, 0.6, 0.25, 'sawtooth'), tone(300, 80, 0.3, 0.15, 'square', 0.13)),
  alarm: () => tone(980, 960, 0.12, 0.07, 'square'),
  clack: () => (tone(150, 90, 0.04, 0.05, 'square'), tone(130, 80, 0.04, 0.04, 'square', 0.09)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.1, 'triangle', i * 0.13)),
  no: () => tone(240, 190, 0.12, 0.08, 'square'),
}
