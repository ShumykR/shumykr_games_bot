/** The wire contract between the web client and the server. */
import type { Action, GameEvent, GameView, MapId, PlayerId } from '../engine'

export interface Profile { nick: string; avatar: number } // nick 1..16 after trim, avatar 0..11
export type Emote = 'hi' | 'gg' | 'wow' | 'think' | 'laugh' | 'cry'
export type ClientMsg =
  | { t: 'hello'; token: string; profile: Profile; tg?: string } // tg: signed launch data of a Telegram Mini App
  | { t: 'action'; version: number; action: Action } // version must equal the room's, else error 'stale'
  | { t: 'emote'; emote: Emote } | { t: 'rematch' }
  | { t: 'leave' } // gives the seat up, before the game has started
export interface RoomSnapshot {
  code: string; mapId: MapId; status: 'waiting' | 'playing' | 'over'; seat: PlayerId
  players: [PlayerInfo | null, PlayerInfo | null]; rematch: [boolean, boolean]
  view: GameView | null; version: number; deadline: number | null; now: number // server ms
}
export interface PlayerInfo extends Profile { online: boolean }
export type ServerMsg =
  | { t: 'room'; room: RoomSnapshot; events: GameEvent[] } // sent after every change
  | { t: 'emote'; from: PlayerId; emote: Emote }
  | { t: 'error'; code: 'full' | 'not_found' | 'stale' | 'illegal' | 'bad_message' | 'replaced' }

/** What `GET /api/rooms/:code` tells anyone who has the code. */
export interface RoomInfo { status: RoomSnapshot['status']; mapId: MapId; host: Profile | null }

/** What `GET /api/telegram/bot` returns. `mainApp`: t.me/<username>?startapp= opens the game at once. */
export interface BotInfo { username: string; mainApp: boolean }

/** Messages of the matchmaking socket (`/api/queue/ws`). The client sends `{token}` first. */
export interface QueueHello { token: string }
export type QueueMsg = { t: 'matched'; code: string } | Extract<ServerMsg, { t: 'error' }>
