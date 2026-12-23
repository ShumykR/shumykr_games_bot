import type { Action, GameEvent } from '../../engine/types'
import type { Emote, RoomSnapshot } from '../../shared/protocol'

export interface SessionUpdate {
  room: RoomSnapshot
  events: GameEvent[]
  error?: string
  connection: 'ok' | 'reconnecting' | 'closed'
}

export interface MatchSession {
  subscribe(fn: (u: SessionUpdate) => void): () => void
  act(a: Action): void
  emote(e: Emote): void
  rematch(): void
  leave(): void
}
