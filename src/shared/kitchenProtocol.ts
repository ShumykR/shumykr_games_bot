/** The wire contract of the broken kitchen. Orders, guesses and what others have done go to nobody before the show. */
import type { Sign } from '../kitchen/cook'
import type { DishId } from '../kitchen/food'
import type { Medal } from '../kitchen/medals'
import type { Shift } from '../kitchen/party'
import type { Done, Kitchen } from '../kitchen/stove'
import type { Profile } from './protocol'

/** 2: the full menu. A room where somebody has an older app plays the old one. */
export const KITCHEN_VERSION = 2

/** Each message names the step it belongs to: a late one must not fall into the next. */
export type KitchenClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string; v?: number }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'set'; apprentice: boolean } // the host, before the party
  | { t: 'ready'; n: number } // the order or the note is read
  | { t: 'acts'; n: number; acts: Done[]; seconds?: number } // all of the shift so far; `seconds` when it is over
  | { t: 'note'; n: number; note: Sign[]; guess?: DishId }
  | { t: 'next'; dish: number; from: ShowStep; replay?: true } // the show goes on from what the sender sees

export type ShowStep = 'lid' | 'verdict' | 'replay'

export interface KitchenPlayer extends Profile { online: boolean; ready: boolean; old?: true }

/** What a cook has before them. */
export interface Work {
  order: DishId | null // only for the first
  kitchen: Kitchen // as it was at the beginning of the shift, or after it when the note is written
  before: number | null // index into players, -1 is the apprentice
  note: Sign[]
  last: boolean
  acts?: Done[] // of this shift: the player has come back
  options?: DishId[] // to choose from after the shift
}
export interface Show {
  dish: number
  of: number
  step: ShowStep
  last: { cook: number; auto?: true; guess?: DishId }
  /** Not before the lid is lifted. */
  order?: DishId
  shifts?: Shift[]
  takeoverIn: number // ms until anybody may go on instead of the host
}

export interface KitchenSnapshot {
  code: string; phase: 'lobby' | 'brief' | 'shift' | 'note' | 'show' | 'end'
  you: number; host: number // indices into players
  players: KitchenPlayer[]
  apprentice: boolean // works between two friends
  n: number; shifts: number // the shift, and how many there are
  seconds: number // of the whole shift
  left?: number // ms until the end of this step
  full?: true // the full menu, and not the old one
  work?: Work
  show?: Show
  bill?: { order: DishId; stars: number; through: boolean }[]
  medals?: Medal[] // of each player
  best?: number // the best evening of this room, 0 to 1
  declined?: string[]
}

export type KitchenErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced' | 'alone'
export type KitchenServerMsg = { t: 'room'; room: KitchenSnapshot } | { t: 'error'; code: KitchenErrorCode }
