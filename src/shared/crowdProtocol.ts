/**
 * The wire contract of the crowd. Nobody may learn from it which guest is a player: during a round a phone hears of its own
 * guest only, and the room does not say who has lost the connection.
 */
import type { FairNews, FairView, Result } from '../crowd/fair'
import type { PlaceId, Point } from '../crowd/field'
import type { Profile } from './protocol'

export const MAX_CROWD = 10
export const CROWD_ROUNDS = 3
/** The computer fills the fair up to so many players. */
export const FILL = 4

export type CrowdClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string }
  | { t: 'start' } | { t: 'leave' } | { t: 'again' }
  | { t: 'next' } // the host, after a round
  | { t: 'bots'; n: number } // the host, before the first round
  | { t: 'go'; to: Point; run: boolean }
  | { t: 'expose'; guest: number }
  | { t: 'ring'; place: PlaceId } // a false bell, for those who have been exposed

/** `online` is always true during a round: who has gone is told after it. */
export interface CrowdPlayer extends Profile { online: boolean; total: number }
/** A player of the round, in the order of the seats at the fair: a person of the room or the computer. */
export interface CrowdName { nick: string; player?: number; bot?: true; total: number }

export interface CrowdSnapshot {
  code: string; phase: 'lobby' | 'round' | 'pause' | 'over'
  you: number; host: number // indices into players
  round: number // from 0
  bots: number // rivals led by the computer
  players: CrowdPlayer[]
  /** From the first round on. */
  names?: CrowdName[]
  /** Your seat at the fair; none if you have come in the middle of a round. */
  me?: number
  /** After a round, when nothing is a secret any more. */
  results?: Result[]
  /** Guests that walked as somebody had walked before: the guest, and an index into players. */
  likes?: [guest: number, player: number][]
  fair?: FairView
  declined?: string[]
}

export type CrowdErrorCode = 'full' | 'started' | 'not_found' | 'bad_message' | 'replaced'

export type CrowdServerMsg =
  | { t: 'room'; room: CrowdSnapshot }
  | { t: 'fair'; view: FairView } // all of it: at the start and after a reconnect
  | { t: 'news'; news: FairNews }
  | { t: 'error'; code: CrowdErrorCode }
