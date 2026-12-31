import type { Ride } from './ride'

export const POINTS = { cell: 10, whole: 300, parcel: 0.25 }
/** Where the train of every ride stands at first. */
const FIRST = 4

/** What each parcel that is still in the wagon makes of the way. */
export const timesOf = (r: Ride): number => 1 + (r.parcels ?? 0) * POINTS.parcel
/** For each cell the train has gone, the more the more parcels it carries, and more for a ride to the end without a fall. */
export const pointsOf = (r: Ride): number =>
  Math.round(Math.max(0, Math.floor(r.s) - FIRST) * POINTS.cell * timesOf(r)) + (r.phase === 'won' && !r.crashes ? POINTS.whole : 0)
