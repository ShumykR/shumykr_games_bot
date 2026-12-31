/** A player led by the computer. It gets only what a player sees, and looks only at what fits on a screen round its own guest. */
import type { Rng } from '../engine/types'
import { BELL_S, REACH, STAND_S, WALK, type FairView } from './fair'
import { apart, dances, danceSpot, endOf, GATE, openSpot, placeAt, placeOf, PLACES, targetOf, whereIs, type PlaceId, type Point } from './field'

const SIGHT = 24
/** Braver ones than this take everybody for a player. */
export const NERVE = 1.15
export const BOTS = ['Олена', 'Марко', 'Тарас']
export interface Move {
  go?: { to: Point; run: boolean }
  expose?: number
}
interface Known {
  /** How sure it is that this is a player. */
  doubt: number
  place: PlaceId | null
  from: number
  /** Until when it was seen standing there. */
  to: number
  seen: number
}

export class Rival {
  private readonly known = new Map<number, Known>()
  private readonly nerve: number
  private idle = 1
  private heard = -1
  private wasWet = false
  /** How long the dance has gone on. */
  private danced = 0
  private joined = false
  private strolls = 0
  private aim: { guest: number; at: number } | null = null
  constructor(rng: Rng, nerve = NERVE) {
    this.nerve = nerve * (0.85 + rng() * 0.3)
    this.idle = 1 + rng() * 6
  }

  play(v: FairView, rng: Rng): Move {
    if (v.over || v.me.end) return {}
    this.watch(v)
    const expose = this.choose(v, rng)
    return expose === null ? this.walk(v, rng) : { expose }
  }

  private watch(v: FairView): void {
    const me = whereIs(v.guests[v.me.guest].leg, v.t).p
    v.guests.forEach((g, i) => {
      if (i === v.me.guest) return
      if (g.gone !== undefined) return void this.known.delete(i)
      const { p, walks } = whereIs(g.leg, v.t)
      // Everybody looks at the one in the ring, wherever they are.
      const ring = (g.marked ?? 0) > v.t
      if (!ring && apart(p, me) > SIGHT) return
      const k = this.known.get(i) ?? { doubt: 0, place: null, from: v.t, to: v.t, seen: v.t }
      this.known.set(i, k)
      // Who was out of sight may be somebody else in the same coat.
      if (v.t - k.seen > 3) k.doubt *= 0.5
      k.seen = v.t
      if (ring) k.doubt = Math.max(k.doubt, 3)
      const place = walks ? null : (placeAt(p)?.id ?? null)
      if (place) {
        if (k.place !== place || v.t - k.to > 1) k.from = Math.max(g.leg.at, endOf(g.leg))
        k.place = place
        k.to = v.t
      }
      if (walks && g.leg.speed > WALK && !v.wet && !this.wasWet) k.doubt += 0.12
      if (v.dance && this.danced > 5 && !dances(p)) k.doubt += 0.03
      if (!walks && v.wet && v.t - endOf(g.leg) > 2.5 && !placeOfRoof(p)) k.doubt += 0.1
    })
    for (const e of v.events) {
      if (e.t <= this.heard || e.k !== 'bell') continue
      // Whoever stood there long enough at a moment from which the bell could have come.
      const [near, far] = [e.t - BELL_S[0], e.t - BELL_S[1]]
      const could = [...this.known.values()].filter((k) => k.place === e.place && k.to >= far && k.from + STAND_S <= near)
      for (const k of could) k.doubt += 1.1 / could.length
    }
    const before = this.heard < 0 ? v.t : this.heard
    this.heard = v.t
    this.wasWet = v.wet
    this.danced = v.dance ? this.danced + v.t - before : 0
  }

  private choose(v: FairView, rng: Rng): number | null {
    if (v.t < v.me.rest) {
      this.aim = null
      return null
    }
    const me = whereIs(v.guests[v.me.guest].leg, v.t).p
    const near = (i: number) => v.guests[i].gone === undefined && apart(whereIs(v.guests[i].leg, v.t).p, me) < REACH - 0.5
    if (this.aim && !near(this.aim.guest)) this.aim = null
    if (this.aim) return v.t >= this.aim.at ? this.aim.guest : null
    // The nearer the end, the braver.
    const enough = this.nerve * (v.closes - v.t < 40 ? 0.8 : 1)
    const [first] = [...this.known].filter(([i, k]) => k.doubt >= enough && near(i)).sort((a, b) => b[1].doubt - a[1].doubt)
    // A finger is not as quick as a thought.
    if (first) this.aim = { guest: first[0], at: v.t + 1 + rng() * 2 }
    return null
  }

  private walk(v: FairView, rng: Rng): Move {
    const { leg } = v.guests[v.me.guest]
    const arrives = endOf(leg)
    if (v.wet && !this.wet) {
      this.wet = true
      const here = whereIs(leg, v.t).p
      const roof = PLACES.filter((p) => p.roof).sort((a, b) => apart(here, [a.x, a.y]) - apart(here, [b.x, b.y]))[0]
      this.idle = 8 + rng() * 5
      return { go: { to: [roof.x, roof.y], run: true } }
    }
    if (!v.wet) this.wet = false
    if (!v.dance) this.joined = false
    else if (!this.joined && this.danced > 1) {
      this.joined = true
      this.idle = 6 + rng() * 5
      return { go: { to: danceSpot([], rng), run: false } }
    }
    if (v.t < arrives + this.idle) return {}
    const left = v.me.errands.filter((e) => !e.done)
    const hurry = v.closes - v.t < 25 + left.length * 16
    this.idle = STAND_S + 0.5 + rng() * (hurry ? 1 : 4)
    // Now and then it does what the others do: nothing in particular.
    if (!hurry && this.strolls < 2 && rng() < 0.4) {
      this.strolls++
      if (rng() < 0.4) return { go: { to: openSpot(rng), run: false } }
      return { go: { to: at(PLACES[Math.floor(rng() * PLACES.length)].id), run: false } }
    }
    this.strolls = 0
    if (!left.length) return { go: { to: GATE, run: hurry } }
    const here = targetOf(leg)
    // Not always the nearest: that would be a habit.
    left.sort((a, b) => apart(here, at(a.place)) - apart(here, at(b.place)))
    return { go: { to: at(left[rng() < 0.7 ? 0 : left.length - 1].place), run: false } }
  }
  private wet = false
}

const at = (id: PlaceId): Point => [placeOf(id).x, placeOf(id).y]
const placeOfRoof = (p: Point) => placeAt(p)?.roof ?? false
