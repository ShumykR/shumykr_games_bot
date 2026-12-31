/** Plays as a person would, by touches alone, to try the balance and in tests. `slow` is how long it thinks before each plan. */
import type { Rng } from '../engine/types'
import { cellOf, key } from './field'
import { nearest, oldRail, wayAhead } from './helper'
import { capOf, catAt, goOn, leadOf, thing, touch, wagon, type Ride } from './ride'

export class Pilot {
  private thinks = 0
  private readonly gaveUp = new Set<string>()
  constructor(private readonly seat: number, private readonly slow: number) {}

  play(r: Ride, seconds: number, rng: Rng): void {
    if (r.phase === 'station') return goOn(r, r.offer[Math.floor(rng() * r.offer.length)], rng, r.roads?.[Math.floor(rng() * r.roads.length)])
    const u = r.units[this.seat]
    if (r.phase !== 'ride' || u.jobs.length || u.until > r.t || (this.thinks -= seconds) > 0) return
    this.thinks = this.slow * (0.6 + rng() * 0.8)
    const tap = (x: number, y: number) => touch(r, this.seat, x, y)
    const cart = () => tap(...wagon(r))
    if (r.down !== null) return cart()
    if (r.linked) return
    if (u.hand === 'parcel') return cart()
    if (r.goat?.ate && !r.units.some((o) => o.jobs.some((j) => j.goat))) return tap(r.goat.x, r.goat.y)
    // Parcels when there is time for them.
    if (!u.n && leadOf(r) > 6) {
      const front = r.track[Math.floor(r.s)][1]
      const near = Object.keys(r.cells).filter((k) => r.cells[k] === 'parcel').map(cellOf).find(([x, y]) => y > front - 3 && y < front + 9 && !r.units.some((o) => o.jobs.some((j) => j.x === x && j.y === y)))
      if (near && !this.gaveUp.has(key(...near))) {
        // Once is enough: the way there may be shut.
        this.gaveUp.add(key(...near))
        return tap(...near)
      }
    }
    const way = wayAhead(r)
    const [next] = way
    if (!next) return
    const what = thing(r, ...next)
    if (r.cat && catAt(r.cat, r.t, ...next)) return tap(...next)
    if (r.cows.some((c) => key(c.x, c.y) === key(...next))) return tap(...next)
    if (what === 'water' && (u.hand === 'wood' || r.stock.wood)) return tap(...next)
    if (u.hand === 'rail') {
      if (what === 'water') return cart()
      if (what === 'tree' || what === 'rock') return tap(...next)
      for (const c of way.slice(0, u.n)) {
        if (['tree', 'rock', 'water'].includes(thing(r, ...c)) || catAt(r.cat, r.t, ...c) || r.cows.some((w) => key(w.x, w.y) === key(...c))) return
        tap(...c)
      }
      return
    }
    if (u.n >= capOf(r)) return cart()
    if (what !== 'water' && !u.n && r.stock.rail >= (leadOf(r) < 5 ? 1 : 3)) return cart()
    const load = u.hand ?? (what === 'water' || r.stock.wood <= r.stock.iron ? 'wood' : 'iron')
    // Where the stones are shut in by the wood, it cuts a way to them.
    const job = nearest(r, this.seat, load) ?? (load === 'wood' && r.stock.wood < 2 ? oldRail(r) : null) ?? (u.n ? null : nearest(r, this.seat, load === 'wood' ? 'iron' : 'wood'))
    if (job) tap(job.x, job.y)
    else if (u.n) cart()
  }
}
