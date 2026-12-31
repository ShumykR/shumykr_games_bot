/** A ride on this device alone, with a helper led by the computer. */
import type { Rng } from '../../engine/types'
import type { TownId } from '../../rail/field'
import { help } from '../../rail/helper'
import { draw, goOn, newRide, tick, touch, type Ride, type RideEvent, type Tool } from '../../rail/ride'

/** A ride as the screen sees it, whoever leads it: this device or a server. */
export interface Game {
  readonly ride: Ride
  /** The moment to draw: the ride itself goes tick by tick. */
  readonly now: number
  /** The unit of this player; -1 for one who only looks on until the next station. */
  readonly me: number
  advance(seconds: number): void
  /** What has happened since the last question. */
  heard(): RideEvent[]
  touch(x: number, y: number): void
  /** A finger drawn over the carpet; true if a rail is planned there. */
  draw(x: number, y: number): boolean
  choose(tool: Tool, road?: TownId): void
  /** The names of the players by their dolls; null for a helper. Nobody has a name in a ride alone. */
  readonly names?: readonly (string | null)[]
  /** The ride waits until somebody touches the carpet. */
  readonly rests?: boolean
}

export class LocalRail implements Game {
  readonly me = 0
  readonly ride: Ride
  private clock = 0
  constructor(private readonly rng: Rng = Math.random, haste = 1, first: TownId = 'rivne') {
    this.ride = newRide(1, 1, rng, haste, first)
  }

  get now(): number {
    return this.clock
  }
  advance(seconds: number): void {
    if (this.ride.phase !== 'ride') return
    // A pause of the page is a pause of the ride.
    this.clock += Math.min(0.2, seconds)
    while (this.ride.phase === 'ride' && this.clock > this.ride.t) tick(this.ride, this.rng, help)
  }
  heard(): RideEvent[] {
    return this.ride.events.splice(0)
  }
  touch(x: number, y: number): void {
    touch(this.ride, this.me, x, y)
  }
  draw(x: number, y: number): boolean {
    return draw(this.ride, this.me, x, y)
  }
  choose(tool: Tool, road?: TownId): void {
    goOn(this.ride, tool, this.rng, road)
  }
}
