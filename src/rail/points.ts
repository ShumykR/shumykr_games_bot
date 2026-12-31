import type { Ride } from './ride'

export const POINTS = { cell: 10, whole: 300 }
/** Where the train of every ride stands at first. */
const FIRST = 4

/** For each cell the train has gone, and more for a ride to the end without a fall. */
export const pointsOf = (r: Ride): number => Math.max(0, Math.floor(r.s) - FIRST) * POINTS.cell + (r.phase === 'won' && !r.crashes ? POINTS.whole : 0)
