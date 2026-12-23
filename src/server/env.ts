import type { QueueDO } from './QueueDO'
import type { RoomDO } from './RoomDO'

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDO>
  QUEUE: DurableObjectNamespace<QueueDO>
  ASSETS: Fetcher
}
