/** Sounds made on the spot: nothing to load. */
import { read, write } from '../storage'

let context: AudioContext | null = null
let muted = read('kitchen.mute') === '1'
export const isMuted = () => muted
export function setMuted(value: boolean): void {
  muted = value
  write('kitchen.mute', value ? '1' : null)
}
function play(make: (c: AudioContext, gain: GainNode, at: number) => AudioScheduledSourceNode, seconds: number, volume: number, delay: number): void {
  if (muted) return
  try {
    context ??= new AudioContext()
    void context.resume()
    const gain = context.createGain()
    const at = context.currentTime + delay
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    gain.connect(context.destination)
    const source = make(context, gain, at)
    source.start(at)
    source.stop(at + seconds)
  } catch {
    // No sound is no trouble.
  }
}
const tone = (from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'triangle', delay = 0) =>
  play((c, gain, at) => {
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, at)
    o.frequency.exponentialRampToValueAtTime(to, at + seconds)
    o.connect(gain)
    return o
  }, seconds, volume, delay)
/** Water and fat: noise through a filter. */
const hiss = (pitch: number, seconds: number, volume: number, delay = 0) =>
  play((c, gain) => {
    const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const s = c.createBufferSource()
    s.buffer = buffer
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = pitch
    s.connect(f).connect(gain)
    return s
  }, seconds, volume, delay)
export const buzz = (pattern: number | number[]) => {
  if (!muted) navigator.vibrate?.(pattern)
}
export const sound = {
  chop: () => (tone(260, 130, 0.07, 0.14, 'square'), hiss(3500, 0.05, 0.12)),
  lift: () => tone(380, 560, 0.08, 0.07),
  drop: () => tone(210, 110, 0.1, 0.16),
  splash: () => (hiss(900, 0.3, 0.25), tone(300, 150, 0.15, 0.08, 'sine')),
  sizzle: () => hiss(5200, 0.7, 0.14),
  water: () => hiss(1300, 0.4, 0.16),
  shake: () => [0, 0.08].forEach((at) => hiss(6500, 0.05, 0.16, at)),
  fire: () => (tone(1500, 900, 0.03, 0.08, 'square'), hiss(500, 0.35, 0.3, 0.05)),
  off: () => tone(700, 300, 0.07, 0.08, 'square'),
  bin: () => (tone(190, 60, 0.25, 0.2), hiss(1500, 0.2, 0.15)),
  taste: () => [500, 660].forEach((f, i) => tone(f, f, 0.12, 0.08, 'sine', i * 0.1)),
  tick: () => tone(1100, 1000, 0.04, 0.07, 'square'),
  bell: () => (tone(1318, 1316, 0.6, 0.12, 'sine'), tone(1760, 1757, 0.5, 0.06, 'sine')),
  door: () => [0, 0.22, 0.4].forEach((at, i) => tone(150 - i * 20, 90, 0.16, 0.13 - i * 0.03, 'triangle', at)),
  /** The lid is lifted, and the stars come one by one. */
  lid: (stars: number) => {
    tone(2100, 2080, 0.7, 0.07, 'sine')
    tone(1400, 1390, 0.5, 0.06, 'sine')
    for (let i = 0; i < stars; i++) tone(523 * 1.19 ** i, 523 * 1.19 ** i, 0.25, 0.1, 'triangle', 0.7 + i * 0.17)
  },
  flare: () => (hiss(700, 0.9, 0.4), [0, 0.18, 0.36].forEach((at) => tone(880, 1180, 0.14, 0.13, 'square', at))),
  oops: () => (tone(300, 180, 0.35, 0.09, 'sawtooth'), tone(200, 120, 0.4, 0.08, 'sawtooth', 0.2)),
  no: () => tone(240, 190, 0.12, 0.08, 'square'),
}
