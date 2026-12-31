/** The points of a ride: the way and the time, as many times as there are things on the rack. */
import type { Ride } from './ride'
import { LENGTH } from './road'

/** Every second saved before this one is worth so many points. */
export const PAR_S = 320
const SECOND = 5

/** At the fair, and not given up on the way. */
export const isHome = (s: Pick<Ride, 'd' | 'done'>) => s.done && s.d > LENGTH

export function pointsOf(s: Pick<Ride, 'd' | 't' | 'cargo' | 'done'>): { way: number; time: number; times: number; total: number } {
  const way = Math.floor(Math.min(LENGTH, s.d))
  const time = isHome(s) ? Math.max(0, PAR_S - Math.round(s.t)) * SECOND : 0
  return { way, time, times: s.cargo, total: (way + time) * s.cargo }
}
