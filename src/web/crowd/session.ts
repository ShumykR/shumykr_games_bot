/** A round against the computer, on this device alone. The screen gets only the view of its player, as it will from a server. */
import { beat, BEAT, expose, go, newFair, pointsOf, ROUND_S, viewFor, type Fair, type FairEvent, type FairView } from '../../crowd/fair'
import { endOf, type Leg, type Point } from '../../crowd/field'
import { Rival } from '../../crowd/rival'
import type { Rng } from '../../engine/types'

export const RIVALS = ['Олена', 'Марко', 'Тарас']
/** Braver ones than this take everybody for a player. */
const NERVE = 1.15
export const ME = 0

/** One player at the end, when nothing is a secret any more. */
export interface Result {
  seat: number
  guest: number
  errands: number
  end?: 'out' | 'left'
  first: boolean
  found: number[]
  missed: number
  points: number
  walks: Leg[]
  /** When the player left the fair, or the round ended. */
  until: number
}

export class LocalCrowd {
  private readonly fair: Fair
  private readonly rivals: Rival[]
  private clock = 0
  private told = 0
  view: FairView

  constructor(private readonly rng: Rng = Math.random, seconds = ROUND_S) {
    this.fair = { ...newFair(RIVALS.length + 1, rng), closes: seconds }
    this.rivals = RIVALS.map(() => new Rival(rng, NERVE))
    this.view = viewFor(this.fair, ME)
  }

  /** The moment to draw: the fair itself goes beat by beat. */
  get now(): number {
    return this.clock
  }

  advance(seconds: number): void {
    if (this.fair.over) return
    // A pause of the page is a pause of the round.
    this.clock += Math.min(0.2, seconds)
    // Once the player is out or gone, nobody waits for the computer to finish with itself.
    while (!this.fair.over && (this.view.me.end || this.clock >= this.fair.t + BEAT)) this.beat()
    if (this.fair.over) this.clock = this.fair.t
  }

  private beat(): void {
    const { fair, rng } = this
    beat(fair, rng)
    this.rivals.forEach((rival, i) => {
      const move = rival.play(viewFor(fair, i + 1, fair.t - 2 * BEAT), rng)
      if (move.go) go(fair, i + 1, move.go.to, move.go.run, rng)
      if (move.expose !== undefined) expose(fair, i + 1, move.expose)
    })
    this.view = viewFor(fair, ME)
  }

  /** What has happened since the last question. */
  heard(): FairEvent[] {
    const news = this.view.events.slice(this.told)
    this.told = this.view.events.length
    return news
  }

  go(to: Point, run: boolean): void {
    go(this.fair, ME, to, run, this.rng)
  }

  expose(guest: number): boolean {
    const done = expose(this.fair, ME, guest)
    this.view = viewFor(this.fair, ME)
    return done
  }

  results(): Result[] {
    const { seats, guests, t } = this.fair
    return seats
      .map((s, seat) => ({
        seat,
        guest: s.guest,
        errands: s.errands.filter((e) => e.done).length,
        end: s.end,
        first: s.order === 0,
        found: s.found,
        missed: s.missed,
        points: pointsOf(s),
        walks: s.walks,
        until: guests[s.guest].gone ?? t,
      }))
      .sort((a, b) => b.points - a.points)
  }
}

/** The fair behind the first screen: guests only. */
export class QuietFair {
  private readonly fair = newFair(0, Math.random)
  private clock = 0
  view = this.fair
  get now(): number {
    return this.clock
  }
  advance(seconds: number): void {
    this.clock += Math.min(0.2, seconds)
    while (this.clock >= this.fair.t + BEAT) beat(this.fair, Math.random)
    this.fair.events = []
  }
}

/** The points of a walk up to the moment t, for drawing it. */
export function traceOf(walks: readonly Leg[], t: number, whereIs: (leg: Leg, t: number) => { p: Point }): Point[] {
  const line: Point[] = []
  walks.forEach((leg, i) => {
    if (leg.at > t) return
    const until = Math.min(t, walks[i + 1]?.at ?? Infinity)
    if (until >= endOf(leg)) return void line.push(...leg.way)
    let at = leg.at
    line.push(leg.way[0])
    for (let j = 1; j < leg.way.length; j++) {
      const [a, b] = [leg.way[j - 1], leg.way[j]]
      at += Math.hypot(b[0] - a[0], b[1] - a[1]) / leg.speed
      if (at >= until) break
      line.push(b)
    }
    line.push(whereIs(leg, until).p)
  })
  return line
}
