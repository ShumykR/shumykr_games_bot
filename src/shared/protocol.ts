/** The wire contract between the web client and the server. */
import type { Action, GameEvent, GameView, MapId, PlayerId } from '../engine'

export interface Profile { nick: string; avatar: number; photo?: string } // nick 1..16 after trim, avatar 0..11; photo: address of the one in Telegram, set only by the server
/** What a player says of themselves. drawn: they want the drawing, not their photo. */
export interface OwnProfile extends Profile { drawn?: true }
export type Emote = 'hi' | 'gg' | 'wow' | 'think' | 'laugh' | 'cry'
export type ClientMsg =
  | { t: 'hello'; token: string; profile: OwnProfile; tg?: string } // tg: signed launch data of a Telegram Mini App
  | { t: 'action'; version: number; action: Action } // version must equal the room's, else error 'stale'
  | { t: 'emote'; emote: Emote } | { t: 'rematch' }
  | { t: 'leave' } // gives the seat up, before the game has started
export interface RoomSnapshot {
  code: string; mapId: MapId; status: 'waiting' | 'playing' | 'over'; seat: PlayerId
  players: [PlayerInfo | null, PlayerInfo | null]; rematch: [boolean, boolean]
  view: GameView | null; version: number; deadline: number | null; now: number // server ms
  declined?: string // the nick of the invited friend who cannot play now
}
export interface PlayerInfo extends Profile { online: boolean }
export type ServerMsg =
  | { t: 'room'; room: RoomSnapshot; events: GameEvent[] } // sent after every change
  | { t: 'emote'; from: PlayerId; emote: Emote }
  | { t: 'error'; code: 'full' | 'not_found' | 'stale' | 'illegal' | 'bad_message' | 'replaced' }

/** What `GET /api/rooms/:code` tells anyone who has the code. */
export interface RoomInfo { status: RoomSnapshot['status']; mapId: MapId; host: Profile | null }

/** Someone the player has finished a match with. `ref` stands for the Telegram account, which stays on the server. */
export interface Friend extends Profile { ref: string; reachable: boolean } // reachable: the bot may write to them

/** What `POST /api/invite` returns. `sent`: the bot has written to the friend; if not, the player sends the link. */
export interface Invited { code: string; nick: string; sent: boolean }

/** What `GET /api/telegram/bot` returns. `mainApp`: t.me/<username>?startapp= opens the game at once. */
export interface BotInfo { username: string; mainApp: boolean }

/** Messages of the matchmaking socket (`/api/queue/ws`). The client sends `{token}` first. */
export interface QueueHello { token: string }
export type QueueMsg = { t: 'matched'; code: string } | Extract<ServerMsg, { t: 'error' }>
