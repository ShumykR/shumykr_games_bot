import type { BearRoomDO } from './BearRoomDO'
import type { CrowdRoomDO } from './CrowdRoomDO'
import type { HubDO } from './HubDO'
import type { KitchenRoomDO } from './KitchenRoomDO'
import type { PartyId } from './PartyInvites'
import type { PhoneRoomDO } from './PhoneRoomDO'
import type { QueueDO } from './QueueDO'
import type { RailRoomDO } from './RailRoomDO'
import type { RoomDO } from './RoomDO'
import type { SubRoomDO } from './SubRoomDO'

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>
  QUEUE: DurableObjectNamespace<QueueDO>
  HUB: DurableObjectNamespace<HubDO>
  PHONE_ROOMS: DurableObjectNamespace<PhoneRoomDO>
  SUB_ROOMS: DurableObjectNamespace<SubRoomDO>
  BEAR_ROOMS: DurableObjectNamespace<BearRoomDO>
  CROWD_ROOMS: DurableObjectNamespace<CrowdRoomDO>
  RAIL_ROOMS: DurableObjectNamespace<RailRoomDO>
  KITCHEN_ROOMS: DurableObjectNamespace<KitchenRoomDO>
  ASSETS: Fetcher
  NEW_ROOMS?: Pick<RateLimit, 'limit'>
  /** Secret. Without it the game works, only not as a Telegram Mini App. */
  TELEGRAM_BOT_TOKEN?: string
  /** Stands in for api.telegram.org in tests. */
  TELEGRAM_API?: string
  /** Secret: the key to the Bot API of Head Bash. Without it the bot cannot call friends there. */
  HBA_API_KEY?: string
  /** Stands in for the server of Head Bash in tests. */
  HBA_URL?: string
}

/** The one object that knows the players. */
export const hubOf = (env: Env) => env.HUB.get(env.HUB.idFromName('hub'))

/** The rooms of a game for a company. */
export const partyRooms = (env: Env, game: PartyId) => ({ phone: env.PHONE_ROOMS, sub: env.SUB_ROOMS, bear: env.BEAR_ROOMS, crowd: env.CROWD_ROOMS, rail: env.RAIL_ROOMS, kitchen: env.KITCHEN_ROOMS })[game]
