/** A round against the computer, on this device alone. The screen gets only the view of its player, as it will from a server. */
import { beat, BEAT, expose, go, habitOf, likesOf, newFair, resultsOf, ROUND_S, viewFor, type Fair, type FairEvent, type FairView, type Habit, type Result } from '../../crowd/fair'
import { endOf, type Leg, type PlaceId, type Point } from '../../crowd/field'
import { BOTS, Rival } from '../../crowd/rival'
import type { Rng } from '../../engine/types'

export const ME = 0

/** A round as the screen sees it, whoever leads it: this device or a server. */
export interface Game {
  readonly view: FairView
  /** The moment to draw: the fair itself goes beat by beat. */
  readonly now: number
  /** The seat of this player, and the names of all. */
  readonly me: number
  nameOf(seat: number): string
  advance(seconds: number): void
  /** What has happened since the last question. */
  heard(): FairEvent[]
  go(to: Point, run: boolean): void
  /** False if they may not. */
  expose(guest: number): boolean
  ring(place: PlaceId): void
  /** Once the round is over, in the order of the seats. */
  results(): Result[] | null
  /** Guests that walked as somebody had walked before, and whose habit it was: a seat, or a name of one who sits out. */
  likes(): [guest: number, who: number | string][]
}

export class LocalCrowd implements Game {
  readonly me = ME
  private readonly fair: Fair
  private readonly rivals: Rival[]
  private clock = 0
  private told = 0
  view: FairView

  /** `habit`: how the player walked in the round before. */
  constructor(private readonly rng: Rng = Math.random, seconds = ROUND_S, habit: Habit = []) {
    this.fair = { ...newFair(BOTS.length + 1, rng, habit.length > 2 ? [habit] : []), closes: seconds }
    this.rivals = BOTS.map(() => new Rival(rng))
    this.view = viewFor(this.fair, ME)
  }

  get now(): number {
    return this.clock
  }

  nameOf(seat: number): string {
    return BOTS[seat - 1] ?? ''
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

  /** Alone, one is out of the round at once: nobody is left to be fooled. */
  ring(): void {}

  results(): Result[] | null {
    return this.fair.over ? resultsOf(this.fair) : null
  }

  likes(): [number, number][] {
    return likesOf(this.fair).map(([guest]) => [guest, ME])
  }

  get habit(): Habit {
    return habitOf(this.fair.seats[ME])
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
