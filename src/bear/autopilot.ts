/** The bear's own instinct for a part nobody holds. Late like a friend is: the bars and the body follow slowly. */
import type { Part } from './parts'
import { LEAN, thingX, TURN_OUT, type Ride } from './ride'
import { middle, THINGS } from './road'

const clip = (v: number) => Math.max(-1, Math.min(1, v))

/** Metres from the middle to keep, so as to pass what lies ahead. */
function lane(s: Ride): number {
  for (const [i, { kind, d }] of THINGS.entries()) {
    if (kind === 'puddle' || s.hit.includes(i) || d < s.d - 1 || d > s.d + 13) continue
    const off = thingX(s, i) - middle(d)
    return off > 0 ? Math.max(-1.6, Math.min(0, off - 1.7)) : Math.min(1.6, Math.max(0, off + 1.7))
  }
  return 0
}

export function autopilot(s: Ride, part: Part): number {
  if (part === 'body') return clip((s.bars * s.v * TURN_OUT) / LEAN - s.w * 0.3)
  if (part === 'leftFoot' || part === 'rightFoot') return 0.45
  const ahead = 5 + s.v * 0.4
  return clip((Math.atan2(middle(s.d + ahead) + lane(s) - s.x, ahead) - s.dir) * 1.6 + s.w * 0.2)
}
