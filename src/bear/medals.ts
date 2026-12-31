/** A kind word for every rider at the end. It never says who was to blame. */
import type { Part } from './parts'

/** What one rider did, summed over the samples of the ride. */
export interface Tally {
  n: number // samples
  foot: number; jerk: number // how hard the foot pushed, and how unevenly
  hand: number; twitch: number; apart: number // how far the hand turned, how nervously, how far from the other hand
  body: number
  bells: number
  feet?: number; hands?: number; bodies?: number // samples with each part, if the riders changed places
}
export const newTally = (): Tally => ({ n: 0, foot: 0, jerk: 0, hand: 0, twitch: 0, apart: 0, body: 0, bells: 0 })

export type Medal =
  | 'motor' | 'calmFoot' | 'dreamyFoot'
  | 'calmHand' | 'boldHand' | 'ownMind' | 'ringer'
  | 'dancer' | 'rock'
  | 'heart' // for whom nothing else is left

/** How well each medal fits, about 0 to 1. */
function fits(t: Tally, parts: readonly Part[]): [Medal, number][] {
  const out: [Medal, number][] = [['heart', 0.05]]
  if (parts.includes('leftFoot') || parts.includes('rightFoot')) {
    const n = Math.max(1, t.feet ?? t.n)
    const push = t.foot / n
    out.push(['motor', push], ['calmFoot', push > 0.2 ? 0.75 - (t.jerk / n) * 4 : 0], ['dreamyFoot', 0.45 - push * 1.5])
  }
  if (parts.includes('leftHand') || parts.includes('rightHand')) {
    const n = Math.max(1, t.hands ?? t.n)
    const turn = t.hand / n
    out.push(['calmHand', turn > 0.02 ? 0.65 - (t.twitch / n) * 4 : 0], ['boldHand', turn * 1.6], ['ringer', Math.min(0.9, t.bells / 12)])
    // A rider with both hands cannot disagree.
    if (parts.length < 4 || t.hands) out.push(['ownMind', (t.apart / n) * 1.3])
  }
  if (parts.includes('body')) {
    const lean = t.body / Math.max(1, t.bodies ?? t.n)
    out.push(['dancer', 0.3 + lean], ['rock', 0.6 - lean * 2])
  }
  return out
}

/** One for each rider, all different while there are enough of them; the best fit is given first. */
export function medals(tallies: readonly Tally[], parts: readonly (readonly Part[])[]): Medal[] {
  const given: Medal[] = tallies.map(() => 'heart')
  const taken = new Set<Medal>()
  const done = new Set<number>()
  const all = tallies.flatMap((t, seat) => fits(t, parts[seat]).map(([medal, fit]) => ({ seat, medal, fit }))).sort((a, b) => b.fit - a.fit)
  for (const { seat, medal } of all) {
    if (done.has(seat) || (taken.has(medal) && medal !== 'heart')) continue
    given[seat] = medal
    done.add(seat)
    taken.add(medal)
  }
  return given
}
