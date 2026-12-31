/** The wire contract of the bear. Nothing is secret between the riders but their tokens. */
import type { Part, Split } from '../bear/parts'
import type { Medal } from '../bear/medals'
import type { Pull, Pulls, Ride } from '../bear/ride'
import type { Profile } from './protocol'

/** What one rider pulls. The server takes only the parts that are theirs. */
export interface OwnPull {
  foot: Pull
  hand: Pull
  body: Pull
}

export type BearClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'swap'; on: boolean } // the host, before the ride: whether the riders change places on the way
  | { t: 'split'; split: Split } // the host, before the ride: how two share the bear
  | { t: 'pull'; n: number; pull: OwnPull } // n grows; about ten a second during a ride, so that silence means gone
  | { t: 'bell' }

export interface BearPlayer extends Profile { online: boolean; parts: readonly Part[] }

export interface BearSnapshot {
  code: string; phase: 'lobby' | 'ride' | 'over'
  you: number; host: number // indices into players
  players: BearPlayer[]
  ride: Ride | null
  swap?: boolean // they change places on the way
  split?: Split // how two share the bear; without it as by default
  medals?: Medal[] // of each player, once the ride is over
  declined?: string[]
}

export type BearErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced'

export type BearServerMsg =
  | { t: 'room'; room: BearSnapshot }
  /** `ack`: the last pull of this rider that is counted in, and how many ms ago it came. */
  | { t: 'ride'; ride: Ride; pulls: Pulls; ack: number; age: number }
  | { t: 'error'; code: BearErrorCode }
