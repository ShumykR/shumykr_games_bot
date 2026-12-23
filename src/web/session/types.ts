import type { Action, GameEvent, PlayerId } from '../../engine/types'
import type { Emote, RoomSnapshot } from '../../shared/protocol'
import type { Tally } from './tally'

export interface SessionUpdate {
  room: RoomSnapshot
  events: GameEvent[]
  error?: string
  connection: 'ok' | 'reconnecting' | 'closed'
  /** An action is on its way; another one would be ignored. */
  busy: boolean
  /** Server time minus device time, in ms. */
  clockOffset: number
  tallies: [Tally, Tally]
  partial: boolean
  /** Set on the update that delivers an emote. */
  emote?: { from: PlayerId; emote: Emote; id: number }
}

export interface MatchSession {
  subscribe(fn: (u: SessionUpdate) => void): () => void
  act(a: Action): void
  emote(e: Emote): void
  rematch(): void
  leave(): void
}
