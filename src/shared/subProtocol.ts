/** The wire contract of the submarines. A crew gets of the enemy only what its instruments have heard. */
import type { Duty } from '../sub/crew'
import type { Cell, Heading, Order, Side, SubEvent, SubView } from '../sub/types'
import type { OwnProfile, Profile } from './protocol'

export type Signal = 'fire' | 'quiet' | 'up' | 'there' // there: `heading` tells where

export type SubClientMsg =
  | { t: 'hello'; token: string; profile: OwnProfile; tg?: string }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'board'; side: Side } // go over to a boat
  | { t: 'swap'; with: number } // change posts with a mate
  | { t: 'place'; cell: Cell } // where the boat starts
  | { t: 'put'; turn: number; order: Order; ready: boolean } // the server takes only what is in the player's hands
  | { t: 'trace'; turn: number; at: [number, number] }
  | { t: 'mark'; turn: number; cell: Cell | null }
  | { t: 'signal'; signal: Signal; heading?: Heading }

export interface SubPlayer extends Profile { online: boolean; side: Side; post: number } // post: 0 is the captain

/** What a crew shares among itself during a turn. */
export interface SubCrew {
  turn: number
  order: Order
  duty: Duty // players by instrument
  ready: number[] // players of this crew
  trace: [number, number]
  marks: { by: number; cell: Cell }[]
}

export interface SubSnapshot {
  code: string; phase: 'lobby' | 'place' | 'play' | 'over'
  you: number; host: number // indices into players
  players: SubPlayer[]
  start: Cell | null // of the player's boat, once chosen
  view: SubView | null
  crew: SubCrew | null
  deadline: number | null; now: number // server ms
  declined?: string[] // nicks of invited friends who cannot play now
}

export type SubErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced' | 'crews'

export type SubServerMsg =
  | { t: 'room'; room: SubSnapshot; events?: SubEvent[] } // events: of the turn just played
  | { t: 'crew'; crew: SubCrew }
  | { t: 'signal'; by: number; signal: Signal; heading?: Heading }
  | { t: 'error'; code: SubErrorCode }
