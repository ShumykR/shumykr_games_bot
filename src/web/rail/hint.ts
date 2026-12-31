/** What the player is told at the moment: the one thing that matters most. */
import { capOf, hasRails, leadOf, RAILS, type Ride } from '../../rail/ride'
import { T } from './text'

/** The train is about to run off the rails. */
export const hurries = (r: Ride) => r.phase === 'ride' && !r.linked && r.down === null && r.begun && leadOf(r) < 3

export function hint(r: Ride, seat: number): string {
  const u = r.units[seat]
  const h = T.hint
  if (!u) return h.watch
  if (r.down !== null) return h.raise
  if (r.linked) return h.linked
  if (u.jobs[0]?.k === 'pet' && u.works) return h.pet
  if (hurries(r)) return h.hurry
  if (r.cat && r.t < r.cat.comes) return h.comes
  if (r.vacuum && r.t < r.vacuum.comes) return h.vacuum
  if (r.goat?.ate) return h.goat
  if (u.hand === 'parcel') return h.parcel
  if (u.jobs.some((j) => j.k === 'lay')) return h.laying
  if (hasRails(r, u)) return h.lay
  if (r.cat) return h.cat
  if (u.n >= capOf(r)) return h.carry
  if (r.stock.rail && !u.n) return h.take
  if (u.hand && u.hand !== 'rail') return h.more(u.hand, u.n, capOf(r))
  if (r.stock.wood && r.stock.iron && r.stock.rail < RAILS) return h.making
  if (!r.begun || r.stock.wood + r.stock.iron < 2) return r.stock.wood <= r.stock.iron ? h.wood : h.iron
  return r.t < r.waits ? h.waits(Math.ceil(r.waits - r.t)) : h.free
}

/** What the wagon needs for the next rail. */
export function lacks(r: Ride): 'wood' | 'iron' | 'both' | 'full' | null {
  if (r.stock.rail >= RAILS) return 'full'
  const { wood, iron } = r.stock
  return wood && iron ? null : wood ? 'iron' : iron ? 'wood' : 'both'
}
