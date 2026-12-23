import type { QueueDO } from './QueueDO'
import type { RoomDO } from './RoomDO'

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>
  QUEUE: DurableObjectNamespace<QueueDO>
  ASSETS: Fetcher
  /** Secret. Without it the game works, only not as a Telegram Mini App. */
  TELEGRAM_BOT_TOKEN?: string
  /** Stands in for api.telegram.org in tests. */
  TELEGRAM_API?: string
}
