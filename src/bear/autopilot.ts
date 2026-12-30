/** The bear's own instinct for a part nobody holds. Late like a friend is: the bars and the body follow slowly. */
import type { Part } from './parts'
import { LEAN, roadFor, thingX, TURN_OUT, type Ride } from './ride'
import { HEARS, REACH, type ThingKind } from './road'

const clip = (v: number) => Math.max(-1, Math.min(1, v))

const EASY_V = 6

/** What is ridden through rather than round. */
const HARMLESS: readonly ThingKind[] = ['puddle', 'stones']

/** Metres from the middle to keep, so as to pass what lies ahead. */
function lane(s: Ride): number {
  const { things, middle, surfaceAt } = roadFor(s)
  for (const [i, { kind, d }] of things.entries()) {
    if (HARMLESS.includes(kind) || s.hit.includes(i) || d < s.d - 1 || d > s.d + 13) continue
    const off = thingX(s, i) - middle(d)
    const clear = REACH[kind] + 0.85
    const most = Math.min(1.7, surfaceAt(d).half - 0.9)
    return off > 0 ? Math.max(-most, Math.min(0, off - clear)) : Math.min(most, Math.max(0, off + clear))
  }
  return 0
}

/** Whether a rider who knows the animals would ring now: geese and cows leave, the others are better let be. */
export const wouldRing = (s: Ride): boolean => roadFor(s).things.some(({ kind, d }, i) => (kind === 'goose' || kind === 'cow') && !s.heard[i] && d > s.d && d < s.d + HEARS[kind] - 2)

export function autopilot(s: Ride, part: Part): number {
  if (part === 'body') return clip((s.bars * s.v * TURN_OUT) / LEAN - s.w * 0.3)
  if (part === 'leftFoot' || part === 'rightFoot') return s.v > EASY_V ? 0.45 - (s.v - EASY_V) * 0.5 : 0.45 // holds back downhill
  const ahead = 5 + s.v * 0.4
  return clip((Math.atan2(roadFor(s).middle(s.d + ahead) + lane(s) - s.x, ahead) - s.dir) * 1.6 + s.w * 0.2)
}
