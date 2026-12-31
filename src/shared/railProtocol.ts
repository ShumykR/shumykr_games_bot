/** The wire contract of the railway. Nothing is secret between the players but their tokens. */
import type { RideNews } from '../rail/news'
import type { TownId } from '../rail/field'
import type { Ride, Tool } from '../rail/ride'
import type { Profile } from './protocol'

/** An app without it knows only the short road: whoever has one makes the ride of the room short. */
export const RAIL_VERSION = 2

export type RailClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string; v?: number }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'set'; helper?: boolean; fast?: boolean; road?: TownId } // the host, before the ride
  /** A finger on the carpet, in cells; `draw` lays rails and nothing else. n grows, over reloads too. */
  | { t: 'touch' | 'draw'; n: number; x: number; y: number }
  | { t: 'vote'; tool?: Tool; road?: TownId } // at a station

/** `unit`: the doll of the player. Whoever has come on the way has none until the next station. */
export interface RailPlayer extends Profile { online: boolean; unit?: number; old?: true }

export interface RailSnapshot {
  code: string; phase: 'lobby' | 'ride' | 'over'
  you: number; host: number // indices into players
  players: RailPlayer[]
  helper: boolean // the computer helps those who are only one or two
  fast: boolean
  road?: TownId // the first town
  ride: Ride | null
  ack: number // the last touch of this player that is in the ride
  vote?: { left: number; by: (Tool | null)[]; roads?: (TownId | null)[] } // ms; of each player
  rest?: boolean // nobody has touched anything for long: the ride waits for a touch
  best?: number // points of the best ride of this room
  declined?: string[]
}

export type RailErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced'

export type RailServerMsg =
  | { t: 'room'; room: RailSnapshot }
  | { t: 'news'; news: RideNews; ack: number }
  | { t: 'error'; code: RailErrorCode }
