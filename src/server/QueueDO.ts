/** The matchmaking lobby. The waiting list lives in the socket attachments, so it survives hibernation. */
import { DurableObject } from 'cloudflare:workers'
import type { MapId } from '../engine'
import { MAP_IDS } from '../maps'
import { parseQueueHello } from '../shared/validate'
import type { Env } from './env'
import { QueueCore } from './QueueCore'
import { cryptoRng } from './random'
import { createRoom } from './RoomDO'
import { close, send, upgrade } from './socket'

interface Attachment {
  id: string
  map: MapId | 'any'
  token?: string // set once the player is waiting
  since?: number
  dead?: boolean // matched, replaced or closed
}

const attachment = (ws: WebSocket) => ws.deserializeAttachment() as Attachment

export class QueueDO extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const map = (new URL(request.url).searchParams.get('map') ?? 'any') as MapId | 'any' // validated by the worker
    const { response, server } = upgrade(this.ctx)
    server.serializeAttachment({ id: crypto.randomUUID(), map } satisfies Attachment)
    return response
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const me = attachment(ws)
    if (me.dead) return
    const hello = me.token === undefined ? parseQueueHello(raw) : null
    if (!hello) return send(ws, { t: 'error', code: 'bad_message' })

    const sockets = new Map(this.ctx.getWebSockets().map((s) => [attachment(s).id, s]))
    const waiting = [...sockets.values()]
      .map(attachment)
      .filter((a): a is Attachment & { token: string } => a.token !== undefined && !a.dead)
      .sort((a, b) => a.since! - b.since!)
    ws.serializeAttachment({ ...me, token: hello.token, since: Date.now() } satisfies Attachment)

    const { match, replaced } = new QueueCore(MAP_IDS, waiting).join({ id: me.id, token: hello.token, map: me.map }, cryptoRng)
    if (replaced) {
      const old = sockets.get(replaced)!
      send(old, { t: 'error', code: 'replaced' })
      this.retire(old)
      close(old, 4000, 'replaced')
    }
    if (!match) return

    // Retire both before awaiting, so that nobody else can be paired with them.
    const pair = match.ids.map((id) => sockets.get(id)!)
    pair.forEach((s) => this.retire(s))
    const code = await createRoom(this.env, match.mapId)
    for (const s of pair) {
      send(s, { t: 'matched', code })
      close(s, 1000, 'matched')
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.retire(ws)
    close(ws, 1000, 'bye')
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.retire(ws)
  }

  private retire(ws: WebSocket): void {
    ws.serializeAttachment({ ...attachment(ws), dead: true } satisfies Attachment)
  }
}
