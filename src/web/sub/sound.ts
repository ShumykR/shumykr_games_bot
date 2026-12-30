/** Sounds made on the spot: nothing to load. */
import { read, write } from '../storage'

let context: AudioContext | null = null
let muted = read('sub.mute') === '1'

export const isMuted = () => muted
export function setMuted(value: boolean): void {
  muted = value
  write('sub.mute', value ? '1' : null)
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

export const sound = {
  click: () => tone(320, 240, 0.05, 0.05, 'square'),
  called: () => (tone(660, 660, 0.12, 0.08), tone(880, 880, 0.2, 0.08, 'sine', 0.14)),
  engine: () => tone(90, 70, 0.5, 0.12, 'triangle'),
  ping: () => tone(1150, 900, 1.2, 0.12),
  touched: () => tone(700, 600, 0.9, 0.08),
  overheard: () => tone(520, 480, 0.18, 0.05, 'sine', 0.35),
  sinking: () => {
    tone(150, 40, 3, 0.2, 'triangle')
    tone(410, 95, 2.2, 0.06, 'sawtooth', 0.5)
  },
  won: () => [392, 523, 659].forEach((note, i) => tone(note, note, 0.7, 0.1, 'triangle', i * 0.18)),
  blast: (hit: boolean) => {
    tone(110, 28, 1.1, hit ? 0.45 : 0.2, 'sawtooth', 0.5)
    if (hit) navigator.vibrate?.(160)
  },
}
