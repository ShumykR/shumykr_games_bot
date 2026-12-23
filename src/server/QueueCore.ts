/** Matchmaking: pairs two different tokens whose map choices are compatible, oldest first. */
import type { MapId, Rng } from '../engine'

export interface QueueEntry {
  id: string // identifies the connection
  token: string
  map: MapId | 'any'
}

export interface JoinResult {
  match: { mapId: MapId; ids: [string, string] } | null // ids: the one who waited, the newcomer
  replaced: string | null // an older connection with the same token, dropped from the queue
}

export class QueueCore {
  private readonly waiting: QueueEntry[]

  constructor(
    private readonly mapIds: readonly MapId[],
    waiting: readonly QueueEntry[] = [], // in order of arrival
  ) {
    this.waiting = [...waiting]
  }

  join(entry: QueueEntry, rng: Rng): JoinResult {
    const same = this.waiting.findIndex((w) => w.token === entry.token)
    const replaced = same < 0 ? null : this.waiting.splice(same, 1)[0].id
    const at = this.waiting.findIndex((w) => w.map === 'any' || entry.map === 'any' || w.map === entry.map)
    if (at < 0) {
      this.waiting.push(entry)
      return { match: null, replaced }
    }
    const [partner] = this.waiting.splice(at, 1)
    const chosen = partner.map !== 'any' ? partner.map : entry.map
    const mapId = chosen !== 'any' ? chosen : this.mapIds[Math.floor(rng() * this.mapIds.length)]
    return { match: { mapId, ids: [partner.id, entry.id] }, replaced }
  }
}
