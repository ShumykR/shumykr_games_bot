import type { BearRoomDO } from './BearRoomDO'
import type { HubDO } from './HubDO'
import type { PhoneRoomDO } from './PhoneRoomDO'
import type { QueueDO } from './QueueDO'
import type { RoomDO } from './RoomDO'
import type { SubRoomDO } from './SubRoomDO'

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>
  QUEUE: DurableObjectNamespace<QueueDO>
  HUB: DurableObjectNamespace<HubDO>
  PHONE_ROOMS: DurableObjectNamespace<PhoneRoomDO>
  SUB_ROOMS: DurableObjectNamespace<SubRoomDO>
  BEAR_ROOMS: DurableObjectNamespace<BearRoomDO>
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
